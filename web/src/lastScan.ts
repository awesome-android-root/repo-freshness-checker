import type { ProcessResult, RepoRecord } from "../../src/core/types.ts";

/**
 * The last finished scan is kept for the tab's session so a refresh, or the
 * service-worker update that reloads the page, does not throw away results the
 * user just waited for. It holds repository metadata only: no token, no file
 * contents. Storage can be blocked, so every access is guarded.
 */
const KEY = "rfc-last-scan";

interface StoredRecord {
  readonly name: string;
  readonly url: string;
  readonly date: string | null;
  readonly archived: boolean;
  readonly stars: number;
  readonly sources: readonly string[];
}

interface StoredScan {
  readonly total: number;
  readonly cancelled: boolean;
  readonly unprocessed: number;
  readonly results: readonly StoredRecord[];
  readonly errors: readonly { name: string; url: string; error: string }[];
}

export interface LastScan {
  readonly total: number;
  readonly result: ProcessResult;
}

/** Pure form of the stored run, so the format can be tested without storage. */
export function encodeLastScan(total: number, result: ProcessResult): string {
  const stored: StoredScan = {
    total,
    cancelled: result.cancelled,
    unprocessed: result.unprocessed,
    results: result.results.map((record) => ({
      name: record.name,
      url: record.url,
      date: record.date?.toISOString() ?? null,
      archived: record.archived,
      stars: record.stars,
      sources: record.sources,
    })),
    errors: result.errors.map((error) => ({
      name: error.name,
      url: error.url,
      error: error.error,
    })),
  };
  return JSON.stringify(stored);
}

export function saveLastScan(total: number, result: ProcessResult): void {
  try {
    sessionStorage.setItem(KEY, encodeLastScan(total, result));
  } catch {
    /* storage can be blocked or full; the scan still shows in memory */
  }
}

export function clearLastScan(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

function reviveRecord(record: StoredRecord): RepoRecord {
  const date = record.date === null ? null : new Date(record.date);
  return {
    name: record.name,
    url: record.url,
    date: date && !Number.isNaN(date.getTime()) ? date : null,
    archived: record.archived === true,
    stars: Number.isFinite(record.stars) ? record.stars : 0,
    sources: Array.isArray(record.sources) ? record.sources.map(String) : [],
  };
}

/**
 * Revive a stored run, or null when the value is absent, damaged, or from a
 * different shape: a bad cache must never break the page it restores into.
 */
export function decodeLastScan(raw: string | null): LastScan | null {
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as Partial<StoredScan> | null;
    if (!stored || !Array.isArray(stored.results)) return null;
    return {
      total: Number(stored.total) || stored.results.length,
      result: {
        results: stored.results.map(reviveRecord),
        errors: Array.isArray(stored.errors) ? stored.errors : [],
        cancelled: stored.cancelled === true,
        unprocessed: Number(stored.unprocessed) || 0,
      },
    };
  } catch {
    return null;
  }
}

export function loadLastScan(): LastScan | null {
  try {
    return decodeLastScan(sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}
