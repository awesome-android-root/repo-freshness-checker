import { Copy, ExternalLink, Search, X } from "lucide-react";
import { useState } from "react";
import {
  ageDays,
  bucket,
  STATUS_BUCKETS,
} from "../../src/core/classification.ts";
import type { RepoRecord, StatusKey } from "../../src/core/types.ts";
import { Button, Empty, Input, Badge, factOf, type Fact } from "./ui.tsx";

type SortKey = "name" | "pushed" | "age" | "stars" | "status";
type Filter = "all" | StatusKey;

const RANK: Record<StatusKey, number> = {
  old: 0,
  stale: 1,
  archived: 2,
  aging: 3,
  active: 4,
  unknown: 5,
};

/** One comparator per column; direction is applied once by the caller. */
const COMPARE: Record<
  SortKey,
  (a: RepoRecord, b: RepoRecord, now: Date) => number
> = {
  name: (a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
  pushed: (a, b) => (a.date?.getTime() ?? -1) - (b.date?.getTime() ?? -1),
  age: (a, b, now) => (ageDays(a, now) ?? -1) - (ageDays(b, now) ?? -1),
  stars: (a, b) => a.stars - b.stars,
  status: (a, b, now) => RANK[bucket(a, now)] - RANK[bucket(b, now)],
};

const COLUMNS: ReadonlyArray<readonly [SortKey, string, string]> = [
  ["name", "Repository", ""],
  ["pushed", "Last push", "w-[100px]"],
  ["age", "Age", "w-[72px] text-right"],
  ["stars", "Stars", "w-[78px] text-right"],
  ["status", "Status", "w-[112px]"],
];

export function RepoTable({
  results,
  now,
}: {
  results: readonly RepoRecord[];
  now: Date;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "pushed",
    desc: false,
  });
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const needle = query.trim().toLowerCase();
  const rows = results
    .filter((record) => filter === "all" || bucket(record, now) === filter)
    .filter(
      (record) =>
        !needle ||
        record.name.toLowerCase().includes(needle) ||
        record.sources.some((source) => source.toLowerCase().includes(needle)),
    )
    .sort((a, b) => COMPARE[sort.key](a, b, now) * (sort.desc ? -1 : 1));
  const selected = rows.find((record) => record.name === open) ?? null;

  const copy = async (key: string, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(
        () => setCopied((value) => (value === key ? null : value)),
        1500,
      );
    } catch {
      setCopied(null);
    }
  };

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 pb-2.5">
          <div className="relative min-w-[170px] flex-1">
            <Search
              size={13}
              aria-hidden="true"
              className="pointer-events-none absolute top-2.5 left-2.5 opacity-50"
            />
            <Input
              type="search"
              className="pl-8"
              placeholder="Search repository or source file"
              aria-label="Search repositories"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="segmented" role="group" aria-label="Filter by status">
            {(
              [
                ["all", "All", results.length],
                ...STATUS_BUCKETS.map(
                  ([key, label]) => [key, label, 0] as const,
                ),
              ] as ReadonlyArray<readonly [Filter, string, number]>
            ).map(([key, label]) => {
              const count =
                key === "all"
                  ? results.length
                  : results.filter((record) => bucket(record, now) === key)
                      .length;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  data-active={filter === key}
                  onClick={() => setFilter(key)}
                  disabled={key !== "all" && count === 0}
                >
                  {label}
                  <span className="mono">
                    {count || label === "All" ? count : ""}
                  </span>
                </button>
              );
            })}
          </div>
          {query || filter !== "all" ? (
            <Button
              size="sm"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              <X size={13} aria-hidden="true" />
              Clear filters
            </Button>
          ) : null}
          <Button
            size="sm"
            disabled={!rows.length}
            onClick={() =>
              void copy("all", rows.map((record) => record.url).join("\n"))
            }
          >
            <Copy size={13} aria-hidden="true" />
            {copied === "all" ? "Copied" : "Copy links"}
          </Button>
        </div>

        <div
          className="max-h-[600px] overflow-auto rounded border"
          style={{ borderColor: "var(--line)" }}
        >
          <table className="data-table">
            <thead>
              <tr>
                {COLUMNS.map(([key, label, cls]) => (
                  <th
                    key={key}
                    scope="col"
                    className={cls}
                    aria-sort={
                      sort.key === key
                        ? sort.desc
                          ? "descending"
                          : "ascending"
                        : "none"
                    }
                  >
                    <button
                      type="button"
                      className="th-sort"
                      onClick={() =>
                        setSort((previous) =>
                          previous.key === key
                            ? { key, desc: !previous.desc }
                            : { key, desc: false },
                        )
                      }
                    >
                      {label}
                      <span aria-hidden="true" className="sort-mark">
                        {sort.key === key ? (sort.desc ? "↓" : "↑") : ""}
                      </span>
                    </button>
                  </th>
                ))}
                <th scope="col" className="hidden md:table-cell">
                  Source
                </th>
                <th scope="col" className="w-[64px]">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((record) => {
                const fact = factOf(record, now);
                return (
                  <tr
                    key={record.name}
                    data-selected={open === record.name}
                    onClick={() =>
                      setOpen(open === record.name ? null : record.name)
                    }
                  >
                    <td>
                      <button
                        type="button"
                        className="mono row-title"
                        onClick={() =>
                          setOpen(open === record.name ? null : record.name)
                        }
                      >
                        {fact.name}
                      </button>
                    </td>
                    <td className="mono dim" title={fact.pushedTitle}>
                      {fact.pushed}
                    </td>
                    <td className="num dim">{fact.age}</td>
                    <td className="num dim">{fact.stars}</td>
                    <td>
                      <Badge status={fact.status} />
                    </td>
                    <td
                      className="hidden max-w-[200px] truncate faint md:table-cell"
                      title={record.sources.join("\n")}
                    >
                      {record.sources.join(", ")}
                    </td>
                    <td className="whitespace-nowrap text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="px-1.5"
                        aria-label={`Copy link to ${record.name}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          void copy(record.name, record.url);
                        }}
                      >
                        <Copy size={13} aria-hidden="true" />
                      </Button>
                      <a
                        className="btn btn-ghost btn-sm px-1.5"
                        href={record.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${record.name} on GitHub`}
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

        <p className="hint mt-1.5" aria-live="polite">
          {rows.length === results.length
            ? `${results.length} repositories`
            : `${rows.length} of ${results.length} repositories`}
          {copied && copied !== "all" ? ` · copied ${copied}` : ""}
        </p>
      </div>

      {selected ? (
        <aside
          className="panel detail"
          aria-label={`Details for ${selected.name}`}
        >
          <header className="panel-head">
            <h3 className="mono panel-title truncate" title={selected.name}>
              {selected.name}
            </h3>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto px-1.5"
              aria-label="Close details"
              onClick={() => setOpen(null)}
            >
              <X size={14} aria-hidden="true" />
            </Button>
          </header>
          <div className="panel-body">
            <DetailBody record={selected} now={now} />
            <div className="mt-3 flex flex-wrap gap-2">
              <a
                className="btn btn-sm"
                href={selected.url}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={13} aria-hidden="true" />
                Open on GitHub
              </a>
              <Button
                size="sm"
                onClick={() => void copy("detail", selected.url)}
              >
                <Copy size={13} aria-hidden="true" />
                {copied === "detail" ? "Copied" : "Copy URL"}
              </Button>
            </div>
          </div>
        </aside>
      ) : null}
    </div>
  );
}

function DetailBody({ record, now }: { record: RepoRecord; now: Date }) {
  const fact: Fact = factOf(record, now);
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["Status", fact.status],
    ["Last push", fact.pushed],
    ["Age", fact.age],
    ["Stars", fact.stars],
    ["Archived", record.archived ? "yes" : "no"],
  ];
  return (
    <dl className="space-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3">
          <dt className="tile-label">{label}</dt>
          <dd className="mono t-meta">{value}</dd>
        </div>
      ))}
      <div>
        <dt className="tile-label">
          {record.sources.length === 1 ? "Source file" : "Source files"}
        </dt>
        <dd className="mono faint mt-0.5 space-y-0.5 t-micro">
          {record.sources.map((source) => (
            <div key={source} className="break-all">
              {source}
            </div>
          ))}
        </dd>
      </div>
    </dl>
  );
}
