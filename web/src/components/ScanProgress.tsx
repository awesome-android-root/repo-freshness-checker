import { CircleStop, RotateCcw, TriangleAlert } from "lucide-react";
import type { ProgressInfo } from "../../../src/core/types.ts";
import type { ScanLogEntry, ScanPhase } from "../hooks/useScan.ts";
import { durationLabel, percentLabel, rateLabel } from "../lib/presentation.ts";
import { Panel } from "./primitives.tsx";

interface Props {
  phase: ScanPhase;
  progress: ProgressInfo | null;
  log: readonly ScanLogEntry[];
  cancelling: boolean;
  onCancel: () => void;
  onReset: () => void;
}

function clock(at: number): string {
  return new Date(at).toISOString().slice(11, 19);
}

/** Live scan state straight from `processRepos()` progress callbacks. */
export function ScanProgress({
  phase,
  progress,
  log,
  cancelling,
  onCancel,
  onReset,
}: Props) {
  const done = phase.kind === "done";
  const failed = phase.kind === "error";
  const total = phase.kind === "idle" ? 0 : phase.total;
  const cur = done
    ? phase.result.results.length + phase.result.errors.length
    : (progress?.cur ?? 0);
  const ratio = total > 0 ? cur / total : 0;
  const elapsed = done
    ? (phase.finishedAt - phase.startedAt) / 1000
    : phase.kind === "idle"
      ? 0
      : (Date.now() - phase.startedAt) / 1000;
  const result = done ? phase.result : null;

  return (
    <Panel
      step="03"
      title={done ? "Scan complete" : failed ? "Scan failed" : "Scanning"}
      actions={
        done || failed ? (
          <button type="button" className="btn btn-sm" onClick={onReset}>
            <RotateCcw size={13} aria-hidden="true" />
            New scan
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={onCancel}
            disabled={cancelling}
          >
            <CircleStop size={13} aria-hidden="true" />
            {cancelling ? "Cancelling…" : "Cancel scan"}
          </button>
        )
      }
    >
      <div className="space-y-3">
        <div
          className="h-1.5 w-full overflow-hidden rounded-full"
          style={{ background: "var(--raised)" }}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={cur}
          aria-label="Repositories checked"
        >
          <div
            className="h-full transition-[width] duration-150"
            style={{
              width: `${Math.min(100, ratio * 100)}%`,
              background: failed ? "var(--danger)" : "var(--accent)",
            }}
          />
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          <Metric
            label="Checked"
            value={`${cur} / ${total}`}
            detail={percentLabel(cur, total)}
          />
          <Metric
            label="Rate"
            value={rateLabel(progress?.rate ?? 0)}
            detail={done ? `${durationLabel(elapsed)} total` : "live"}
          />
          <Metric
            label="Elapsed"
            value={durationLabel(elapsed)}
            detail={done ? "finished" : "running"}
          />
          <Metric
            label="ETA"
            value={
              !done && progress && progress.eta > 0
                ? durationLabel(progress.eta)
                : "—"
            }
            detail={cancelling ? "cancelling" : "estimate"}
          />
        </dl>

        {done && result ? (
          <p className="text-[13px]" style={{ color: "var(--ink-dim)" }}>
            {result.results.length} reachable · {result.errors.length}{" "}
            unreachable · {result.unprocessed} unprocessed
            {result.cancelled ? " · cancelled" : ""}
          </p>
        ) : null}

        {failed ? (
          <p
            className="flex items-start gap-1.5 text-[13px]"
            style={{ color: "var(--danger)" }}
            role="alert"
          >
            <TriangleAlert
              size={14}
              className="mt-0.5 flex-none"
              aria-hidden="true"
            />
            {phase.message}
          </p>
        ) : null}

        <div>
          <h3
            className="mb-1 text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--ink-faint)" }}
          >
            Retries, rate limits and errors
          </h3>
          {log.length === 0 ? (
            <p className="hint">
              Nothing to report. Messages appear here when a request is retried
              or the shared rate limit pauses the workers.
            </p>
          ) : (
            <ul
              className="mono max-h-40 overflow-y-auto rounded border text-[11.5px]"
              style={{ borderColor: "var(--line)" }}
              aria-live="polite"
            >
              {log.map((entry) => (
                <li
                  key={entry.id}
                  className="flex gap-2 border-b px-2.5 py-1 last:border-b-0"
                  style={{ borderColor: "var(--line)" }}
                >
                  <span style={{ color: "var(--ink-faint)" }}>
                    {clock(entry.at)}
                  </span>
                  <span
                    style={{
                      color:
                        entry.kind === "rate-limit"
                          ? "var(--warn)"
                          : entry.kind === "error"
                            ? "var(--danger)"
                            : "var(--ink-dim)",
                    }}
                  >
                    {entry.message}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div>
      <dt
        className="text-[11px] uppercase tracking-wider"
        style={{ color: "var(--ink-faint)" }}
      >
        {label}
      </dt>
      <dd className="mono text-[14px] leading-tight">
        {value}
        <span
          className="ml-1.5 text-[11px]"
          style={{ color: "var(--ink-faint)" }}
        >
          {detail}
        </span>
      </dd>
    </div>
  );
}
