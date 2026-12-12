import {
  CircleStop,
  Download,
  FileText,
  FolderOpen,
  KeyRound,
  Play,
  RotateCcw,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-preact";
import { useRef, useState } from "preact/hooks";
import type { TargetedDragEvent, TargetedEvent } from "preact";
import {
  DEFAULT_BATCH,
  MAX_RETRIES,
  MAX_BATCH,
  MIN_BATCH,
} from "../../src/constants.ts";
import { formatInteger } from "../../src/core/format.ts";
import { summarize } from "../../src/core/classification.ts";
import type {
  ErrorRecord,
  RepoRecord,
  TokenInfo,
} from "../../src/core/types.ts";
import {
  pct,
  duration,
  rate,
  quota,
  type Pick,
  type Preview,
} from "./model.ts";
import type { LogEvent, Scan } from "./useScan.ts";
import { RepoTable } from "./Table.tsx";
import { Button, Card, Input, Note, Tile, facets, toneOf } from "./ui.tsx";

const MARKDOWN_ACCEPT = ".md,.markdown,text/markdown";

/** Import: files, drag and drop, folder picker with a graceful fallback. */
export function ImportStep({
  onFiles,
  onFolder,
  disabled,
}: {
  onFiles: (files: readonly File[]) => void;
  onFolder: (pick: Pick) => void;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"files" | "folder">("files");
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = (event: TargetedEvent<HTMLInputElement>): void => {
    const chosen = [...(event.currentTarget.files ?? [])];
    event.currentTarget.value = "";
    if (chosen.length) onFiles(chosen);
  };
  const browse = (next: "files" | "folder"): void => {
    setMode(next);
    // webkitdirectory must be set before the click to apply to the picker.
    requestAnimationFrame(() => input.current?.click());
  };
  const drop = (event: TargetedDragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setDrag(false);
    const chosen = [...(event.dataTransfer?.files ?? [])];
    if (chosen.length) onFiles(chosen);
    else
      setError(
        "Browsers cannot drop a folder. Use “Choose folder” for a directory.",
      );
  };
  const chooseFolder = async (): Promise<void> => {
    setError(null);
    const picker = window.showDirectoryPicker;
    if (!picker) {
      browse("folder");
      return;
    }
    try {
      onFolder({ kind: "directory", dir: await picker({ mode: "read" }) });
    } catch {
      setError("Folder could not be read. Choose files instead.");
    }
  };

  return (
    <Card step="01" title="Import Markdown">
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
        <p className="text-[var(--t-ui)] font-medium">
          Drop Markdown files here
        </p>
        <div className="flex w-full max-w-xs flex-wrap justify-center gap-2 sm:w-auto">
          <Button
            disabled={disabled}
            className="flex-1 justify-center"
            onClick={() => browse("files")}
          >
            <FileText size={14} aria-hidden="true" />
            Choose files
          </Button>
          <Button
            disabled={disabled}
            className="flex-1 justify-center"
            onClick={() => void chooseFolder()}
          >
            <FolderOpen size={14} aria-hidden="true" />
            Choose folder
          </Button>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        className="sr-only"
        aria-label={
          mode === "folder"
            ? "Choose a folder of Markdown files"
            : "Choose Markdown files"
        }
        accept={mode === "folder" ? undefined : MARKDOWN_ACCEPT}
        {...(mode === "folder" ? { webkitdirectory: "", directory: "" } : null)}
        onChange={pick}
      />
      {error ? (
        <div className="mt-2">
          <Note tone="error">{error}</Note>
        </div>
      ) : null}
    </Card>
  );
}

/** Preview: exactly what will be checked, before a single request is made. */
export function PreviewStep({
  preview,
  onClear,
  disabled,
}: {
  preview: Preview;
  onClear: () => void;
  disabled: boolean;
}) {
  const { docs, repos, problems, matched } = preview;
  return (
    <Card
      step="02"
      title="Preview"
      aside={
        docs.length ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={onClear}
          >
            <Trash2 size={13} aria-hidden="true" />
            Clear
          </Button>
        ) : null
      }
    >
      {docs.length === 0 ? (
        <p className="hint">
          No Markdown loaded. A repository is only recognised where a full{" "}
          <span className="mono">https://github.com/owner/repo</span> URL
          appears; bare <span className="mono">owner/repo</span> text is never
          resolved.
        </p>
      ) : (
        <div className="space-y-2.5">
          <p className="t-meta">
            <span className="mono">{docs.length}</span> files ·{" "}
            <span className="mono">{repos.length}</span> unique repositories ·{" "}
            <span className="mono">{matched}</span> files matched
            {problems.length ? (
              <span style={{ color: "var(--warn)" }}>
                {" "}
                · {problems.length} warning(s)
              </span>
            ) : null}
          </p>
          {problems.map((problem) => (
            <Note key={problem} tone="warn">
              {problem}
            </Note>
          ))}
          {repos.length === 0 ? (
            <Note tone="warn">
              No GitHub repository URLs found. Supported form:{" "}
              <span className="mono">https://github.com/owner/repo</span>
              {docs.length > 1 ? ` across ${docs.length} files.` : "."}
            </Note>
          ) : (
            <ul className="scroll-list">
              {repos.map((repo) => (
                <li key={`${repo.owner}/${repo.repo}`.toLowerCase()}>
                  <a
                    className="mono t-meta"
                    href={`https://github.com/${repo.owner}/${repo.repo}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {repo.owner}/{repo.repo}
                  </a>
                  <span className="faint min-w-0 break-words t-micro">
                    {repo.sources.join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

/** Scan: token (optional), worker count, start. */
export function SetupStep({
  count,
  token,
  onToken,
  tokenStatus,
  checking,
  onCheck,
  onClearToken,
  batchSize,
  onBatchSize,
  onStart,
}: {
  count: number;
  token: string;
  onToken: (value: string) => void;
  tokenStatus: TokenInfo | null;
  checking: boolean;
  onCheck: () => void;
  onClearToken: () => void;
  batchSize: number;
  onBatchSize: (value: number) => void;
  onStart: () => void;
}) {
  return (
    <Card step="03" title="Scan">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          onStart();
        }}
      >
        <div className="w-full min-w-0 sm:flex-1">
          <label className="label" htmlFor="token">
            GitHub token <span className="faint">optional</span>
          </label>
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <div className="relative min-w-0 flex-1">
              <KeyRound
                size={13}
                aria-hidden="true"
                className="pointer-events-none absolute top-2.5 left-2.5 opacity-50"
              />
              <Input
                id="token"
                type="password"
                className="mono pl-8"
                autoComplete="off"
                spellcheck={false}
                placeholder="ghp_… (public repos need no scopes)"
                value={token}
                onInput={(event) => onToken(event.currentTarget.value)}
              />
            </div>
            <div className="flex gap-2">
              <Button disabled={!token.trim() || checking} onClick={onCheck}>
                {checking ? "Checking…" : "Validate"}
              </Button>
              <Button
                variant="ghost"
                disabled={!token && !tokenStatus}
                onClick={onClearToken}
                aria-label="Clear token"
              >
                <Trash2 size={14} aria-hidden="true" />
              </Button>
            </div>
          </div>
          <p className="hint mt-1">
            Memory only — never stored, logged, or written to reports.
          </p>
          {tokenStatus ? (
            <p
              className="mt-1 flex flex-wrap items-baseline gap-x-2 t-meta"
              role="status"
            >
              <span
                style={{
                  color: tokenStatus.ok ? "var(--ok)" : "var(--danger)",
                }}
              >
                {tokenStatus.message}
              </span>
              <span className="mono faint">{quota(tokenStatus)}</span>
            </p>
          ) : null}
        </div>

        <div className="w-full sm:w-auto">
          <label className="label" htmlFor="batch">
            Per request
          </label>
          <Input
            id="batch"
            type="number"
            min={MIN_BATCH}
            max={MAX_BATCH}
            value={batchSize}
            className="mono w-full sm:field-auto"
            onInput={(event) => {
              // An empty field is a transient state while retyping: keep the
              // last valid value instead of clamping "" to the minimum.
              const raw = event.currentTarget.value;
              if (raw === "") return;
              const next = Number(raw);
              if (Number.isInteger(next))
                onBatchSize(Math.min(MAX_BATCH, Math.max(MIN_BATCH, next)));
            }}
            onBlur={(event) => {
              event.currentTarget.value = String(batchSize);
            }}
          />
        </div>

        <Button
          variant="primary"
          type="submit"
          disabled={count === 0}
          className="w-full sm:w-auto"
        >
          <Play size={14} aria-hidden="true" />
          Scan {count} repositor{count === 1 ? "y" : "ies"}
        </Button>
        <p className="hint w-full">
          Repositories checked per GraphQL request ({MIN_BATCH}–{MAX_BATCH},
          default {DEFAULT_BATCH}). Fewer requests means fewer round trips;
          every repository still gets {MAX_RETRIES} retries.
        </p>
      </form>
    </Card>
  );
}

/** Progress from real engine callbacks — no timers, no invented percentages. */
export function ScanStep({
  scan,
  log,
  onCancel,
  onReset,
}: {
  scan: Scan;
  log: readonly LogEvent[];
  onCancel: () => void;
  onReset: () => void;
}) {
  if (scan.kind === "idle") return null;
  const total =
    scan.kind === "running"
      ? scan.total
      : scan.kind === "done"
        ? scan.total
        : 0;
  const done =
    scan.kind === "done"
      ? scan.result.results.length + scan.result.errors.length
      : scan.kind === "running"
        ? (scan.progress?.cur ?? 0)
        : 0;
  const title =
    scan.kind === "done"
      ? scan.result.cancelled
        ? "Scan cancelled"
        : "Scan complete"
      : scan.kind === "failed"
        ? "Scan failed"
        : "Scanning";
  return (
    <Card
      step="03"
      title={title}
      aside={
        scan.kind === "running" ? (
          <Button
            variant="danger"
            size="sm"
            disabled={scan.cancelling}
            onClick={onCancel}
          >
            <CircleStop size={13} aria-hidden="true" />
            {scan.cancelling ? "Cancelling…" : "Cancel scan"}
          </Button>
        ) : (
          <Button size="sm" onClick={onReset}>
            <RotateCcw size={13} aria-hidden="true" />
            New scan
          </Button>
        )
      }
    >
      <div className="space-y-2.5">
        {scan.kind !== "failed" ? (
          <>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full"
              style={{ background: "var(--raised)" }}
              role="progressbar"
              aria-label="Repositories checked"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={done}
            >
              <div
                className="h-full"
                style={{
                  width: `${total ? (done / total) * 100 : 0}%`,
                  background:
                    scan.kind === "done" && scan.result.cancelled
                      ? "var(--warn)"
                      : "var(--accent)",
                }}
              />
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile
                label="Checked"
                value={`${done} / ${total}`}
                note={pct(done, total)}
              />
              <Tile
                label="Rate"
                value={rate(
                  scan.kind === "running" ? (scan.progress?.rate ?? 0) : 0,
                )}
              />
              <Tile
                label="ETA"
                value={
                  scan.kind === "running" &&
                  scan.progress &&
                  scan.progress.eta > 0
                    ? duration(scan.progress.eta)
                    : "—"
                }
              />
              <Tile
                label="Unprocessed"
                value={
                  scan.kind === "done" ? String(scan.result.unprocessed) : "—"
                }
                alert={scan.kind === "done" && scan.result.unprocessed > 0}
              />
            </dl>
          </>
        ) : (
          <Note tone="error">
            <span className="inline-flex items-start gap-1.5">
              <TriangleAlert
                size={14}
                className="mt-0.5 flex-none"
                aria-hidden="true"
              />
              {scan.error}
            </span>
          </Note>
        )}
        {log.length ? (
          <ul className="scroll-list mono t-micro" aria-live="polite">
            {log.map((event) => (
              <li key={event.id}>
                <span className="faint">
                  {new Date(event.at).toISOString().slice(11, 19)}
                </span>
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
        ) : null}
      </div>
    </Card>
  );
}

/** Results: shared summary + table + downloads. */
export function ResultsStep({
  results,
  errors,
  total,
  cancelled,
  now,
  onDownload,
}: {
  results: readonly RepoRecord[];
  errors: readonly ErrorRecord[];
  total: number;
  cancelled: boolean;
  now: Date;
  onDownload: (format: "md" | "html" | "both") => void;
}) {
  const summary = summarize(results, errors, now);
  const unprocessed = total - results.length - errors.length;
  const fresh = facets(results, now);
  const reachable = summary.totalOk;
  return (
    <div className="space-y-3">
      {cancelled || unprocessed > 0 ? (
        <Note tone="warn">
          <strong>Incomplete run.</strong> {results.length + errors.length} of{" "}
          {total} repositories were checked; {unprocessed} unprocessed. Their
          status is unknown and they are excluded from the summary and reports.
        </Note>
      ) : null}
      <Card
        step="04"
        title="Results"
        aside={
          <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">
            {(
              [
                ["md", "Markdown"],
                ["html", "HTML"],
                ["both", "Both"],
              ] as const
            ).map(([format, label]) => (
              <Button
                key={format}
                size="sm"
                variant={format === "both" ? "primary" : "default"}
                onClick={() => onDownload(format)}
              >
                <Download size={13} aria-hidden="true" />
                {label}
              </Button>
            ))}
          </div>
        }
      >
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Tile label="Discovered" value={formatInteger(total)} />
          <Tile label="Reachable" value={formatInteger(reachable)} />
          <Tile label="Unreachable" value={formatInteger(summary.totalErr)} />
          <Tile
            label="Unprocessed"
            value={formatInteger(unprocessed)}
            alert={unprocessed > 0}
          />
          <Tile label="Stars" value={formatInteger(summary.stars)} />
          <Tile
            label="Health"
            value={summary.healthLabel}
            note={
              summary.live
                ? `${pct(summary.fresh, summary.live)} < 1 yr`
                : "no live repos"
            }
          />
        </dl>
        <div className="mt-3">
          <div
            className="flex h-2 w-full overflow-hidden rounded-full"
            style={{ background: "var(--raised)" }}
          >
            {fresh.map(
              ({ key, label, count }) =>
                count > 0 && (
                  <span
                    key={key}
                    style={{
                      width: `${(count / Math.max(1, reachable)) * 100}%`,
                      background: toneOf(label),
                    }}
                  />
                ),
            )}
          </div>
          <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 t-micro">
            {fresh.map(({ key, label, range, count }) => (
              <li key={key} className="flex items-center gap-1.5">
                <span
                  className="badge-swatch"
                  style={{
                    background: count ? toneOf(label) : "var(--line-strong)",
                  }}
                  aria-hidden="true"
                />
                <span className="dim">{label}</span>
                <span className="mono">{count}</span>
                <span className="faint">{range}</span>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      <div className="panel">
        <header className="panel-head">
          <h2 className="panel-title">Repositories</h2>
          <span className="hint ml-auto hidden sm:inline">
            click a row for details
          </span>
        </header>
        <div className="p-3">
          <RepoTable results={results} now={now} />
        </div>
      </div>

      {errors.length ? (
        <Card title={`Unreachable (${errors.length})`}>
          <ul className="scroll-list">
            {errors.map((error) => (
              <li key={error.name}>
                <a
                  className="mono t-meta"
                  href={error.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {error.name}
                </a>
                <span style={{ color: "var(--danger)" }} className="t-meta">
                  {error.error}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
