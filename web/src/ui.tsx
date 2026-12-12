import type { ComponentChildren, ComponentProps } from "preact";
import { STATUS_BUCKETS } from "../../src/core/classification.ts";
import type {
  DisplayStatus,
  RepoRecord,
  StatusKey,
} from "../../src/core/types.ts";
import {
  ageDays,
  ageString,
  bucket,
  statusLabel,
} from "../../src/core/classification.ts";
import { formatInteger, utcDate } from "../../src/core/format.ts";

/** The only status palette in the app; the HTML report keeps its own copy. */
const TONE: Record<DisplayStatus, string> = {
  Active: "var(--active)",
  Aging: "var(--aging)",
  Stale: "var(--stale)",
  Archived: "var(--archived)",
  Unreachable: "var(--danger)",
};

export const toneOf = (status: DisplayStatus): string => TONE[status];

export interface Facet {
  readonly key: StatusKey;
  readonly label: DisplayStatus;
  readonly range: string;
  readonly count: number;
}

/** Freshness facets in report order, counted with the shared `bucket()`. */
export function facets(results: readonly RepoRecord[], now: Date): Facet[] {
  const counts = new Map<StatusKey, number>();
  for (const record of results) {
    const key = bucket(record, now);
    // Unflagged repositories are not a facet, so they are not counted here.
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return STATUS_BUCKETS.map(([key, label, range]) => ({
    key,
    label,
    range,
    count: counts.get(key) ?? 0,
  }));
}

export const ageOf = (record: RepoRecord, now: Date): string => {
  const days = ageDays(record, now);
  return days === null ? "—" : ageString(days);
};

export const statusOf = (record: RepoRecord, now: Date): DisplayStatus | null =>
  statusLabel(ageDays(record, now), record.archived);

export function Badge({ status }: { status: DisplayStatus | null }) {
  // A repository with no flag is shown plainly: it is neither stale nor aging.
  if (status === null) return <span className="faint">—</span>;
  return (
    <span className="badge" style={{ color: TONE[status] }}>
      <span className="dot" aria-hidden="true" />
      {status}
    </span>
  );
}

export function Button({
  variant = "default",
  size = "md",
  ...props
}: ComponentProps<"button"> & {
  variant?: "default" | "primary" | "ghost" | "danger";
  size?: "md" | "sm";
}) {
  return (
    <button
      type="button"
      {...props}
      className={`btn ${variant === "default" ? "" : `btn-${variant}`} ${size === "sm" ? "btn-sm" : ""} ${props.className ?? ""}`}
    />
  );
}

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={`field ${props.className ?? ""}`} />;
}

export function Card({
  step,
  title,
  aside,
  children,
}: {
  step?: string;
  title: string;
  aside?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <section className="panel" aria-label={title}>
      <header className="panel-head">
        {step ? <span className="panel-step">{step}</span> : null}
        <h2 className="panel-title">{title}</h2>
        {aside ? (
          <div className="ml-auto flex items-center gap-2">{aside}</div>
        ) : null}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

export function Tile({
  label,
  value,
  note,
  alert,
}: {
  label: string;
  value: string;
  note?: string | undefined;
  alert?: boolean | undefined;
}) {
  return (
    <div>
      <dt className="tile-label">{label}</dt>
      <dd
        className="tile-value"
        style={alert ? { color: "var(--warn)" } : undefined}
      >
        {value}
        {note ? <span className="tile-note">{note}</span> : null}
      </dd>
    </div>
  );
}

/** One neutral surface for notices, hints and errors: tone picks the ink. */
export function Note({
  tone = "info",
  children,
}: {
  tone?: "info" | "warn" | "error";
  children: ComponentChildren;
}) {
  const color =
    tone === "error"
      ? "var(--danger)"
      : tone === "warn"
        ? "var(--warn)"
        : "var(--ink-dim)";
  return (
    <p
      role={tone === "info" ? undefined : "alert"}
      className="note"
      style={{
        borderColor: `color-mix(in srgb, ${color} 35%, var(--line))`,
        color,
      }}
    >
      {children}
    </p>
  );
}

export function Empty({ children }: { children: ComponentChildren }) {
  return <p className="empty">{children}</p>;
}

/** Repository facts, formatted once so tables, panels and reports agree. */
export interface Fact {
  readonly name: string;
  readonly url: string;
  readonly pushed: string;
  readonly pushedTitle: string;
  readonly age: string;
  readonly stars: string;
  readonly status: DisplayStatus | null;
  readonly sources: readonly string[];
}

export const factOf = (record: RepoRecord, now: Date): Fact => ({
  name: record.name,
  url: record.url,
  pushed: record.date === null ? "—" : utcDate(record.date),
  pushedTitle: record.date?.toISOString() ?? "GitHub reported no push date",
  age: ageOf(record, now),
  stars: formatInteger(record.stars),
  status: statusOf(record, now),
  sources: record.sources,
});
