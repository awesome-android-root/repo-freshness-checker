/**
 * Shared configuration that is safe in any runtime (Node, Bun, browser).
 *
 * Node-only configuration lives in `src/cli/config.ts` so that importing this
 * module never pulls `node:*` into the browser dependency graph.
 */
export const VERSION = "3.1.0";
export const API_BASE = "https://api.github.com";
export const DEFAULT_WORKERS = 15;
export const MIN_WORKERS = 1;
export const MAX_WORKERS = 50;
export const REQUEST_TIMEOUT_MS = 15_000;
export const TOKEN_TIMEOUT_MS = 10_000;
export const MAX_RETRIES = 3;
export const SECONDARY_MIN_WAIT_SECONDS = 60;
export const DAY_MS = 86_400_000;
export const YEAR_DAYS = 365;
export const DEFAULT_OUTPUT = "freshness_report";

/**
 * Pinned REST API version. GitHub selects this version when the header is
 * present; see
 * https://docs.github.com/en/rest/about-the-rest-api/api-versions
 */
export const API_VERSION = "2022-11-28";
