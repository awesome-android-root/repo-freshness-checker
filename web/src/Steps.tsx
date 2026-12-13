import {
  ChevronDown,
  CircleStop,
  Download,
  FileText,
  Play,
  RotateCcw,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-preact";
import { useRef, useState } from "preact/hooks";
import type { TargetedDragEvent, TargetedEvent } from "preact";
import { MAX_BATCH, MIN_BATCH } from "../../src/constants.ts";
import { formatInteger } from "../../src/core/format.ts";
import { errorGroup, type ErrorGroup } from "../../src/core/errors.ts";
import { summarize } from "../../src/core/classification.ts";
import type { ErrorRecord, RepoRecord } from "../../src/core/types.ts";
import {
  LARGE_IMPORT,
  bytesLabel,
  pct,
  duration,
  rate,
  type Preview,
} from "./model.ts";
import type { LogEvent, Scan } from "./useScan.ts";
import { RepoTable, type Filter } from "./Table.tsx";
import { Button, Card, Note, facets, toneOf } from "./ui.tsx";

const MARKDOWN_ACCEPT = ".md";
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" });
/** Scans at least this large ask for confirmation before cancelling. */
const LARGE_SCAN = 100;
const GROUP_LABEL: Record<ErrorGroup, string> = {
  "not-found": "Not found or private",
  forbidden: "Forbidden",
  "rate-limited": "Rate limited",
  network: "Network",
  other: "Other",
};
const GROUP_ORDER: readonly ErrorGroup[] = [
  "not-found",
  "forbidden",
  "rate-limited",
  "network",
  "other",
];

/** Select Markdown files. Choosing files imports them immediately. */
export function ImportStep({
  onFiles,
  disabled,
}: {
  onFiles: (files: readonly File[]) => void;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const pick = (event: TargetedEvent<HTMLInputElement>): void => {
    const chosen = [...(event.currentTarget.files ?? [])];
    // Clearing the value lets the same file be selected again later.
    event.currentTarget.value = "";
    if (chosen.length) onFiles(chosen);
  };
  const drop = (event: TargetedDragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDrag(false);
    const chosen = [...(event.dataTransfer?.files ?? [])];
    if (chosen.length) onFiles(chosen);
  };

  return (
    <Card title="Import">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={disabled ? (event) => event.preventDefault() : drop}
        className="dropzone"
        data-drag={drag}
      >
        <Upload size={18} aria-hidden="true" className="opacity-55" />
        <p className="text-[var(--t-ui)] font-medium">Drop .md files here</p>
        <Button
          disabled={disabled}
          className="justify-center"
          onClick={() => input.current?.click()}
        >
          <FileText size={14} aria-hidden="true" />
          Select files
        </Button>
        <p className="hint">Only .md files are imported.</p>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        accept={MARKDOWN_ACCEPT}
        className="sr-only"
        aria-label="Select Markdown files"
        disabled={disabled}
        onChange={pick}
      />
    </Card>
  );
}

/**
 * Preview: the files that will be checked. Each file can be removed on its own,
 * or several can be selected and removed together, before any request is made.
 */
export function PreviewStep({
  preview,
  onClear,
  onRemove,
  disabled,
}: {
  preview: Preview;
  onClear: () => void;
  onRemove: (ids: readonly string[]) => void;
  disabled: boolean;
}) {
  const { docs, repos, problems } = preview;
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  // Only files that are still loaded can be selected, so a removed file cannot
  // be removed twice.
  const selected = docs
    .filter((doc) => picked.has(doc.id))
    .map((doc) => doc.id);
  const bytes = docs.reduce((sum, doc) => sum + doc.bytes, 0);
  const large = docs.length > LARGE_IMPORT.files || bytes > LARGE_IMPORT.bytes;

  const toggle = (id: string): void =>
    setPicked((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const removeSelected = (): void => {
    onRemove(selected);
    setPicked(new Set());
  };

  return (
    <Card
      title="Files"
      aside={
        docs.length ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={onClear}
          >
            <Trash2 size={13} aria-hidden="true" />
            Clear all
          </Button>
        ) : null
      }
    >
      {docs.length === 0 ? (
        <p className="hint">
          No files yet. Repositories are read only from full{" "}
          <span className="mono">https://github.com/owner/repo</span> links.
        </p>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="t-meta mr-auto">
              <span className="mono">{docs.length}</span> files ·{" "}
              <span className="mono">{repos.length}</span> repos ·{" "}
              <span className="mono">{bytesLabel(bytes)}</span>
            </p>
            <Button
              size="sm"
              variant="danger"
              disabled={disabled || selected.length === 0}
              onClick={removeSelected}
            >
              <Trash2 size={13} aria-hidden="true" />
              Remove selected ({selected.length})
            </Button>
          </div>
          {large ? (
            <Note tone="warn">
              Large import: {docs.length} files, {bytesLabel(bytes)}. The scan
              will take a while and can be cancelled at any time.
            </Note>
          ) : null}
          {problems.map((problem) => (
            <Note key={problem} tone="warn">
              {problem}
            </Note>
          ))}
          {repos.length === 0 ? (
            <Note tone="warn">
              No GitHub repository links found in these files. Supported form:{" "}
              <span className="mono">https://github.com/owner/repo</span>.
            </Note>
          ) : null}
          <ul className="scroll-list" aria-label="Imported files">
            {docs.map((doc) => {
              const links = repos.filter((repo) =>
                repo.sources.includes(doc.source),
              ).length;
              return (
                <li key={doc.id} className="items-center">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={picked.has(doc.id)}
                      disabled={disabled}
                      onChange={() => toggle(doc.id)}
                    />
                    <span className="mono t-meta min-w-0 break-all">
                      {doc.source}
                    </span>
                  </label>
                  <span className="faint t-micro">
                    {links ? (
                      `${links} link${links === 1 ? "" : "s"}`
                    ) : (
                      <span style={{ color: "var(--warn)" }}>no links</span>
                    )}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={disabled}
                    aria-label={`Remove ${doc.source}`}
                    onClick={() => onRemove([doc.id])}
                  >
                    <Trash2 size={13} aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}

/**
 * Scan: the one action that starts a run, with the request size beside it.
 *
 * The token lives in the account menu in the header, not here: scanning and
 * signing in are separate jobs, and the token is entered once rather than on
 * every run. Everything this panel needs about the credential is derived.
 */
export function ScanPanel({
  files,
  count,
  batchSize,
  onBatchSize,
  token,
  tokenOk,
  checkingToken,
  requestToken,
  onStart,
}: {
  files: number;
  count: number;
  batchSize: number;
  onBatchSize: (value: number) => void;
  token: string;
  /** The token in the field has been verified with GitHub. */
  tokenOk: boolean;
  checkingToken: boolean;
  /** Opens the account menu, where a token is entered. */
  requestToken: () => void;
  onStart: () => void;
}) {
  const anonymous = token.trim() === "";
  const noun = count === 1 ? "repository" : "repositories";
  const requests =
    count === 0
      ? 0
      : anonymous
        ? count
        : Math.ceil(count / Math.max(MIN_BATCH, batchSize));
  return (
    <Card
      title="Scan"
      aside={
        <span className="t-micro faint">
          {anonymous
            ? "No token"
            : tokenOk
              ? "Token verified"
              : "Token unverified"}
        </span>
      }
    >
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <p className="t-ui">
            {count === 0 ? (
              "Nothing to scan yet"
            ) : (
              <>
                <span className="mono">{formatInteger(count)}</span> {noun} from{" "}
                <span className="mono">{formatInteger(files)}</span> file
                {files === 1 ? "" : "s"}
              </>
            )}
          </p>
          <p id="batch-hint" className="hint mt-0.5">
            {count === 0 ? (
              <>
                Repositories are read from{" "}
                <span className="mono">https://github.com/owner/repo</span>{" "}
                links in the files above.
              </>
            ) : anonymous ? (
              <>
                One request per repository, about 60 an hour.{" "}
                <button
                  type="button"
                  className="link-btn"
                  onClick={requestToken}
                >
                  Add a token
                </button>{" "}
                to batch {batchSize} per request at 5,000 an hour.
              </>
            ) : tokenOk ? (
              <>
                Batched scan: about {formatInteger(requests)} request
                {requests === 1 ? "" : "s"} at {batchSize} repositories each.
              </>
            ) : (
              <>
                The token has not been verified.{" "}
                <button
                  type="button"
                  className="link-btn"
                  onClick={requestToken}
                >
                  Check it
                </button>{" "}
                in the account menu, or scan anyway.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="batch" htmlFor="batch">
            <span className="label mb-1">Repos per request</span>
            <input
              id="batch"
              type="number"
              inputMode="numeric"
              min={MIN_BATCH}
              max={MAX_BATCH}
              value={batchSize}
              className="field mono field-batch"
              aria-describedby="batch-hint"
              onInput={(event) => {
                // An empty field is a transient state while retyping: keep the
                // last valid value instead of clamping "" to the minimum.
                const raw = event.currentTarget.value;
                if (raw === "") return;
                const next = Math.round(Number(raw));
                if (Number.isInteger(next))
                  onBatchSize(Math.min(MAX_BATCH, Math.max(MIN_BATCH, next)));
              }}
              onBlur={(event) => {
                event.currentTarget.value = String(batchSize);
              }}
            />
          </label>
          <Button
            variant="primary"
            disabled={count === 0 || checkingToken}
            onClick={onStart}
            className="grow sm:grow-0"
          >
            <Play size={14} aria-hidden="true" />
            {checkingToken ? "Verifying token…" : `Scan ${noun}`}
          </Button>
        </div>
      </div>
      {anonymous && count > 60 ? (
        <div className="mt-3">
          <Note tone="warn">
            <strong>No token:</strong> {formatInteger(count)} repositor
            {count === 1 ? "y" : "ies"} means one request each, and anonymous
            access allows about 60 an hour. A token raises the limit to 5,000 an
            hour and batches requests.
          </Note>
        </div>
      ) : null}
    </Card>
  );
}

/** Progress from real engine callbacks. No timers, no invented counts. */
export function ScanStep({
  scan,
  log,
  onCancel,
  onRescan,
  onDismiss,
}: {
  scan: Scan;
  log: readonly LogEvent[];
  onCancel: () => void;
  /** Run the same repositories again, keeping this card's place in the page. */
  onRescan: () => void;
  /** Hide the finished-scan card; results and the summary row stay. */
  onDismiss: () => void;
}) {
  // Large scans take minutes, so cancelling one goes through a native modal
  // dialog: focus is trapped, Escape dismisses it, and the page behind is inert.
  const confirmDialog = useRef<HTMLDialogElement>(null);
  if (scan.kind === "idle") return null;
  const total =
    scan.kind === "running" || scan.kind === "done" ? scan.total : 0;
  const progress = scan.kind === "running" ? scan.progress : null;
  const finished = scan.kind === "done" ? scan.result : null;
  const checked = finished
    ? finished.results.length + finished.errors.length
    : (progress?.cur ?? 0);
  const ok = finished ? finished.results.length : (progress?.ok ?? 0);
  const failed = checked - ok;
  const left = total - checked;
  const title =
    scan.kind === "done"
      ? scan.result.cancelled
        ? "Scan cancelled"
        : "Scan complete"
      : scan.kind === "failed"
        ? "Scan failed"
        : "Scanning";
  const askCancel = (): void => {
    if (total >= LARGE_SCAN) confirmDialog.current?.showModal();
    else onCancel();
  };
  const eta = progress && progress.eta > 0 ? duration(progress.eta) : null;
  // Without files there is nothing to run again; the summary row offers the
  // same action, so it stays the single source of truth for "scan again".
  const canRescan = total > 0;
  return (
    <Card
      title={title}
      aside={
        scan.kind === "running" ? (
          <Button
            variant="danger"
            size="sm"
            disabled={scan.cancelling}
            onClick={askCancel}
          >
            <CircleStop size={13} aria-hidden="true" />
            {scan.cancelling ? "Cancelling…" : "Cancel scan"}
          </Button>
        ) : scan.kind === "failed" ? (
          <div className="flex items-center gap-1.5">
            <Button size="sm" onClick={onRescan} disabled={!canRescan}>
              <RotateCcw size={13} aria-hidden="true" />
              Try again
            </Button>
            <Button size="sm" variant="ghost" onClick={onDismiss}>
              Dismiss
            </Button>
          </div>
        ) : (
          // A finished run is already summarised under its title, and the row
          // above carries "Scan again": the card only needs to be dismissable.
          <Button size="sm" variant="ghost" onClick={onDismiss}>
            Dismiss
          </Button>
        )
      }
    >
      <div className="space-y-2.5">
        <dialog
          ref={confirmDialog}
          className="confirm"
          aria-labelledby="confirm-title"
        >
          <form method="dialog" className="space-y-4">
            <h3 id="confirm-title" className="panel-title">
              Stop this scan?
            </h3>
            <p className="dim t-ui">
              <span className="mono">{formatInteger(left)}</span> repositor
              {left === 1 ? "y is" : "ies are"} still unchecked. Completed
              results are kept.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="submit" value="keep" autoFocus>
                Keep scanning
              </Button>
              <Button
                type="submit"
                variant="danger"
                value="stop"
                onClick={onCancel}
              >
                Stop scan
              </Button>
            </div>
          </form>
        </dialog>
        {scan.kind !== "failed" ? (
          <>
            <progress
              className="scan-progress"
              data-state={
                scan.kind === "done" && scan.result.cancelled
                  ? "cancelled"
                  : undefined
              }
              value={checked}
              max={total || 1}
              aria-label="Repositories checked"
            />
            <p className="t-ui" role="status">
              Checked <span className="mono">{formatInteger(checked)}</span> of{" "}
              <span className="mono">{formatInteger(total)}</span>
              <span aria-hidden="true"> · </span>
              Failed{" "}
              <span
                className="mono"
                style={failed > 0 ? { color: "var(--danger)" } : undefined}
              >
                {formatInteger(failed)}
              </span>
              {eta ? (
                <>
                  <span aria-hidden="true"> · </span>
                  ETA <span className="mono">{eta}</span>
                </>
              ) : null}
            </p>
            {log.length ? (
              <details>
                <summary className="label cursor-pointer">
                  Activity log ({log.length})
                </summary>
                <p className="hint mt-1.5">
                  Successful <span className="mono">{formatInteger(ok)}</span>
                  {" · "}Remaining{" "}
                  <span className="mono">{formatInteger(left)}</span>
                  {" · "}Rate{" "}
                  <span className="mono">{rate(progress?.rate ?? 0)}</span>
                </p>
                <ul className="scroll-list mono t-micro mt-2">
                  {log.map((event) => (
                    <li key={event.id}>
                      <span className="faint">{clock.format(event.at)}</span>
                      <span
                        style={{
                          color:
                            event.level === "rate-limit"
                              ? "var(--warn)"
                              : "var(--ink-dim)",
                        }}
                      >
                        {event.message}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </>
        ) : (
          <Note tone="error">
            <span className="inline-flex items-start gap-1.5">
              <TriangleAlert
                size={14}
                className="mt-0.5 flex-none"
                aria-hidden="true"
              />
              <span>
                Scan failed: {scan.error}. Check the files and token, then try
                again.
              </span>
            </span>
          </Note>
        )}
      </div>
    </Card>
  );
}

/** One download control: Markdown, HTML, or both, applied to what is shown. */
function DownloadMenu({
  rows,
  total,
  filtered,
  onDownload,
}: {
  rows: number;
  total: number;
  filtered: boolean;
  onDownload: (format: "md" | "html" | "both") => void;
}) {
  const close = (event: TargetedEvent<HTMLButtonElement>): void => {
    (event.currentTarget as HTMLElement)
      .closest("details")
      ?.removeAttribute("open");
  };
  return (
    <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 sm:w-auto">
      <span className="t-micro faint">
        {filtered ? `${rows} of ${total} rows` : `${total} rows`}
      </span>
      <details className="dl-menu">
        <summary aria-label="Download report">
          <Download size={13} aria-hidden="true" />
          Download
          <ChevronDown size={12} aria-hidden="true" />
        </summary>
        <div className="dl-menu-body">
          <Button
            size="sm"
            onClick={(event) => {
              onDownload("md");
              close(event);
            }}
          >
            Markdown
          </Button>
          <Button
            size="sm"
            onClick={(event) => {
              onDownload("html");
              close(event);
            }}
          >
            HTML
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={(event) => {
              onDownload("both");
              close(event);
            }}
          >
            Both
          </Button>
        </div>
      </details>
    </div>
  );
}

/** Results: counts by status, then the table, then unreachable repositories. */
export function ResultsStep({
  results,
  errors,
  total,
  cancelled,
  now,
  view,
  onView,
  onDownload,
  restored = false,
}: {
  results: readonly RepoRecord[];
  errors: readonly ErrorRecord[];
  total: number;
  cancelled: boolean;
  now: Date;
  /** The rows the table currently shows, or null before it reports. */
  view: readonly RepoRecord[] | null;
  onView: (rows: readonly RepoRecord[]) => void;
  onDownload: (format: "md" | "html" | "both") => void;
  /** These results were restored from the tab's session, not just scanned. */
  restored?: boolean;
}) {
  const summary = summarize(results, errors, now);
  const unprocessed = total - results.length - errors.length;
  const fresh = facets(results, now);
  const filtered = view !== null && view.length < results.length;
  const checked = results.length + errors.length;
  const byGroup = Object.groupBy(errors, (error) => errorGroup(error.error));
  const groups = GROUP_ORDER.flatMap((group) =>
    byGroup[group] ? [{ group, items: byGroup[group] }] : [],
  );
  // The counts row is the table filter: each count toggles the table to that
  // status. "Unreachable" shows the table empty on purpose and lists the
  // errors below.
  const [filter, setFilter] = useState<Filter>("all");
  const toggle = (key: Filter): void => setFilter(filter === key ? "all" : key);

  return (
    <div className="space-y-3">
      {restored ? (
        <p className="t-micro faint">
          Restored from this tab's session. Scan again to refresh the dates.
        </p>
      ) : null}
      {cancelled || unprocessed > 0 ? (
        <Note tone="warn">
          <strong>Incomplete run.</strong> {checked} of {total} repositories
          checked; {unprocessed} unprocessed.
        </Note>
      ) : null}

      <Card
        title="Results"
        aside={
          <DownloadMenu
            rows={view?.length ?? results.length}
            total={results.length}
            filtered={filtered}
            onDownload={onDownload}
          />
        }
      >
        <div className="space-y-3">
          {filtered && view !== null ? (
            <p className="t-micro faint">
              Downloads include only the {view.length} rows shown.
            </p>
          ) : null}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter by status"
          >
            {fresh.map(({ key, label, range, count }) => (
              <button
                key={key}
                type="button"
                className="stat-filter"
                aria-pressed={filter === key}
                aria-label={`Filter to ${label}`}
                disabled={count === 0 && filter !== key}
                onClick={() => toggle(key)}
              >
                <span
                  className="badge-swatch"
                  style={{
                    background: count ? toneOf(label) : "var(--line-strong)",
                  }}
                  aria-hidden="true"
                />
                {label}
                <span className="stat-range">{range}</span>
                <span className="stat-count">{count}</span>
              </button>
            ))}
            <button
              type="button"
              className="stat-filter"
              aria-pressed={filter === "unreachable"}
              aria-label="Filter to unreachable"
              disabled={errors.length === 0}
              onClick={() => toggle("unreachable")}
            >
              <span
                className="badge-swatch"
                style={{
                  background: errors.length
                    ? toneOf("Unreachable")
                    : "var(--line-strong)",
                }}
                aria-hidden="true"
              />
              Unreachable
              <span className="stat-count">{errors.length}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="t-meta font-medium">
              Health: {summary.healthLabel}
            </span>
            <span className="t-meta faint">
              {summary.live
                ? `${pct(summary.fresh, summary.live)} of live repos active (under 1 yr)`
                : "no live repos"}
            </span>
          </div>
          <div
            className="flex h-2 w-full overflow-hidden rounded-full"
            aria-hidden="true"
            style={{ background: "var(--raised)" }}
          >
            {fresh.map(
              ({ key, label, count }) =>
                count > 0 && (
                  <span
                    key={key}
                    style={{
                      width: `${(count / Math.max(1, summary.totalOk)) * 100}%`,
                      background: toneOf(label),
                    }}
                  />
                ),
            )}
          </div>
        </div>
      </Card>

      <div className="panel">
        <header className="panel-head">
          <h2 className="panel-title">Repositories</h2>
        </header>
        <div className="p-3">
          <RepoTable
            results={results}
            now={now}
            filter={filter}
            onFilter={setFilter}
            onView={onView}
          />
        </div>
      </div>

      {errors.length ? (
        <Card title={`Unreachable (${errors.length})`}>
          <p className="hint mb-3">
            Repository names come from your Markdown files. Check the names,
            your token, or whether the repos still exist, then start a new scan.
          </p>
          <ul className="mb-3 flex flex-wrap gap-1.5 t-micro">
            {groups.map(({ group, items }) => (
              <li key={group} className="badge">
                {GROUP_LABEL[group]} · {items.length}
              </li>
            ))}
          </ul>
          <div className="space-y-3">
            {groups.map(({ group, items }) => (
              <section key={group} aria-label={GROUP_LABEL[group]}>
                <h3 className="label">{GROUP_LABEL[group]}</h3>
                <ul className="scroll-list">
                  {items.map((error) => (
                    <li key={error.name}>
                      <a
                        className="mono t-meta"
                        href={error.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {error.name}
                      </a>
                      <span
                        style={{ color: "var(--danger)" }}
                        className="t-meta"
                      >
                        {error.error}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
