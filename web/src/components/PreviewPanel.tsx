import { FileWarning, Trash2 } from "lucide-react";
import type { PreviewModel } from "../lib/import.ts";
import { Notice, Panel } from "./primitives.tsx";

interface Props {
  preview: PreviewModel;
  reading: boolean;
  disabled: boolean;
  onClear: () => void;
}

/** Preview step: what will be checked, before any API request is made. */
export function PreviewPanel({ preview, reading, disabled, onClear }: Props) {
  const { documents, repos, problems } = preview;
  return (
    <Panel
      step="02"
      title="Preview"
      actions={
        documents.length ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClear}
            disabled={disabled}
          >
            <Trash2 size={13} aria-hidden="true" />
            Clear
          </button>
        ) : null
      }
    >
      {reading ? (
        <p className="hint">Reading files…</p>
      ) : documents.length === 0 ? (
        <div className="space-y-2">
          <p className="text-[13px]" style={{ color: "var(--ink-dim)" }}>
            No Markdown loaded yet.
          </p>
          <p className="hint">
            A repository is only recognised where a full
            <span className="mono"> https://github.com/owner/repo </span>
            URL appears — in a link target or written out. Bare
            <span className="mono"> owner/repo </span> text is never resolved,
            and GitHub website routes such as
            <span className="mono"> /settings </span> are ignored.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Markdown files" value={documents.length} />
            <Stat label="Unique repositories" value={repos.length} />
            <Stat
              label="Files with matches"
              value={
                documents.filter((document) =>
                  repos.some((repo) => repo.sources.includes(document.source)),
                ).length
              }
            />
            <Stat label="Import warnings" value={problems.length} />
          </dl>

          {problems.length ? (
            <div className="space-y-1.5">
              {problems.map((problem) => (
                <Notice key={problem} tone="warn">
                  <span className="inline-flex items-start gap-1.5">
                    <FileWarning
                      size={13}
                      aria-hidden="true"
                      className="mt-0.5 flex-none"
                    />
                    {problem}
                  </span>
                </Notice>
              ))}
            </div>
          ) : null}

          {repos.length === 0 ? (
            <Notice tone="warn">
              No GitHub repository URLs were found in {documents.length} file
              {documents.length === 1 ? "" : "s"}. Check that each entry is a
              real URL such as{" "}
              <span className="mono">https://github.com/owner/repo</span>.
            </Notice>
          ) : (
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <h3
                  className="text-[12px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--ink-faint)" }}
                >
                  Discovered repositories
                </h3>
                <span className="hint">
                  first seen order · duplicates merged
                </span>
              </div>
              <ul
                className="max-h-64 overflow-y-auto rounded border"
                style={{ borderColor: "var(--line)" }}
              >
                {repos.map((repo) => (
                  <li
                    key={`${repo.owner}/${repo.repo}`.toLowerCase()}
                    className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b px-3 py-1.5 last:border-b-0"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <a
                      className="mono text-[12.5px]"
                      href={`https://github.com/${repo.owner}/${repo.repo}`}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      {repo.owner}/{repo.repo}
                    </a>
                    <span className="hint min-w-0 break-words">
                      {repo.sources.join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {documents.length ? (
            <details className="text-[12px]">
              <summary
                className="cursor-pointer select-none"
                style={{ color: "var(--ink-dim)" }}
              >
                Loaded files ({documents.length})
              </summary>
              <ul
                className="mt-1.5 space-y-0.5 pl-4"
                style={{ color: "var(--ink-faint)" }}
              >
                {documents.map((document) => (
                  <li key={document.source} className="mono break-all">
                    {document.source}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      )}
    </Panel>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt
        className="text-[11px] uppercase tracking-wider"
        style={{ color: "var(--ink-faint)" }}
      >
        {label}
      </dt>
      <dd className="mono text-[17px] leading-tight">{value}</dd>
    </div>
  );
}
