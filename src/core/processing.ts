import { errorMessage } from "./errors.ts";
import {
  rateLimitWait,
  RateLimitCoordinator,
  type GitHubClient,
} from "./github.ts";
import type { Sleep } from "./time.ts";
import type {
  ErrorRecord,
  ProcessResult,
  ProgressInfo,
  RateLimitInfo,
  RepoFailure,
  RepoPair,
  RepoRecord,
} from "./types.ts";

export interface ProcessOptions {
  readonly client: GitHubClient;
  readonly maxWorkers: number;
  readonly maxRetries: number;
  readonly sleep: Sleep;
  readonly now: () => number;
  readonly signal: AbortSignal | null;
  readonly onLog: (message: string) => void;
  readonly onProgress: (info: ProgressInfo) => void;
  readonly initialRate: RateLimitInfo | null;
}

/** Error text once retries are spent, and the wait before the next attempt. */
const exhausted = (info: RepoFailure): string =>
  info.retry?.kind === "rate-limit"
    ? "Rate-limited (retries exhausted)"
    : `${info.error} (retries exhausted)`;

function backoff(
  info: RepoFailure,
  attempt: number,
  nowMs: number,
): { wait: number; label: string } {
  if (info.retry?.kind !== "rate-limit")
    return { wait: Math.min(60, 2 ** (attempt + 1)), label: info.error };
  return {
    wait: rateLimitWait(info.retry.limit, info.meta, attempt, nowMs / 1000),
    label: "Rate-limited",
  };
}

type PairOutcome =
  | { kind: "ok"; record: RepoRecord }
  | { kind: "error"; record: ErrorRecord }
  | { kind: "cancelled" }
  /** Aborted mid-request: no real check happened, so it stays unprocessed. */
  | { kind: "aborted" };

/**
 * Check repositories with a bounded worker pool over one shared iterator.
 *
 * Lossless invariant: discovered = results + errors + unprocessed. Worker
 * exceptions become ErrorRecords so one bad repository cannot end the run.
 * On cancellation, only genuinely completed checks are counted; outcomes that
 * raced the abort stay in `unprocessed`.
 */
export async function processRepos(
  repos: readonly RepoPair[],
  options: ProcessOptions,
): Promise<ProcessResult> {
  const { client, maxRetries, sleep: sleeper, now } = options;
  const signal = options.signal;
  const onLog = options.onLog;
  const onProgress = options.onProgress;
  const coordinator = new RateLimitCoordinator(signal, sleeper, now);
  if (options.initialRate !== null) coordinator.setInitial(options.initialRate);
  const total = repos.length;
  if (total === 0)
    return {
      results: [],
      errors: [],
      cancelled: signal !== null && signal.aborted,
      unprocessed: 0,
    };

  const results: RepoRecord[] = [];
  const errors: ErrorRecord[] = [];
  const queue = repos.values();
  let processed = 0;
  const started = performance.now();

  const checkOne = async (pair: RepoPair): Promise<PairOutcome> => {
    const name = `${pair.owner}/${pair.repo}`;
    const url = `https://github.com/${name}`;
    const sources = [...pair.sources];
    for (let attempt = 0; ; attempt += 1) {
      if (signal !== null && signal.aborted) return { kind: "cancelled" };

      await coordinator.waitUntilReset(onLog);
      if (signal !== null && signal.aborted) return { kind: "cancelled" };

      const info = await client.fetchRepo(pair.owner, pair.repo, signal);
      // An aborted request is not an outcome: the repository was never really
      // checked, so it belongs to the unprocessed accounting, not to errors.
      if (!info.ok && signal !== null && signal.aborted)
        return { kind: "aborted" };
      coordinator.noteResponse(info.meta);

      if (info.ok)
        return {
          kind: "ok",
          record: {
            name,
            url,
            date: info.pushedAt,
            archived: info.archived,
            stars: info.stars,
            sources,
          },
        };

      if (!info.retry)
        return { kind: "error", record: { name, url, error: info.error } };
      if (attempt >= maxRetries)
        return {
          kind: "error",
          record: { name, url, error: exhausted(info) },
        };
      const { wait, label } = backoff(info, attempt, now());
      onLog(`${label} - waiting ${Math.round(wait)}s ...`);
      await sleeper(wait, signal);
    }
  };

  const worker = async (): Promise<void> => {
    for (const pair of queue) {
      if (signal !== null && signal.aborted) return;
      let outcome: PairOutcome;
      try {
        outcome = await checkOne(pair);
      } catch (error) {
        outcome = {
          kind: "error",
          record: {
            name: `${pair.owner}/${pair.repo}`,
            url: `https://github.com/${pair.owner}/${pair.repo}`,
            error: `Worker error: ${errorMessage(error)}`,
          },
        };
      }
      // Cancelled and aborted pairs had no real outcome: stop the worker, and
      // leave them in the unprocessed accounting.
      if (outcome.kind === "cancelled" || outcome.kind === "aborted") return;
      if (outcome.kind === "ok") results.push(outcome.record);
      else errors.push(outcome.record);
      processed += 1;
      const elapsed = (performance.now() - started) / 1000;
      const rate = elapsed > 0 ? processed / elapsed : 0;
      onProgress({
        cur: processed,
        total,
        eta: rate > 0 ? (total - processed) / rate : 0,
        rate,
      });
    }
  };

  const workers = Array.from(
    { length: Math.max(1, Math.min(Math.trunc(options.maxWorkers), total)) },
    () => worker(),
  );
  await Promise.all(workers);

  // Deterministic report order: the order the repositories were discovered.
  const order = new Map(
    repos.map((pair, index) => [
      `${pair.owner}/${pair.repo}`.toLowerCase(),
      index,
    ]),
  );
  results.sort(
    (a: RepoRecord, b: RepoRecord): number =>
      (order.get(a.name.toLowerCase()) ?? 0) -
      (order.get(b.name.toLowerCase()) ?? 0),
  );
  errors.sort(
    (a: ErrorRecord, b: ErrorRecord): number =>
      (order.get(a.name.toLowerCase()) ?? 0) -
      (order.get(b.name.toLowerCase()) ?? 0),
  );

  return {
    results,
    errors,
    cancelled: signal !== null && signal.aborted,
    unprocessed: total - processed,
  };
}
