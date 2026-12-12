import assert from "node:assert/strict";
import { test } from "bun:test";
import { processRepos } from "../src/core/processing.ts";
import type { ProcessResult, RepoInfo } from "../src/core/types.ts";
import { fakeClient, meta, okRepo, processOptions } from "./helpers.ts";

const repos = Array.from({ length: 20 }, (_, index) => ({
  owner: "o",
  repo: `r${index}`,
  sources: [],
}));
const lossless = (outcome: ProcessResult, total: number): void =>
  assert.equal(
    outcome.results.length + outcome.errors.length + outcome.unprocessed,
    total,
    "discovered = successful + failed + unprocessed",
  );
const limited = (): RepoInfo => ({
  ok: false,
  error: "Rate-limited",
  retry: { kind: "rate-limit", limit: "rate_limit_primary" },
  meta: meta(),
});

test("one request per batch, every repository exactly one outcome", async () => {
  const batchSizes: number[] = [];
  const progress: number[] = [];
  const client = fakeClient({
    fetchBatch: async (batch) => {
      // Capture the call index before awaiting: batches run concurrently.
      const call = batchSizes.push(batch.length);
      await new Promise((resolve) => setTimeout(resolve, 0));
      // The very first request fails as a whole (network-level), and is
      // retried as a whole. Per-repository failures are separate below.
      if (call === 1) {
        const failure: RepoInfo = {
          ok: false,
          error: "Timeout",
          meta: meta(),
          retry: { kind: "transient" },
        };
        return { infos: batch.map(() => failure), meta: meta() };
      }
      return {
        infos: batch.map((pair): RepoInfo => {
          if (pair.repo === "r2") return limited(); // never succeeds
          return okRepo();
        }),
        meta: meta(),
      };
    },
  });
  const outcome = await processRepos(
    repos,
    processOptions({
      client,
      batchSize: 7,
      onProgress: (info) => progress.push(info.cur),
    }),
  );

  // 20 repositories at 7 per request: 3 requests, plus one retry of the first.
  // Batches run concurrently, so compare the multiset of sizes.
  assert.deepEqual(
    [...batchSizes].sort((a, b) => a - b),
    [6, 7, 7, 7],
  );
  assert.equal(outcome.results.length, 19);
  assert.equal(outcome.errors.length, 1);
  assert.equal(outcome.unprocessed, 0);
  lossless(outcome, 20);
  assert.match(outcome.errors[0]?.error ?? "", /retries exhausted/);
  // Progress is monotonic and ends at the total, however it was batched.
  assert.deepEqual(
    progress,
    [...progress].sort((a, b) => a - b),
  );
  assert.equal(progress.at(-1), 20);
  // Deterministic ordering by discovery.
  assert.deepEqual(
    outcome.results.map((record) => record.name),
    repos
      .filter((pair) => pair.repo !== "r2")
      .map((pair) => `${pair.owner}/${pair.repo}`),
  );
});

test("a throwing batch is reported, not fatal", async () => {
  const client = fakeClient({
    fetchBatch: async (batch) => {
      if (batch[0]?.repo === "r0") throw new Error("kaboom");
      return { infos: batch.map(() => okRepo()), meta: meta() };
    },
  });
  const outcome = await processRepos(
    repos,
    processOptions({ client, batchSize: 5, maxRetries: 0 }),
  );
  assert.equal(outcome.results.length, 15);
  assert.equal(outcome.errors.length, 5);
  lossless(outcome, 20);
  assert.ok(
    outcome.errors.every((error) => /Worker error: kaboom/.test(error.error)),
  );
});

test("cancellation preserves completed batches and empty input is valid", async () => {
  const controller = new AbortController();
  let calls = 0;
  const client = fakeClient({
    fetchBatch: async (batch) => {
      calls += 1;
      if (calls === 3) controller.abort();
      return { infos: batch.map(() => okRepo()), meta: meta() };
    },
  });
  const outcome = await processRepos(
    repos,
    processOptions({ client, batchSize: 4, signal: controller.signal }),
  );
  assert.equal(outcome.cancelled, true);
  // Batches already in flight when the scan was cancelled still count; the
  // rest were never requested. The exact split depends on scheduling.
  assert.ok(outcome.results.length >= 4 && outcome.results.length % 4 === 0);
  assert.ok(outcome.unprocessed > 0);
  lossless(outcome, repos.length);

  // A request aborted mid-flight reported as a failure is not an unreachable
  // repository: it was never checked, so it must stay unprocessed.
  const aborting = new AbortController();
  const abortClient = fakeClient({
    fetchBatch: async () => {
      aborting.abort();
      return {
        infos: [
          { ok: false, error: "Cancelled", meta: meta(), retry: undefined },
        ],
        meta: meta(),
      };
    },
  });
  const aborted = await processRepos(
    repos,
    processOptions({
      client: abortClient,
      batchSize: 4,
      signal: aborting.signal,
    }),
  );
  assert.equal(aborted.cancelled, true);
  assert.equal(aborted.errors.length, 0);
  assert.equal(aborted.results.length, 0);
  assert.equal(aborted.unprocessed, repos.length);
  lossless(aborted, repos.length);

  assert.deepEqual(await processRepos([], processOptions({ client })), {
    results: [],
    errors: [],
    cancelled: false,
    unprocessed: 0,
  });
});
