import { ageDays, statusLabel } from "../../../src/core/classification.ts";
import type {
  DisplayStatus,
  RepoRecord,
  StatusKey,
} from "../../../src/core/types.ts";

/**
 * Presentation-only helpers. Every freshness value comes from the shared
 * classification module; nothing here re-implements a bucket boundary.
 */

export interface StatusTone {
  key: StatusKey;
  label: DisplayStatus;
  color: string;
}

export const STATUS_TONE: Record<StatusKey, StatusTone> = {
  active: { key: "active", label: "Active", color: "var(--active)" },
  aging: { key: "aging", label: "Aging", color: "var(--aging)" },
  old: { key: "old", label: "Old", color: "var(--old)" },
  stale: { key: "stale", label: "Stale", color: "var(--stale)" },
  archived: { key: "archived", label: "Archived", color: "var(--archived)" },
  unknown: { key: "unknown", label: "Unknown", color: "var(--unknown)" },
};

export function labelFor(record: RepoRecord, now: Date): DisplayStatus {
  return statusLabel(ageDays(record, now), record.archived);
}

export function pushedExact(record: RepoRecord): string {
  return record.date === null
    ? "No push date reported by GitHub"
    : record.date.toISOString();
}

export function percentLabel(part: number, whole: number, digits = 0): string {
  return whole > 0 ? `${((part / whole) * 100).toFixed(digits)}%` : "—";
}

export function durationLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  if (seconds >= 3600)
    return `${Math.floor(seconds / 3600)}h ${Math.round((seconds % 3600) / 60)}m`;
  if (seconds >= 60)
    return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
  return `${Math.max(1, Math.round(seconds))}s`;
}

export function rateLabel(perSecond: number): string {
  if (!Number.isFinite(perSecond) || perSecond <= 0) return "—";
  if (perSecond < 0.1) return `${(perSecond * 60).toFixed(1)}/min`;
  return `${perSecond.toFixed(1)}/s`;
}

export function resetLabel(resetTs: number | null, now: number): string {
  if (resetTs === null) return "unknown";
  const seconds = Math.max(0, resetTs - Math.trunc(now / 1000));
  return seconds > 0 ? `resets in ${durationLabel(seconds)}` : "reset due";
}
