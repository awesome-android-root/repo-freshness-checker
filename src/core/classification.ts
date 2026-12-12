import { AGING_DAYS, DAY_MS, STALE_DAYS, YEAR_DAYS } from "../constants.ts";
import type {
  DisplayStatus,
  ErrorRecord,
  HealthLabel,
  RepoRecord,
  StatusKey,
  Summary,
} from "./types.ts";

export type { Summary } from "./types.ts";

/** Health categories in reading order. Archived is shown separately. */
export const STATUS_BUCKETS: ReadonlyArray<
  readonly [StatusKey, DisplayStatus, string]
> = [
  ["active", "Active", "under 1 year"],
  ["aging", "Aging", "1-1.5 years"],
  ["stale", "Stale", "1.5+ years"],
  ["archived", "Archived", "read-only"],
];
export const STATUS_LABEL: Record<StatusKey, DisplayStatus> = {
  active: "Active",
  aging: "Aging",
  stale: "Stale",
  archived: "Archived",
};

/** Days since the last update, or null when GitHub reported no date. */
export function ageDays(
  record: Pick<RepoRecord, "date">,
  now: Date,
): number | null {
  return record.date === null
    ? null
    : Math.max(0, Math.floor((now.getTime() - record.date.getTime()) / DAY_MS));
}

/** The health category for an age in days. */
export function bucketForDays(days: number): Exclude<StatusKey, "archived"> {
  return days >= STALE_DAYS ? "stale" : days >= AGING_DAYS ? "aging" : "active";
}

/** Null only when GitHub reported no date and the repository is not archived. */
export function bucket(
  record: RepoRecord | Pick<RepoRecord, "date" | "archived">,
  now: Date,
): StatusKey | null {
  if (record.archived) return "archived";
  const days = ageDays(record, now);
  return days === null ? null : bucketForDays(days);
}

export function statusLabel(
  days: number | null,
  archived: boolean,
): DisplayStatus | null {
  if (archived) return "Archived";
  return days === null ? null : STATUS_LABEL[bucketForDays(days)];
}

export function ageString(days: number): string {
  if (days <= 0) return "today";
  const years = Math.trunc(days / YEAR_DAYS);
  const months = Math.trunc((days % YEAR_DAYS) / 30);
  return years
    ? `${years}y${months ? ` ${months}m` : ""}`
    : months
      ? `${months}m`
      : `${Math.trunc(days)}d`;
}
function groupErrors(errors: readonly ErrorRecord[]): Record<string, number> {
  const counts = new Map<string, number>();
  for (const error of errors) {
    const key = error.error || "Unknown error";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Object.fromEntries(
    [...counts].sort(([a, ac], [b, bc]) => bc - ac || a.localeCompare(b)),
  );
}

export function summarize(
  results: readonly RepoRecord[],
  errors: readonly ErrorRecord[],
  now: Date,
): Summary {
  const counts: Record<StatusKey, number> = {
    active: 0,
    aging: 0,
    stale: 0,
    archived: 0,
  };
  const dated: RepoRecord[] = [];
  const ages: number[] = [];
  let stars = 0;
  for (const record of results) {
    const status = bucket(record, now);
    if (status) counts[status] += 1;
    stars += record.stars;
    if (record.date) {
      dated.push(record);
      ages.push(ageDays(record, now) ?? 0);
    }
  }
  dated.sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0));
  ages.sort((a, b) => a - b);
  // Live = reachable, dated and not archived. Health is the share of those
  // updated within the last 12 months.
  const live = counts.active + counts.aging + counts.stale;
  const fresh = counts.active;
  const ratio = live ? fresh / live : 0;
  const healthLabel: HealthLabel = !live
    ? "No data"
    : ratio >= 0.9
      ? "Excellent"
      : ratio >= 0.7
        ? "Fair"
        : ratio >= 0.4
          ? "Poor"
          : "Critical";
  const middle = Math.floor(ages.length / 2);
  const medianDays = !ages.length
    ? null
    : ages.length % 2
      ? (ages[middle] ?? 0)
      : Math.floor(((ages[middle - 1] ?? 0) + (ages[middle] ?? 0)) / 2);
  return {
    counts,
    totalOk: results.length,
    totalErr: errors.length,
    total: results.length + errors.length,
    stars,
    oldest: dated[0] ?? null,
    newest: dated.at(-1) ?? null,
    medianDays,
    fresh,
    live,
    ratio,
    healthLabel,
    errorKinds: groupErrors(errors),
  };
}
