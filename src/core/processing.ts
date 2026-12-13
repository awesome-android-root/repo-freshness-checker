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
  RepoFailure,
  RepoInfo,
  RepoPair,
  RepoRecord,
  ResponseMeta,
} from "./types.ts";

export interface ProcessOptions {
  readonly client: GitHubClient;
  /** Repositories per request. */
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

/** Error text once retries are spent. */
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

/**
 * Check repositories in batches, one request per batch, several in flight.
 *
 * Lossless invariant: discovered = results + errors + unprocessed. Only a
 * repository whose failure is retryable is sent again, and only it: successes
 * and final errors keep their place and are never repeated. On cancellation,
 * completed results are kept and everything else stays unprocessed.
 */
export async function processRepos(
  repos: readonly RepoPair[],
  options: ProcessOptions,
): Promise<ProcessResult> {
  const { client, maxRetries, sleep: sleeper, now, batchSize } = options;
  const signal = options.signal;
  const onLog = options.onLog;
  const onProgress = options.onProgress;
  const aborted = (): boolean => signal !== null && signal.aborted;
  const coordinator = new RateLimitCoordinator(signal, sleeper, now);
  if (options.initialRate !== null) coordinator.setInitial(options.initialRate);

  const total = repos.length;
  const results: RepoRecord[] = [];
  const errors: ErrorRecord[] = [];
  if (total === 0)
    return { results, errors, cancelled: aborted(), unprocessed: 0 };

  const size = Math.max(1, Math.trunc(batchSize));
  const batches: RepoPair[][] = [];
  for (let index = 0; index < total; index += size)
    batches.push(repos.slice(index, index + size));

  const started = performance.now();
  let processed = 0;
  let succeeded = 0;
  let batchesDone = 0;
  let inFlight = 0;
  // Outcomes per batch, so the final order follows discovery order even
  // though batches complete out of order.
  const outcomes: Array<Array<RepoInfo | undefined> | undefined> = new Array(
    batches.length,
  );

  const settle = (index: number, infos: Array<RepoInfo | undefined>): void => {
    outcomes[index] = infos;
    const checked = infos.filter((info) => info !== undefined);
    processed += checked.length;
    succeeded += checked.filter((info) => info.ok).length;
    batchesDone += 1;
    const elapsed = (performance.now() - started) / 1000;
    const rate = elapsed > 0 ? processed / elapsed : 0;
    onProgress({
      cur: processed,
      total,
      eta: rate > 0 ? (total - processed) / rate : 0,
      rate,
      ok: succeeded,
      batchesDone,
      batchesTotal: batches.length,
      inFlight,
    });
  };

  /**
   * Check one batch. A repository that failed retryably is sent again alone,
   * at its original position. Entries left undefined were never checked.
   */
  const checkBatch = async (
    batch: readonly RepoPair[],
  ): Promise<Array<RepoInfo | undefined>> => {
    const infos: Array<RepoInfo | undefined> = batch.map(() => undefined);
    // `retries` is per repository, so a shared batch failure spends none of
    // a repository's own retry budget unless it is what failed.
    let pending = batch.map((pair, index) => ({ index, pair, retries: 0 }));
    while (pending.length > 0) {
      if (aborted()) return infos;
      await coordinator.waitUntilReset(onLog);
      if (aborted()) return infos;

      let result: BatchResult;
      try {
        result = await client.fetchBatch(
          pending.map((item) => item.pair),
          signal,
        );
      } catch (error) {
        const message = `Worker error: ${errorMessage(error)}`;
        result = {
          infos: pending.map(() => ({
            ok: false,
            error: message,
            meta: emptyMeta,
            retry: undefined,
          })),
          meta: emptyMeta,
        };
      }
      coordinator.noteResponse(result.meta);

      if (aborted()) {
        // A cancelled request is not a failed repository: only real results
        // from this response are kept.
        for (const [offset, item] of pending.entries()) {
          const info = result.infos[offset];
          if (info?.ok) infos[item.index] = info;
        }
        return infos;
      }

      const retrying: typeof pending = [];
      let delay: { info: RepoFailure; retries: number } | undefined;
      for (const [offset, item] of pending.entries()) {
        const info = result.infos[offset];
        if (info === undefined) continue;
        infos[item.index] = info;
        if (!info.ok && info.retry && item.retries < maxRetries) {
          // Not final yet: until the retry is answered, it is unprocessed. A
          // cancellation during the wait must not record it as failed.
          infos[item.index] = undefined;
          retrying.push({ ...item, retries: item.retries + 1 });
          delay ??= { info, retries: item.retries };
        }
      }
      if (delay === undefined) break;
      pending = retrying;
      const { wait, label } = backoff(delay.info, delay.retries, now());
      onLog(`${label} - waiting ${Math.round(wait)}s ...`);
      await sleeper(wait, signal);
    }
    return infos;
  };

  // Batches run a few at a time: each is one request, so parallelism is
  // in-flight requests rather than per-repository workers.
  let next = 0;
  const lane = async (): Promise<void> => {
    while (next < batches.length && !aborted()) {
      const index = next;
      next += 1;
      inFlight += 1;
      const infos = await checkBatch(batches[index] ?? []);
      inFlight -= 1;
      settle(index, infos);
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
    cancelled: aborted(),
    unprocessed: total - processed,
  };
}
