import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Copy,
  ExternalLink,
  Link2,
  Search,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  ageDays,
  ageString,
  bucket,
  STATUS_BUCKETS,
} from "../../../src/core/classification.ts";
import { formatInteger, utcDate } from "../../../src/core/format.ts";
import type { RepoRecord, StatusKey } from "../../../src/core/types.ts";
import { pushedExact } from "../lib/presentation.ts";
import { Empty, Segmented, StatusBadge } from "./primitives.tsx";

type SortKey = "name" | "date" | "age" | "stars" | "status";
type SortDir = "asc" | "desc";
type StatusFilter = "all" | StatusKey;

const STATUS_RANK: Record<StatusKey, number> = {
  old: 0,
  stale: 1,
  archived: 2,
  aging: 3,
  active: 4,
  unknown: 5,
};

interface Props {
  results: readonly RepoRecord[];
  now: Date;
  selected: string | null;
  onSelect: (name: string | null) => void;
}

/** Sortable, filterable repository table. No rows are fabricated. */
export function ResultsTable({ results, now, selected, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [copied, setCopied] = useState<string | null>(null);

  const counts = useMemo(() => {
    const tally: Record<StatusKey, number> = {
      active: 0,
      aging: 0,
      old: 0,
      stale: 0,
      archived: 0,
      unknown: 0,
    };
    for (const record of results) tally[bucket(record, now)] += 1;
    return tally;
  }, [results, now]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = results.filter((record) => {
      if (status !== "all" && bucket(record, now) !== status) return false;
      if (!needle) return true;
      return (
        record.name.toLowerCase().includes(needle) ||
        record.sources.some((source) => source.toLowerCase().includes(needle))
      );
    });
    const direction = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case "name":
          return (
            a.name.toLowerCase().localeCompare(b.name.toLowerCase()) * direction
          );
        case "stars":
          return (a.stars - b.stars) * direction;
        case "age": {
          const daysA = ageDays(a, now);
          const daysB = ageDays(b, now);
          return ((daysA ?? -1) - (daysB ?? -1)) * direction;
        }
        case "status":
          return (
            (STATUS_RANK[bucket(a, now)] - STATUS_RANK[bucket(b, now)]) *
            direction
          );
        case "date":
        default:
          return (
            ((a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0)) * direction
          );
      }
    });
  }, [results, query, status, sortKey, sortDir, now]);

  const toggleSort = (key: SortKey): void => {
    if (sortKey === key) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else {
      setSortKey(key);
      setSortDir(key === "name" || key === "status" ? "asc" : "asc");
    }
  };

  const filtersActive = query.trim() !== "" || status !== "all";

  const copyLink = async (record: RepoRecord): Promise<void> => {
    try {
      await navigator.clipboard.writeText(record.url);
      setCopied(record.name);
      window.setTimeout(
        () => setCopied((value) => (value === record.name ? null : value)),
        1600,
      );
    } catch {
      setCopied(null);
    }
  };

  const copyVisible = async (): Promise<void> => {
    const links = rows.map((record) => record.url);
    if (!links.length) return;
    try {
      await navigator.clipboard.writeText(links.join("\n"));
      setCopied(`${rows.length} links`);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <div className="relative min-w-[180px] flex-1">
          <Search
            size={13}
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 left-2.5 opacity-50"
          />
          <input
            className="field pl-8"
            type="search"
            placeholder="Search repository or source file"
            aria-label="Search repositories"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Segmented<StatusFilter>
          label="Filter by freshness status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "all", label: "All", count: results.length },
            ...STATUS_BUCKETS.map(([key, label]) => ({
              value: key as StatusFilter,
              label,
              count: counts[key],
            })),
          ]}
        />
        {filtersActive ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setQuery("");
              setStatus("all");
            }}
          >
            <X size={13} aria-hidden="true" />
            Clear filters
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => void copyVisible()}
          disabled={!rows.length}
        >
          <Link2 size={13} aria-hidden="true" />
          Copy links
        </button>
      </div>

      <div
        className="max-h-[560px] overflow-auto rounded border"
        style={{ borderColor: "var(--line)" }}
      >
        <table className="data-table">
          <thead>
            <tr>
              <SortHeader
                label="Repository"
                active={sortKey === "name"}
                dir={sortDir}
                onClick={() => toggleSort("name")}
              />
              <SortHeader
                label="Last push"
                active={sortKey === "date"}
                dir={sortDir}
                onClick={() => toggleSort("date")}
                className="w-[104px]"
              />
              <SortHeader
                label="Age"
                active={sortKey === "age"}
                dir={sortDir}
                onClick={() => toggleSort("age")}
                className="w-[76px] text-right"
                align="right"
              />
              <SortHeader
                label="Stars"
                active={sortKey === "stars"}
                dir={sortDir}
                onClick={() => toggleSort("stars")}
                className="w-[80px] text-right"
                align="right"
              />
              <SortHeader
                label="Status"
                active={sortKey === "status"}
                dir={sortDir}
                onClick={() => toggleSort("status")}
                className="w-[120px]"
              />
              <th scope="col" className="hidden md:table-cell">
                Source
              </th>
              <th scope="col" className="w-[68px] text-right">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((record) => {
              const days = ageDays(record, now);
              const key = bucket(record, now);
              return (
                <tr
                  key={record.name}
                  data-selected={selected === record.name}
                  onClick={() =>
                    onSelect(selected === record.name ? null : record.name)
                  }
                  className="cursor-pointer"
                >
                  <td>
                    <button
                      type="button"
                      className="mono text-[12.5px] text-left hover:underline"
                      style={{ color: "var(--ink)" }}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelect(selected === record.name ? null : record.name);
                      }}
                    >
                      {record.name}
                    </button>
                  </td>
                  <td
                    className="mono text-[12px]"
                    style={{ color: "var(--ink-dim)" }}
                    title={pushedExact(record)}
                  >
                    {record.date === null ? "—" : utcDate(record.date)}
                  </td>
                  <td
                    className="num text-[12px]"
                    style={{ color: "var(--ink-dim)" }}
                  >
                    {days === null ? "—" : ageString(days)}
                  </td>
                  <td
                    className="num text-[12px]"
                    style={{ color: "var(--ink-dim)" }}
                  >
                    {formatInteger(record.stars)}
                  </td>
                  <td>
                    <StatusBadge status={key} />
                  </td>
                  <td
                    className="hidden max-w-[220px] truncate text-[11.5px] md:table-cell"
                    style={{ color: "var(--ink-faint)" }}
                    title={record.sources.join("\n")}
                  >
                    {record.sources.join(", ")}
                  </td>
                  <td className="text-right whitespace-nowrap">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm px-1.5"
                      title={`Copy ${record.url}`}
                      aria-label={`Copy link to ${record.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        void copyLink(record);
                      }}
                    >
                      <Copy size={13} aria-hidden="true" />
                    </button>
                    <a
                      className="btn btn-ghost btn-sm px-1.5"
                      href={record.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      title={`Open ${record.url} on GitHub`}
                      aria-label={`Open ${record.name} on GitHub (new tab)`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <Empty>
            {results.length === 0
              ? "No reachable repositories in this run."
              : "No repositories match the current search and filters."}
          </Empty>
        ) : null}
      </div>
      <p className="hint mt-1.5 flex items-center gap-2" aria-live="polite">
        <span>
          {rows.length === results.length
            ? `${results.length} repositor${results.length === 1 ? "y" : "ies"}`
            : `${rows.length} of ${results.length} repositories`}
        </span>
        {copied ? (
          <span style={{ color: "var(--ok)" }}>Copied {copied}.</span>
        ) : null}
      </p>
    </div>
  );
}

function SortHeader({
  label,
  active,
  dir,
  onClick,
  className = "",
  align = "left",
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
  className?: string;
  align?: "left" | "right";
}) {
  const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th
      scope="col"
      className={className}
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        className="inline-flex items-center gap-1 uppercase tracking-[0.04em]"
        style={{
          justifyContent: align === "right" ? "flex-end" : "flex-start",
          color: active ? "var(--ink)" : undefined,
        }}
        onClick={onClick}
      >
        {label}
        <Icon
          size={11}
          aria-hidden="true"
          className={active ? "opacity-80" : "opacity-40"}
        />
      </button>
    </th>
  );
}
