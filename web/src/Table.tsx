import { Copy, ExternalLink, Search, X } from "lucide-preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { PAGE_SIZE, visibleCount } from "./page.ts";
import { ageDays, bucket } from "../../src/core/classification.ts";
import type { RepoRecord, StatusKey } from "../../src/core/types.ts";
import { Button, Empty, Input, Badge, factOf, type Fact } from "./ui.tsx";

type SortKey = "name" | "pushed" | "age" | "stars" | "status";
export type Filter = "all" | StatusKey | "unreachable";

/** Stale first, then aging, archived, active, and no date last. */
const RANK: Record<StatusKey | "none", number> = {
  stale: 0,
  aging: 1,
  archived: 2,
  active: 3,
  none: 4,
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
  status: (a, b, now) =>
    RANK[bucket(a, now) ?? "none"] - RANK[bucket(b, now) ?? "none"],
};

const MOBILE_SORT: ReadonlyArray<{
  label: string;
  key: SortKey;
  desc: boolean;
}> = [
  { label: "Stalest first", key: "status", desc: false },
  { label: "Reverse status", key: "status", desc: true },
  { label: "Newest push", key: "pushed", desc: true },
  { label: "Oldest push", key: "pushed", desc: false },
  { label: "Oldest age", key: "age", desc: true },
  { label: "Youngest age", key: "age", desc: false },
  { label: "Name A–Z", key: "name", desc: false },
  { label: "Name Z–A", key: "name", desc: true },
  { label: "Most stars", key: "stars", desc: true },
  { label: "Fewest stars", key: "stars", desc: false },
];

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
  filter,
  onFilter,
  onView,
}: {
  results: readonly RepoRecord[];
  now: Date;
  /** The status filter shared with the results summary cards. */
  filter: Filter;
  onFilter: (filter: Filter) => void;
  /** Reports the rows currently shown, after filter, search and sort. */
  onView?: (rows: readonly RepoRecord[]) => void;
}) {
  const [query, setQuery] = useState("");
  // Stale first: the order a maintainer usually wants to act on.
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: "status",
    desc: false,
  });
  const [open, setOpen] = useState<string | null>(null);
  const selectedMobileButton = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const needle = query.trim().toLowerCase();
  const rows = useMemo(
    () =>
      filter === "unreachable"
        ? []
        : results
            .filter(
              (record) => filter === "all" || bucket(record, now) === filter,
            )
            .filter(
              (record) =>
                !needle ||
                record.name.toLowerCase().includes(needle) ||
                record.sources.some((source) =>
                  source.toLowerCase().includes(needle),
                ),
            )
            .toSorted(
              (a, b) => COMPARE[sort.key](a, b, now) * (sort.desc ? -1 : 1),
            ),
    [results, now, filter, needle, sort.key, sort.desc],
  );
  // A changed search, sort or result set starts at page one without a
  // render-time state update. Exports still receive all filtered rows.
  const pageKey = `${filter}\0${needle}\0${sort.key}\0${sort.desc}`;
  const [pageState, setPageState] = useState({
    key: pageKey,
    results,
    pages: 1,
  });
  const currentPages =
    pageState.key === pageKey && pageState.results === results
      ? pageState.pages
      : 1;
  const displayed = rows.slice(0, visibleCount(rows.length, currentPages));
  const selected = displayed.find((record) => record.name === open) ?? null;
  useEffect(() => {
    onView?.(rows);
  }, [rows, onView]);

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
    <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 pb-2.5">
          <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[170px] sm:flex-1">
            <Search
              size={13}
              aria-hidden="true"
              className="pointer-events-none absolute top-2.5 left-2.5 opacity-50"
            />
            <Input
              type="search"
              className="pl-8"
              placeholder="Search repositories or files"
              aria-label="Search repositories"
              value={query}
              onInput={(event) => setQuery(event.currentTarget.value)}
            />
          </div>
          {query || filter !== "all" ? (
            <Button
              size="sm"
              onClick={() => {
                setQuery("");
                onFilter("all");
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

        <label className="mobile-sort label" htmlFor="mobile-sort">
          Sort repositories
          <select
            id="mobile-sort"
            className="field"
            value={`${sort.key}:${sort.desc}`}
            onChange={(event) => {
              const choice = MOBILE_SORT.find(
                ({ key, desc }) =>
                  `${key}:${desc}` === event.currentTarget.value,
              );
              if (choice) setSort({ key: choice.key, desc: choice.desc });
            }}
          >
            {MOBILE_SORT.map(({ label, key, desc }) => (
              <option key={`${key}:${desc}`} value={`${key}:${desc}`}>
                {label}
              </option>
            ))}
          </select>
        </label>

        {/* Phones: one card per repository, no horizontal scrolling. */}
        <ul className="repo-cards">
          {displayed.map((record) => {
            const fact = factOf(record, now);
            return (
              <li key={record.name}>
                <button
                  type="button"
                  className="repo-card"
                  {...(open === record.name
                    ? { ref: selectedMobileButton }
                    : {})}
                  data-selected={open === record.name}
                  aria-expanded={open === record.name}
                  aria-controls={
                    open === record.name ? "mobile-repo-detail" : undefined
                  }
                  onClick={() =>
                    setOpen(open === record.name ? null : record.name)
                  }
                >
                  <span className="repo-card-head">
                    <span className="mono truncate text-[13px]">
                      {fact.name}
                    </span>
                    <Badge status={fact.status} />
                  </span>
                  <span className="repo-card-meta mono">
                    <span>{fact.pushed}</span>
                    <span>{fact.age}</span>
                    <span>★ {fact.stars}</span>
                  </span>
                </button>
                {open === record.name ? (
                  <div className="mobile-detail" id="mobile-repo-detail">
                    <RepoDetails
                      record={record}
                      now={now}
                      copied={copied === "detail"}
                      onClose={() => {
                        selectedMobileButton.current?.focus();
                        setOpen(null);
                      }}
                      onCopy={() => void copy("detail", record.url)}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        {rows.length === 0 ? (
          <Empty>
            {filter === "unreachable"
              ? "Unreachable repositories are listed below."
              : results.length === 0
                ? "No reachable repositories."
                : "No matches."}
          </Empty>
        ) : null}

        <div className="repo-table-scroll">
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
              {displayed.map((record) => {
                const fact = factOf(record, now);
                const selected = open === record.name;
                return (
                  <tr
                    key={record.name}
                    data-selected={selected}
                    aria-expanded={selected}
                    aria-label={`Details for ${fact.name}`}
                    tabIndex={0}
                    onClick={() => setOpen(selected ? null : record.name)}
                    onKeyDown={(event) => {
                      // Let copy/link controls handle their own keyboard events.
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setOpen(selected ? null : record.name);
                      }
                    }}
                  >
                    <td>
                      <span className="mono row-title">{fact.name}</span>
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
        </div>

        {displayed.length < rows.length ? (
          <Button
            size="sm"
            onClick={() =>
              setPageState({ key: pageKey, results, pages: currentPages + 1 })
            }
          >
            Show next {Math.min(PAGE_SIZE, rows.length - displayed.length)}{" "}
            repositories
          </Button>
        ) : null}
        <p className="hint mt-1.5" aria-live="polite">
          {rows.length === results.length
            ? `${results.length} repositories`
            : `${rows.length} of ${results.length} repositories`}
          {displayed.length < rows.length
            ? ` · showing ${displayed.length}`
            : ""}
          {copied && copied !== "all" ? ` · copied ${copied}` : ""}
        </p>
      </div>

      {selected ? (
        <div className="detail lg:flex-none">
          <RepoDetails
            record={selected}
            now={now}
            copied={copied === "detail"}
            onClose={() => setOpen(null)}
            onCopy={() => void copy("detail", selected.url)}
          />
        </div>
      ) : null}
    </div>
  );
}

function RepoDetails({
  record,
  now,
  copied,
  onClose,
  onCopy,
}: {
  record: RepoRecord;
  now: Date;
  copied: boolean;
  onClose: () => void;
  onCopy: () => void;
}) {
  return (
    <aside
      className="panel detail-panel"
      aria-label={`Details for ${record.name}`}
    >
      <header className="panel-head">
        <h3 className="mono panel-title truncate" title={record.name}>
          {record.name}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto px-1.5"
          aria-label="Close details"
          onClick={onClose}
        >
          <X size={14} aria-hidden="true" />
        </Button>
      </header>
      <div className="panel-body">
        <DetailBody record={record} now={now} />
        <div className="mt-3 flex flex-wrap gap-2">
          <a
            className="btn btn-sm"
            href={record.url}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={13} aria-hidden="true" />
            Open on GitHub
          </a>
          <Button size="sm" onClick={onCopy}>
            <Copy size={13} aria-hidden="true" />
            {copied ? "Copied" : "Copy URL"}
          </Button>
        </div>
      </div>
    </aside>
  );
}

function DetailBody({ record, now }: { record: RepoRecord; now: Date }) {
  const fact: Fact = factOf(record, now);
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["Status", fact.status ?? "No date"],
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
