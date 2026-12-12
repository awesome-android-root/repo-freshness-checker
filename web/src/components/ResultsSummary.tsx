import { STATUS_BUCKETS, summarize } from "../../../src/core/classification.ts";
import { formatInteger } from "../../../src/core/format.ts";
import type { ErrorRecord, RepoRecord } from "../../../src/core/types.ts";
import { ageString } from "../../../src/core/classification.ts";
import { percentLabel, STATUS_TONE } from "../lib/presentation.ts";

export interface SummaryBlockProps {
  results: readonly RepoRecord[];
  errors: readonly ErrorRecord[];
  total: number;
  unprocessed: number;
  now: Date;
}

export function ResultsSummary({
  results,
  errors,
  total,
  unprocessed,
  now,
}: SummaryBlockProps) {
  const summary = summarize(results, errors, now);
  const reachable = summary.totalOk;
  const segments = STATUS_BUCKETS.filter(([key]) => summary.counts[key] > 0);
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Discovered" value={formatInteger(total)} />
        <Tile label="Reachable" value={formatInteger(reachable)} />
        <Tile
          label="Unreachable"
          value={formatInteger(summary.totalErr)}
          tone={summary.totalErr > 0 ? "var(--danger)" : undefined}
        />
        <Tile
          label="Unprocessed"
          value={formatInteger(unprocessed)}
          tone={unprocessed > 0 ? "var(--warn)" : undefined}
        />
        <Tile
          label="Stars"
          value={formatInteger(summary.stars)}
          detail="total"
        />
        <Tile
          label="Health"
          value={summary.healthLabel}
          detail={
            summary.live > 0
              ? `${percentLabel(summary.fresh, summary.live)} < 1 yr`
              : "no live repos"
          }
        />
      </dl>

      <div>
        <div
          className="flex h-2 w-full overflow-hidden rounded-full"
          style={{ background: "var(--raised)" }}
          role="img"
          aria-label="Freshness distribution"
        >
          {segments.map(([key]) => (
            <span
              key={key}
              style={{
                width: `${(summary.counts[key] / Math.max(1, reachable)) * 100}%`,
                background: STATUS_TONE[key].color,
              }}
              title={`${STATUS_TONE[key].label}: ${summary.counts[key]}`}
            />
          ))}
        </div>
        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]">
          {STATUS_BUCKETS.map(([key, label, range]) => (
            <li key={key} className="flex items-center gap-1.5">
              <span
                className="inline-block size-2 rounded-[2px]"
                style={{
                  background:
                    summary.counts[key] > 0
                      ? STATUS_TONE[key].color
                      : "var(--line-strong)",
                }}
                aria-hidden="true"
              />
              <span style={{ color: "var(--ink-dim)" }}>{label}</span>
              <span className="mono" style={{ color: "var(--ink)" }}>
                {summary.counts[key]}
              </span>
              <span style={{ color: "var(--ink-faint)" }}>{range}</span>
            </li>
          ))}
        </ul>
        {summary.medianDays !== null ? (
          <p className="hint mt-1.5">
            Median age of last push {ageString(summary.medianDays)} · oldest{" "}
            {summary.oldest?.name ?? "—"} · newest {summary.newest?.name ?? "—"}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: string | undefined;
}) {
  return (
    <div>
      <dt
        className="text-[11px] uppercase tracking-wider"
        style={{ color: "var(--ink-faint)" }}
      >
        {label}
      </dt>
      <dd
        className="mono text-[17px] leading-tight"
        style={tone ? { color: tone } : undefined}
      >
        {value}
        {detail ? (
          <span
            className="ml-1.5 text-[11px]"
            style={{ color: "var(--ink-faint)" }}
          >
            {detail}
          </span>
        ) : null}
      </dd>
    </div>
  );
}
