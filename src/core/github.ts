import {
  API_BASE,
  API_VERSION,
  REQUEST_TIMEOUT_MS,
  SECONDARY_MIN_WAIT_SECONDS,
  TOKEN_TIMEOUT_MS,
  VERSION,
} from "../constants.ts";
import { errorMessage } from "./errors.ts";
import { sleep as defaultSleep, type Sleep } from "./time.ts";
import type {
  RateLimitKind,
  RepoFailure,
  RepoInfo,
  RepoSuccess,
  ResponseMeta,
  RetryPolicy,
  TokenInfo,
} from "./types.ts";

export interface GitHubClient {
  readonly checkToken: (
    token: string,
    signal?: AbortSignal | null,
  ) => Promise<TokenInfo>;
  readonly fetchRepo: (
    owner: string,
    repo: string,
    signal?: AbortSignal | null,
  ) => Promise<RepoInfo>;
}

interface FetchInit {
  headers: Array<[string, string]>;
  signal: AbortSignal;
}

/**
 * Browsers forbid a script from setting `User-Agent`, so the header is only
 * added where the runtime controls it. Detection is done without touching the
 * filesystem or any Node-only API so this module stays browser-safe.
 */
const HAS_CONTROLLED_USER_AGENT: boolean =
  typeof navigator === "undefined" || navigator.userAgent === undefined;

function requestHeaders(token: string): Array<[string, string]> {
  const headers: Array<[string, string]> = [
    ["Accept", "application/vnd.github+json"],
    ["X-GitHub-Api-Version", API_VERSION],
  ];
  if (HAS_CONTROLLED_USER_AGENT)
    headers.push(["User-Agent", `RepoFreshnessChecker/${VERSION}`]);
  if (token) headers.push(["Authorization", `Bearer ${token}`]);
  return headers;
}

/** Response of one HTTP request; headers resolved once at the boundary. */
interface HttpResponse {
  status: number;
  meta: ResponseMeta;
  text: string;
}

type ApiStatus =
  | "ok"
  | "unauthorized"
  | "not_found"
  | "unavailable"
  | "rate_limit"
  | "rate_limit_primary"
  | "rate_limit_secondary"
  | "forbidden"
  | "server_error"
  | "other_error";

type TokenFailure = Extract<TokenInfo, { ok: false }>;

/**
 * JSON response bodies are consumed through validated casts (a real schema).
 * typeof guards mirror the checks so behavior is identical under bun, where
 * TypeScript casts do not validate at runtime.
 */
interface MessageBody {
  message: string;
}

interface LoginBody {
  login: string;
}

interface RepoPayload {
  pushed_at: string | null;
  archived: boolean;
  stargazers_count: number;
}

const emptyMeta: ResponseMeta = {
  retryAfter: null,
  rateLimitLimit: null,
  rateLimitRemaining: null,
  rateLimitReset: null,
};

