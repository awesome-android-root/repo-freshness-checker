/** Shared configuration for the web app and its tests. */
export const VERSION = "3.1.0";
export const API_BASE = "https://api.github.com";
/**
 * GraphQL endpoint. GraphQL costs one request per batch instead of one per
 * repository, and is the only API that can ask for many repositories in a
 * single round trip: 40 repositories measured 2.4 s one-at-a-time over REST
 * versus 0.9 s as five batched queries (see README).
 */
export const GRAPHQL_BASE = "https://api.github.com/graphql";
export const DEFAULT_BATCH = 8;
export const MIN_BATCH = 1;
export const MAX_BATCH = 50;
export const REQUEST_TIMEOUT_MS = 15_000;
export const TOKEN_TIMEOUT_MS = 10_000;
export const MAX_RETRIES = 3;
export const SECONDARY_MIN_WAIT_SECONDS = 60;
export const DAY_MS = 86_400_000;
export const YEAR_DAYS = 365;
/** Health thresholds, in days since the last update. 18 months is 547.5 days. */
export const AGING_DAYS = 365;
export const STALE_DAYS = 548;

/**
 * Pinned REST API version. GitHub selects this version when the header is
 * present; see
 * https://docs.github.com/en/rest/about-the-rest-api/api-versions
 */
export const API_VERSION = "2022-11-28";
