import { Copy, ExternalLink, X } from "lucide-react";
import { useState } from "react";
import { ageDays, ageString } from "../../../src/core/classification.ts";
import { formatInteger, utcDate } from "../../../src/core/format.ts";
import type { RepoRecord } from "../../../src/core/types.ts";
import { labelFor, pushedExact, STATUS_TONE } from "../lib/presentation.ts";
import { StatusBadge } from "./primitives.tsx";

/** Side panel: the metadata GitHub actually returned for one repository. */
export function RepoDetail({
  record,
  now,
  onClose,
}: {
  record: RepoRecord;
  now: Date;
  onClose: () => void;
}) {
  const days = ageDays(record, now);
  const status = labelFor(record, now);
  const key = record.archived
    ? "archived"
    : days === null
      ? "unknown"
      : days > 5 * 365
        ? "stale"
        : days > 3 * 365
          ? "old"
          : days > 365
            ? "aging"
            : "active";
  const [copied, setCopied] = useState(false);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(record.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <aside
      className="panel sticky top-4"
      aria-label={`Details for ${record.name}`}
      style={{ borderColor: "var(--line-strong)" }}
    >
      <header className="panel-head items-start">
        <div className="min-w-0">
          <h2
            className="mono truncate text-[13px] font-semibold"
            title={record.name}
          >
            {record.name}
          </h2>
          <div className="mt-1">
            <StatusBadge status={key} />
          </div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm ml-auto px-1.5"
          onClick={onClose}
          aria-label="Close details"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </header>
      <div className="panel-body space-y-3">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[12.5px]">
          <Field label="Last push">
            <span className="mono" title={pushedExact(record)}>
              {record.date === null ? "not reported" : utcDate(record.date)}
            </span>
          </Field>
          <Field label="Age">
            <span className="mono">
              {days === null ? "—" : ageString(days)}
            </span>
          </Field>
          <Field label="Stars">
            <span className="mono">{formatInteger(record.stars)}</span>
          </Field>
          <Field label="Archived">
            <span className="mono">{record.archived ? "yes" : "no"}</span>
          </Field>
          <Field label="Status" wide>
            <span style={{ color: STATUS_TONE[key].color }}>{status}</span>
          </Field>
          <Field
            label={record.sources.length === 1 ? "Source file" : "Source files"}
            wide
          >
            <ul className="space-y-0.5">
              {record.sources.map((source) => (
                <li
                  key={source}
                  className="mono break-all text-[11.5px]"
                  style={{ color: "var(--ink-dim)" }}
                >
                  {source}
                </li>
              ))}
            </ul>
          </Field>
        </dl>
        <div className="flex flex-wrap gap-2">
          <a
            className="btn btn-sm"
            href={record.url}
            target="_blank"
            rel="noreferrer noopener"
          >
            <ExternalLink size={13} aria-hidden="true" />
            Open on GitHub
          </a>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void copy()}
          >
            <Copy size={13} aria-hidden="true" />
            {copied ? "Copied" : "Copy URL"}
          </button>
        </div>
        <p className="hint">
          From one live{" "}
          <span className="mono">GET /repos/{`{owner}/{repo}`}</span> request:{" "}
          <span className="mono">pushed_at</span>,{" "}
          <span className="mono">archived</span> and{" "}
          <span className="mono">stargazers_count</span>. Nothing else is
          fetched.
        </p>
      </div>
    </aside>
  );
}

function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <dt
        className="text-[11px] uppercase tracking-wider"
        style={{ color: "var(--ink-faint)" }}
      >
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}