export function integer(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

function repoFailure(
  error: string,
  meta: ResponseMeta = emptyMeta,
  retry: RetryPolicy | undefined = undefined,
): RepoFailure {
  return { ok: false, error, meta, retry };
}

async function request( // scriptc-allow SC6107 (fetch() response objects are runtime class instances)
  url: string,
  token: string,
  timeoutMs: number,
  externalSignal?: AbortSignal | null,
): Promise<HttpResponse> {
  const signal = externalSignal
    ? AbortSignal.any([externalSignal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs);
  const init: FetchInit = { headers: requestHeaders(token), signal };
  const response = await fetch(url, init);
  return {
    status: response.status,
    meta: {
      retryAfter: response.headers.get("retry-after"),
      rateLimitLimit: response.headers.get("x-ratelimit-limit"),
      rateLimitRemaining: response.headers.get("x-ratelimit-remaining"),
      rateLimitReset: response.headers.get("x-ratelimit-reset"),
    },
    text: await response.text(),
  };
}

function isTimeout(error: unknown): boolean {
  const value: unknown = error;
  try {
    return (
      (value as { name: string }).name === "TimeoutError" ||
      (value as { name: string }).name === "AbortError"
    );
  } catch {
    return false;
  }
}

export function parseTimestamp(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/.exec(
    value,
  );
  if (!match) return null;
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = match
    .slice(1)
    .map((part: string): number => Number(part));
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return date.toISOString() ===
    `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}.000Z`
    ? date
    : null;
}

const STATUS_CODES: Readonly<Record<number, ApiStatus>> = {
  200: "ok",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  429: "rate_limit",
  451: "unavailable",
};

const SECONDARY_HINT = /secondary rate limit|abuse detection/;

/**
 * Classify an HTTP response using the status code plus the actual response
 * signals (rate-limit headers, Retry-After, and the GitHub message body).
 *
 * Note: `X-RateLimit-Reset` alone does NOT imply a secondary rate limit -
 * that header is also present on ordinary responses. A 403 is only treated as
 * a secondary rate limit when `Retry-After` is present or the response
 * message explicitly reports a secondary/abuse rate limit.
 */
export function classifyStatus(
  status: number,
  meta: ResponseMeta,
  message = "",
): ApiStatus {
  if (status === 403)
    return meta.rateLimitRemaining === "0"
      ? "rate_limit_primary"
      : meta.retryAfter !== null || SECONDARY_HINT.test(message.toLowerCase())
        ? "rate_limit_secondary"
        : "forbidden";
  return (
    STATUS_CODES[status] ??
    (status >= 500 && status < 600 ? "server_error" : "other_error")
  );
}

/**
 * Seconds to wait before retrying a rate-limited request. Honours
 * `Retry-After` (delta-seconds or HTTP-date), then `X-RateLimit-Reset` for the
 * primary limit, then exponential back-off for secondary limits.
 */
export function rateLimitWait(
  kind: RateLimitKind,
  meta: ResponseMeta,
  attempt: number,
  nowSeconds = Date.now() / 1000,
): number {
  const header = meta.retryAfter;
  const reset = integer(meta.rateLimitReset);
  // First finite candidate wins; the floor differs per source (the reset
  // timestamp gets a 2s grace, header values only 1s).
  const candidates: ReadonlyArray<readonly [number, number]> = [
    [header === null ? NaN : Number(header), 1],
    [header === null ? NaN : Date.parse(header) / 1000 - nowSeconds, 1],
    [reset === null ? NaN : reset - Math.trunc(nowSeconds) + 2, 2],
  ];
  const found = candidates.find(([seconds]) => Number.isFinite(seconds));
  return found
    ? Math.max(found[1], found[0])
    : SECONDARY_MIN_WAIT_SECONDS *
        (kind === "rate_limit_secondary" ? 2 ** Math.min(attempt, 4) : 1);
}

interface Quota {
  readonly limit: number | null;
  readonly remaining: number | null;
  readonly resetTs: number | null;
}

const NO_QUOTA: Quota = { limit: null, remaining: null, resetTs: null };

function failure(
  message: string,
  level: TokenFailure["level"] = "error",
  quota: Quota = NO_QUOTA,
): TokenFailure {
  return { ok: false, level, login: null, ...quota, message };
}

const TOKEN_MESSAGES: Readonly<
  Record<number, { readonly message: string; readonly level: "warn" | "error" }>
> = {
  401: {
    message: "Token rejected by GitHub - invalid, expired or revoked",
    level: "error",
  },
  403: {
    message:
      "Forbidden. For an org/SSO token, authorise it at https://github.com/settings/tokens",
    level: "error",
  },
};

const EXHAUSTED_TOKEN = "Token may be valid, but its rate limit is exhausted";

function parseMessage(text: string): string {
  try {
    const body = JSON.parse(text) as MessageBody;
    return typeof body.message === "string" ? body.message : "";
  } catch {
    return "";
  }
}

/** Failure text and retry policy per classified status, resolved by tables. */
type FailureStatus = Exclude<ApiStatus, "ok">;

const OUTCOMES: Readonly<
  Record<
    FailureStatus,
    { readonly error: string; readonly retry?: RetryPolicy }
  >
> = {
  unauthorized: { error: "Unauthorized (401) - token rejected" },
  forbidden: { error: "Forbidden (403)" },
  not_found: { error: "Not found (deleted / private)" },
  unavailable: { error: "Unavailable (DMCA / legal)" },
  rate_limit: {
    error: "Rate-limited",
    retry: { kind: "rate-limit", limit: "rate_limit" },
  },
  rate_limit_primary: {
    error: "Rate-limited",
    retry: { kind: "rate-limit", limit: "rate_limit_primary" },
  },
  rate_limit_secondary: {
    error: "Rate-limited",
    retry: { kind: "rate-limit", limit: "rate_limit_secondary" },
  },
  server_error: { error: "Server error", retry: { kind: "transient" } },
  other_error: { error: "Unexpected response" },
};

const outcomeFor = (kind: FailureStatus, status: number): string =>
  kind === "other_error" ? `HTTP ${status}` : OUTCOMES[kind].error;

const retryFor = (kind: FailureStatus): RetryPolicy | undefined =>
  OUTCOMES[kind].retry;

/** Validate the three fields the tool actually reads, then map them. */
function readRepo(text: string, meta: ResponseMeta): RepoInfo {
  let data: RepoPayload;
  try {
    data = JSON.parse(text) as RepoPayload;
  } catch {
    return repoFailure("Malformed API response", meta);
  }
  const shaped =
    (data.pushed_at === null || typeof data.pushed_at === "string") &&
    typeof data.archived === "boolean" &&
    typeof data.stargazers_count === "number" &&
    Number.isFinite(data.stargazers_count);
  if (!shaped) return repoFailure("Malformed API response", meta);
  const success: RepoSuccess = {
    ok: true,
    pushedAt: parseTimestamp(data.pushed_at),
    archived: data.archived,
    stars: Math.trunc(data.stargazers_count),
    meta,
  };
  return success;
}

export function makeGitHubClient(authToken: string): GitHubClient {
  async function checkToken(
    token: string,
    signal?: AbortSignal | null,
  ): Promise<TokenInfo> {
    token = token.trim();
    if (!token)
      return failure("No token - unauthenticated (60 requests/hour)", "warn", {
        limit: 60,
        remaining: null,
        resetTs: null,
      });
    let response: HttpResponse;
    try {
      response = await request(
        `${API_BASE}/user`,
        token,
        TOKEN_TIMEOUT_MS,
        signal,
      );
    } catch (error) {
      return failure(
        isTimeout(error)
          ? "Timed out talking to api.github.com"
          : `Cannot reach GitHub (${errorMessage(error)})`,
      );
    }
    const quota: Quota = {
      limit: integer(response.meta.rateLimitLimit),
      remaining: integer(response.meta.rateLimitRemaining),
      resetTs: integer(response.meta.rateLimitReset),
    };
    if (response.status === 200) {
      let login = "?";
      try {
        const body = JSON.parse(response.text) as LoginBody;
        if (typeof body.login === "string") login = body.login;
      } catch {
        /* Valid token, malformed body. */
      }
      return {
        ok: true,
        level: "ok",
        login,
        ...quota,
        message: `Valid - authenticated as ${login}`,
      };
    }
    if (response.status === 403 && quota.remaining === 0)
      return failure(EXHAUSTED_TOKEN, "warn", quota);
    const known = TOKEN_MESSAGES[response.status];
    return known
      ? failure(known.message, known.level, quota)
      : failure(`GitHub returned HTTP ${response.status}`, "error", quota);
  }

  /** Fetch repository metadata fresh from the API (nothing is cached). */
  async function fetchRepo(
    owner: string,
    repo: string,
    signal?: AbortSignal | null,
  ): Promise<RepoInfo> {
    let response: HttpResponse;
    try {
      response = await request(
        `${API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
        authToken,
        REQUEST_TIMEOUT_MS,
        signal,
      );
    } catch (error) {
      const cancelled =
        signal !== null && signal !== undefined && signal.aborted;
      return repoFailure(
        cancelled
          ? "Cancelled"
          : isTimeout(error)
            ? "Timeout"
            : "Connection error",
        emptyMeta,
        cancelled ? undefined : { kind: "transient" },
      );
    }
    const { status, meta, text } = response;
    const kind = classifyStatus(status, meta, parseMessage(text));
    if (kind === "ok") return readRepo(text, meta);
    const retry: RetryPolicy | undefined = retryFor(kind);
    return repoFailure(outcomeFor(kind, status), meta, retry);
  }
  return { checkToken, fetchRepo };
}

/**
 * Shared rate-limit state across workers. Quota information is taken from
 * ordinary response headers (`X-RateLimit-*`) so no extra `/rate_limit` calls
 * are needed while requests are flowing; when `remaining` hits zero every
 * worker waits for the shared reset time instead of burning retries.
 */
export class RateLimitCoordinator {
  private remaining: number | null = null;
  private resetTs: number | null = null;
  private readonly signal: AbortSignal | null;
  private readonly sleeper: Sleep;
  private readonly now: () => number;
  constructor(
    signal: AbortSignal | null,
    sleeper: Sleep = defaultSleep,
    now: () => number = Date.now,
  ) {
    this.signal = signal;
    this.sleeper = sleeper;
    this.now = now;
  }
  setInitial(quota: {
    remaining: number | null;
    resetTs: number | null;
  }): void {
    this.remaining = quota.remaining;
    this.resetTs = quota.resetTs;
  }
  noteResponse(meta: ResponseMeta): void {
    this.remaining = integer(meta.rateLimitRemaining) ?? this.remaining;
    this.resetTs = integer(meta.rateLimitReset) ?? this.resetTs;
  }
  async waitUntilReset(log: ((message: string) => void) | null): Promise<void> {
    if (this.remaining === null || this.remaining > 0 || this.signal?.aborted)
      return;
    const nowSeconds = this.now() / 1000;
    const wait = Math.max(0, (this.resetTs ?? nowSeconds) - nowSeconds) + 2;
    log?.(`Rate limit exhausted - waiting ${Math.round(wait)}s for reset`);
    await this.sleeper(wait, this.signal);
    if (!this.signal?.aborted) this.remaining = null;
  }
}
