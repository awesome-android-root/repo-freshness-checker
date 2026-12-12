/** Health categories for repositories with a known last update, plus archived. */
export type StatusKey = "active" | "aging" | "stale" | "archived";
export type DisplayStatus =
  "Active" | "Aging" | "Stale" | "Archived" | "Unreachable";
export type ReportFormat = "md" | "html" | "both";
export type HealthLabel =
  "Excellent" | "Fair" | "Poor" | "Critical" | "No data";
export type RateLimitKind =
  "rate_limit" | "rate_limit_primary" | "rate_limit_secondary";

/** The response headers the tool acts on, resolved case-insensitively once. */
export interface ResponseMeta {
  readonly retryAfter: string | null;
  readonly rateLimitLimit: string | null;
  readonly rateLimitRemaining: string | null;
  readonly rateLimitReset: string | null;
}

export interface RepoPair {
  owner: string;
  repo: string;
  /** Markdown files where this repository was discovered. */
  sources: string[];
}

export interface RepoRecord {
  name: string;
  url: string;
  date: Date | null;
  archived: boolean;
  stars: number;
  sources: string[];
}

export interface ErrorRecord {
  name: string;
  url: string;
  error: string;
}

export type TokenInfo =
  | {
      ok: true;
      level: "ok";
      login: string;
      limit: number | null;
      remaining: number | null;
      resetTs: number | null;
      message: string;
    }
  | {
      ok: false;
      level: "warn" | "error";
      login: null;
      limit: number | null;
      remaining: number | null;
      resetTs: number | null;
      message: string;
    };

export interface RateLimitInfo {
  limit: number | null;
  remaining: number | null;
  resetTs: number | null;
}

export interface RepoSuccess {
  ok: true;
  pushedAt: Date | null;
  archived: boolean;
  stars: number;
  meta: ResponseMeta;
}

export type RetryPolicy =
  { kind: "transient" } | { kind: "rate-limit"; limit: RateLimitKind };

export interface RepoFailure {
  ok: false;
  error: string;
  meta: ResponseMeta;
  retry: RetryPolicy | undefined;
}

export type RepoInfo = RepoSuccess | RepoFailure;

/** One alias inside a batched GraphQL query. */
export interface RepoQuery {
  owner: string;
  repo: string;
}

export interface BatchRequest {
  /** Repositories to ask about, up to MAX_BATCH. */
  repos: readonly RepoQuery[];
  /**
   * Continuation cursor when a previous batch hit the secondary rate limit or
   * a transient failure and the caller wants to retry.
   */
  attempt: number;
}

/**
 * Outcome of one GraphQL round trip, one entry per requested repository and in
 * the same order. A batch fails as a whole only when the request itself failed;
 * a repository missing from GitHub is an ordinary error entry.
 */
export interface BatchResult {
  infos: RepoInfo[];
  meta: ResponseMeta;
}

export interface GitHubClient {
  readonly checkToken: (
    token: string,
    signal?: AbortSignal | null,
  ) => Promise<TokenInfo>;
  /** Check up to MAX_BATCH repositories in one request. */
  readonly fetchBatch: (
    repos: readonly RepoQuery[],
    signal?: AbortSignal | null,
  ) => Promise<BatchResult>;
}

export interface ProgressInfo {
  /** Repositories with an outcome (success or error). */
  cur: number;
  total: number;
  eta: number;
  rate: number;
  /** Of `cur`, how many were checked successfully. */
  ok: number;
  batchesDone: number;
  batchesTotal: number;
  /** Requests currently in flight. */
  inFlight: number;
}

export interface ProcessResult {
  results: RepoRecord[];
  errors: ErrorRecord[];
  cancelled: boolean;
  /** Discovered repositories with no outcome because the run was cancelled. */
  unprocessed: number;
}

export interface Summary {
  counts: Record<StatusKey, number>;
  totalOk: number;
  totalErr: number;
  total: number;
  stars: number;
  oldest: RepoRecord | null;
  newest: RepoRecord | null;
  medianDays: number | null;
  fresh: number;
  live: number;
  ratio: number;
  healthLabel: HealthLabel;
  errorKinds: Record<string, number>;
}
