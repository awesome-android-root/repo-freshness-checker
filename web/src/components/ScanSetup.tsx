import {
  Eye,
  EyeOff,
  KeyRound,
  Play,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import {
  DEFAULT_WORKERS,
  MAX_WORKERS,
  MIN_WORKERS,
} from "../../../src/constants.ts";
import type { TokenInfo } from "../../../src/core/types.ts";
import { formatInteger } from "../../../src/core/format.ts";
import { resetLabel } from "../lib/presentation.ts";
import { Panel } from "./primitives.tsx";

interface Props {
  repoCount: number;
  token: string;
  onTokenChange: (value: string) => void;
  tokenReport: TokenInfo | null;
  validating: boolean;
  onValidateToken: () => void;
  onClearToken: () => void;
  workers: number;
  onWorkersChange: (value: number) => void;
  onStart: () => void;
  canStart: boolean;
}

/** Scan configuration: optional token, worker concurrency, start action. */
export function ScanSetup({
  repoCount,
  token,
  onTokenChange,
  tokenReport,
  validating,
  onValidateToken,
  onClearToken,
  workers,
  onWorkersChange,
  onStart,
  canStart,
}: Props) {
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <Panel step="03" title="Scan">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          onStart();
        }}
      >
        <div>
          <div className="flex items-baseline justify-between">
            <label className="label" htmlFor="token">
              GitHub token{" "}
              <span style={{ color: "var(--ink-faint)" }}>optional</span>
            </label>
            <button
              type="button"
              className="hint underline decoration-dotted"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
            >
              {open ? "Hide details" : "Rate limits"}
            </button>
          </div>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <KeyRound
                size={13}
                aria-hidden="true"
                className="pointer-events-none absolute top-2.5 left-2.5 opacity-50"
              />
              <input
                id="token"
                className="field pl-8 pr-9 font-mono"
                type={visible ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                placeholder="ghp_… (public repositories need no scopes)"
                value={token}
                onChange={(event) => onTokenChange(event.target.value)}
              />
              <button
                type="button"
                className="absolute top-1.5 right-1.5 rounded p-1 opacity-60 hover:opacity-100"
                onClick={() => setVisible((value) => !value)}
                aria-label={visible ? "Hide token" : "Show token"}
              >
                {visible ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            <button
              type="button"
              className="btn"
              onClick={onValidateToken}
              disabled={!token.trim() || validating}
            >
              <ShieldCheck size={14} aria-hidden="true" />
              {validating ? "Checking…" : "Validate"}
            </button>
            <button
              type="button"
              className="btn"
              onClick={onClearToken}
              disabled={!token && tokenReport === null}
              title="Remove the token from memory"
            >
              <Trash2 size={14} aria-hidden="true" />
              Clear
            </button>
          </div>
          <p className="hint mt-1.5">
            Kept in memory for this tab only — never stored, logged or included
            in reports. Requests go straight from this browser to
            api.github.com.
          </p>
          {open ? (
            <div className="hint mt-2 space-y-1">
              <p>
                GitHub allows unauthenticated requests per IP: roughly 60/hour.
                A token raises that to 5,000/hour for a personal account. The
                exact limit and reset time are shown after validation, or from
                the response headers GitHub returns during a scan.
              </p>
              <p>
                Headers, status codes and CORS support:{" "}
                <a
                  href="https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  rate limits
                </a>{" "}
                ·{" "}
                <a
                  href="https://docs.github.com/en/rest/authentication/authenticating-to-the-rest-api"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  authentication
                </a>
              </p>
            </div>
          ) : null}
          {tokenReport ? <TokenStatus info={tokenReport} /> : null}
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="w-44">
            <label className="label" htmlFor="workers">
              Concurrent workers
            </label>
            <div className="flex items-center gap-2">
              <input
                id="workers"
                className="field mono"
                type="number"
                min={MIN_WORKERS}
                max={MAX_WORKERS}
                step={1}
                value={workers}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  if (Number.isFinite(next))
                    onWorkersChange(
                      Math.min(
                        MAX_WORKERS,
                        Math.max(MIN_WORKERS, Math.trunc(next)),
                      ),
                    );
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onWorkersChange(DEFAULT_WORKERS)}
                disabled={workers === DEFAULT_WORKERS}
                title={`Reset to the default of ${DEFAULT_WORKERS}`}
              >
                Default
              </button>
            </div>
          </div>
          <p className="hint max-w-md flex-1">
            {MIN_WORKERS}–{MAX_WORKERS} workers, default {DEFAULT_WORKERS}. A
            shared rate-limit coordinator pauses every worker together, and each
            repository gets up to 3 retries.
          </p>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!canStart}
          >
            <Play size={14} aria-hidden="true" />
            Scan {repoCount} repositor{repoCount === 1 ? "y" : "ies"}
          </button>
        </div>
      </form>
    </Panel>
  );
}

function TokenStatus({ info }: { info: TokenInfo }) {
  const ok = info.ok;
  const level = ok ? "ok" : info.level;
  const color =
    level === "ok"
      ? "var(--ok)"
      : level === "warn"
        ? "var(--warn)"
        : "var(--danger)";
  return (
    <div
      className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded border px-2.5 py-1.5 text-[12px]"
      style={{
        borderColor: `color-mix(in srgb, ${color} 35%, var(--line))`,
        background: `color-mix(in srgb, ${color} 6%, var(--surface))`,
      }}
      role="status"
    >
      {ok ? (
        <ShieldCheck size={13} style={{ color }} aria-hidden="true" />
      ) : (
        <XCircle size={13} style={{ color }} aria-hidden="true" />
      )}
      <span style={{ color }}>{info.message}</span>
      {info.limit !== null ? (
        <span className="mono" style={{ color: "var(--ink-faint)" }}>
          {formatInteger(info.limit)}/hour
        </span>
      ) : null}
      {info.remaining !== null ? (
        <span className="mono" style={{ color: "var(--ink-faint)" }}>
          {formatInteger(info.remaining)} remaining
        </span>
      ) : null}
      {info.resetTs !== null && info.remaining !== null ? (
        <span className="mono" style={{ color: "var(--ink-faint)" }}>
          {resetLabel(info.resetTs, Date.now())}
        </span>
      ) : null}
    </div>
  );
}
