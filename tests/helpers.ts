import type { ProcessOptions } from "../src/core/processing.ts";
import type { RepoInfo, RepoQuery } from "../src/core/types.ts";
import type {
  GitHubClient,
  RepoSuccess,
  ResponseMeta,
  TokenInfo,
} from "../src/core/types.ts";

export const meta = (overrides: Partial<ResponseMeta> = {}): ResponseMeta => ({
  retryAfter: null,
  rateLimitLimit: null,
  rateLimitRemaining: null,
  rateLimitReset: null,
  ...overrides,
});

export const noToken = (): TokenInfo => ({
  ok: false,
  level: "warn",
  login: null,
  limit: 60,
  remaining: null,
  resetTs: null,
  message: "No token",
});

export function okRepo(overrides: Partial<RepoSuccess> = {}): RepoSuccess {
  return {
    ok: true,
    pushedAt: new Date("2024-06-01T00:00:00Z"),
    archived: false,
    stars: 1,
    meta: meta(),
    ...overrides,
  };
}

/** A client whose batch answers are supplied per requested repository. */
export function fakeClient(
  overrides: Partial<GitHubClient> = {},
): GitHubClient {
  return {
    checkToken: async () => noToken(),
    fetchBatch: async (repos: readonly RepoQuery[]) => ({
      infos: repos.map(() => okRepo()),
      meta: meta(),
    }),
    ...overrides,
  };
}

/** Build a batch response from a per-repository answer function. */
export function batchOf(
  repos: readonly RepoQuery[],
  answer: (pair: RepoQuery, index: number) => RepoInfo,
): RepoInfo[] {
  return repos.map(answer);
}

export function processOptions(
  overrides: Partial<ProcessOptions> = {},
): ProcessOptions {
  return {
    client: fakeClient(),
    batchSize: 4,
    maxRetries: 3,
    sleep: async () => {},
    now: () => 10_000,
    signal: null,
    onLog: () => {},
    onProgress: () => {},
    initialRate: null,
    ...overrides,
  };
}
