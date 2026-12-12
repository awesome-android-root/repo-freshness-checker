import { errorMessage } from "./errors.ts";
import { rateLimitWait, RateLimitCoordinator } from "./github.ts";
import type { Sleep } from "./time.ts";
import type {
  BatchResult,
  ErrorRecord,
  GitHubClient,
  ProcessResult,
  ProgressInfo,
  RateLimitInfo,
  RepoInfo,
  RepoPair,
  RepoRecord,
  ResponseMeta,
} from "./types.ts";

export interface ProcessOptions {
  readonly client: GitHubClient;
  /** Aliases per request; batch size, not a worker count. */
  readonly batchSize: number;
  readonly maxRetries: number;
  readonly sleep: Sleep;
  readonly now: () => number;
  readonly signal: AbortSignal | null;
  readonly onLog: (message: string) => void;
  readonly onProgress: (info: ProgressInfo) => void;
  readonly initialRate: RateLimitInfo | null;
}

/** Batches in flight at once; each is one GraphQL request. */
export const CONCURRENT_BATCHES = 5;

const emptyMeta: ResponseMeta = {
  retryAfter: null,
  rateLimitLimit: null,
  rateLimitRemaining: null,
  rateLimitReset: null,
};

const nameOf = (pair: RepoPair): string => `${pair.owner}/${pair.repo}`;
const urlOf = (pair: RepoPair): string => `https://github.com/${nameOf(pair)}`;

/** Error text once retries are spent, and the wait before the next attempt. */
const exhausted = (info: RepoInfo & { ok: false }): string =>
  info.retry?.kind === "rate-limit"
    ? "Rate-limited (retries exhausted)"
    : `${info.error} (retries exhausted)`;

function backoff(
  info: RepoInfo & { ok: false },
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

/**
 * Check repositories in batches of `batchSize`, one request per batch.
 *
 * Lossless invariant: discovered = results + errors + unprocessed. A batch
 * that fails for a retryable reason is retried as a unit, so no repository is
 * ever dropped or double-counted. On cancellation, only genuinely completed
 * batches are counted; the rest stay in `unprocessed`.
 */
export async function processRepos(
  repos: readonly RepoPair[],
  options: ProcessOptions,
): Promise<ProcessResult> {
  const { client, maxRetries, sleep: sleeper, now, batchSize } = options;
  const signal = options.signal;
  const onLog = options.onLog;
  const onProgress = options.onProgress;
  const coordinator = new RateLimitCoordinator(signal, sleeper, now);
  if (options.initialRate !== null) coordinator.setInitial(options.initialRate);

  const total = repos.length;
  const results: RepoRecord[] = [];
  const errors: ErrorRecord[] = [];
  if (total === 0)
    return {
      results,
      errors,
      cancelled: signal !== null && signal.aborted,
      unprocessed: 0,
    };

  const size = Math.max(1, Math.trunc(batchSize));
  const batches: RepoPair[][] = [];
  for (let index = 0; index < total; index += size)
    batches.push(repos.slice(index, index + size));

  const started = performance.now();
  let processed = 0;
  // Outcomes stored per batch so the final order follows discovery order even
  // though batches complete out of order.
  const outcomes: Array<RepoInfo[] | undefined> = new Array(batches.length);

  /** Record a finished batch's outcomes and report progress. */
  const settle = (index: number, infos: RepoInfo[]): void => {
    outcomes[index] = infos;
    processed += infos.length;
    const elapsed = (performance.now() - started) / 1000;
    const rate = elapsed > 0 ? processed / elapsed : 0;
    onProgress({
      cur: processed,
      total,
      eta: rate > 0 ? (total - processed) / rate : 0,
      rate,
    });
  };

  /** One batch, retried as a unit until it succeeds or retries run out. */
  const checkBatch = async (
    batch: readonly RepoPair[],
  ): Promise<RepoInfo[]> => {
    for (let attempt = 0; ; attempt += 1) {
      if (signal !== null && signal.aborted) return [];
      await coordinator.waitUntilReset(onLog);
      if (signal !== null && signal.aborted) return [];
      let result: BatchResult;
      try {
        result = await client.fetchBatch(batch, signal);
      } catch (error) {
        return batch.map(() => ({
          ok: false as const,
          error: `Worker error: ${errorMessage(error)}`,
          meta: emptyMeta,
          retry: undefined,
        }));
      }
      coordinator.noteResponse(result.meta);
      // Cancelled mid-flight and nothing came back: never checked, so it is
      // unprocessed rather than a failed repository. Completed data is kept.
      const checked = result.infos.some((info) => info.ok);
      if (signal !== null && signal.aborted && !checked) return [];
      // A whole batch shares one failure only when the request itself failed.
      const first = result.infos[0];
      const wholeFailure =
        first !== undefined &&
        !first.ok &&
        result.infos.every((info) => !info.ok && info.error === first.error);
      if (!wholeFailure || !first.retry || attempt >= maxRetries)
        return result.infos;
      const { wait, label } = backoff(first, attempt, now());
      onLog(`${label} - waiting ${Math.round(wait)}s ...`);
      await sleeper(wait, signal);
    }
  };

  // Batches run concurrently, a few at a time: one request each, so the
  // parallelism is in-flight requests rather than per-repository workers.
  let next = 0;
  const lane = async (): Promise<void> => {
    while (next < batches.length) {
      if (signal !== null && signal.aborted) return;
      const index = next;
      next += 1;
      const infos = await checkBatch(batches[index] ?? []);
      if (infos.length > 0) settle(index, infos);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENT_BATCHES, batches.length) }, lane),
  );

  batches.forEach((batch, index) => {
    const infos = outcomes[index];
    batch.forEach((pair, offset) => {
      const info = infos?.[offset];
      if (info === undefined) return;
      if (info.ok) {
        results.push({
          name: nameOf(pair),
          url: urlOf(pair),
          date: info.pushedAt,
          archived: info.archived,
          stars: info.stars,
          sources: [...pair.sources],
        });
      } else {
        errors.push({
          name: nameOf(pair),
          url: urlOf(pair),
          error: info.retry ? exhausted(info) : info.error,
        });
      }
    });
  });

  return {
    results,
    errors,
    cancelled: signal !== null && signal.aborted,
    unprocessed: total - processed,
  };
}
