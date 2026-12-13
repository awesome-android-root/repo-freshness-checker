import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { DEFAULT_BATCH, VERSION } from "../../src/constants.ts";
import { GitFork, Moon, Sun } from "lucide-preact";
import {
  preview,
  readMarkdown,
  saveReports,
  uniqueLabel,
  type Imported,
} from "./model.ts";
import { useScan } from "./useScan.ts";
import { Stepper, type Stage, type StageState } from "./Stepper.tsx";
import type { RepoRecord } from "../../src/core/types.ts";
import {
  ImportStep,
  PreviewStep,
  ResultsStep,
  ScanStep,
  SetupStep,
} from "./Steps.tsx";
import { Button, Note } from "./ui.tsx";

type Theme = "light" | "dark";

const THEME_KEY = "rfc-theme";
const TOKEN_KEY = "rfc-token";

/**
 * The token is kept for this tab's session only (sessionStorage): it survives
 * a refresh and is cleared when the tab closes. Storage can be blocked, so
 * every read and write is guarded.
 */
function readToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeToken(value: string): void {
  try {
    if (value) sessionStorage.setItem(TOKEN_KEY, value);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage can be blocked; the field keeps its value in memory */
  }
}

export function App() {
  // The app opens offline from its cache, but a scan needs GitHub.
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = (): void => setOnline(true);
    const down = (): void => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  );
  const [imported, setImported] = useState<Imported>({
    docs: [],
    problems: [],
  });
  const [token, setTokenState] = useState(readToken);
  const setToken = useCallback((value: string): void => {
    setTokenState(value);
    writeToken(value);
  }, []);
  const [batchSize, setBatchSize] = useState(DEFAULT_BATCH);
  const scan = useScan();

  const model = useMemo(() => preview(imported), [imported]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage can be blocked; the attribute still applies */
    }
  }, [theme]);

  // Re-importing a file that is already loaded would double-count its links.
  const ingest = useCallback(async (files: readonly File[]): Promise<void> => {
    const next = await readMarkdown(files);
    setImported((previous) => {
      const known = new Set(previous.docs.map((doc) => doc.signature));
      const fresh = next.docs.filter((doc) => !known.has(doc.signature));
      const duplicates = next.docs.length - fresh.length;
      // Labels stay unique: a second README.md is shown as `README (2).md`.
      const taken = new Set(previous.docs.map((doc) => doc.source));
      const labelled = fresh.map((doc) => {
        const source = uniqueLabel(doc.source, taken);
        taken.add(source);
        return { ...doc, source };
      });
      return {
        docs: [...previous.docs, ...labelled],
        problems: [
          ...previous.problems,
          ...next.problems,
          ...(duplicates
            ? [`Skipped ${duplicates} file(s) already imported.`]
            : []),
        ],
      };
    });
  }, []);

  const removeDocs = useCallback((ids: readonly string[]): void => {
    const gone = new Set(ids);
    setImported((previous) => ({
      docs: previous.docs.filter((doc) => !gone.has(doc.id)),
      problems: previous.problems,
    }));
  }, []);

  const running = scan.scan.kind === "running";
  const done = scan.scan.kind === "done" ? scan.scan : null;
  const setup = scan.scan.kind === "idle" || scan.scan.kind === "failed";
  // After a scan starts, Import and Files collapse into one summary row so the
  // results are the main view. "Edit" expands the row back.
  const scanActive = running || done !== null;
  const [showImport, setShowImport] = useState(true);
  useEffect(() => {
    setShowImport(!scanActive);
  }, [scanActive]);

  // The current view of the results table, reported by the table itself.
  // Downloads use it, so a filtered or searched table exports what is shown.
  const [view, setView] = useState<readonly RepoRecord[] | null>(null);

  const hasDocs = model.docs.length > 0;
  const hasRepos = model.repos.length > 0;
  const stage = (complete: boolean, current: boolean): StageState =>
    complete ? "complete" : current ? "current" : "pending";
  const stages: Stage[] = [
    { id: "import", label: "Import", state: stage(hasDocs, !hasDocs) },
    {
      id: "review",
      label: "Review",
      state: stage(hasRepos, hasDocs && !hasRepos),
    },
    {
      id: "scan",
      label: "Scan",
      state: stage(done !== null, hasRepos && done === null),
    },
    {
      id: "results",
      label: "Results",
      state: stage(false, done !== null),
    },
  ];
  const next = running
    ? "Scanning. Cancel anytime; completed results are kept."
    : done
      ? "Explore the results or download a report."
      : !hasDocs
        ? "Add Markdown files."
        : !hasRepos
          ? "No repository links found in the files."
          : "Review the repositories, then start the scan.";

  return (
    <div className="min-h-dvh">
      <header className="bar">
        <div className="mx-auto flex max-w-[1180px] items-center gap-x-2 px-4 py-2.5 sm:px-6">
          <h1 className="min-w-0 truncate text-[15px] font-semibold tracking-tight">
            Repo Freshness Checker
          </h1>
          <span className="mono faint shrink-0 text-[11px]">v{VERSION}</span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <a
              className="btn btn-ghost btn-sm"
              href="https://github.com/awesome-android-root/repo-freshness-checker"
              target="_blank"
              rel="noreferrer"
              aria-label="Source on GitHub"
            >
              <GitFork size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Source</span>
            </a>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            >
              {theme === "dark" ? (
                <Sun size={15} aria-hidden="true" />
              ) : (
                <Moon size={15} aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {theme === "dark" ? "Light" : "Dark"}
              </span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1180px] space-y-3 px-4 py-4 sm:px-6">
        {online ? null : (
          <Note tone="warn">
            Offline. Scanning needs a connection to GitHub.
          </Note>
        )}
        <Stepper stages={stages} next={next} />
        {scanActive && !showImport ? (
          <div className="panel" aria-label="Imported files">
            <div className="flex flex-wrap items-center gap-2 px-3.5 py-2">
              <p className="t-meta mr-auto">
                <span className="mono">{model.docs.length}</span> files ·{" "}
                <span className="mono">{model.repos.length}</span> repos
              </p>
              <Button variant="ghost" size="sm" onClick={() => setShowImport(true)}>
                Edit
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            <ImportStep
              disabled={running}
              onFiles={(files) => void ingest(files)}
            />
            <PreviewStep
              preview={model}
              disabled={running}
              onRemove={removeDocs}
              onClear={() => setImported({ docs: [], problems: [] })}
            />
          </div>
        )}

        {setup ? (
          <SetupStep
            count={model.repos.length}
            token={token}
            onToken={(value) => {
              setToken(value);
              scan.clearToken();
            }}
            tokenStatus={scan.token}
            checking={scan.checkingToken}
            onCheck={() => void scan.checkToken(token)}
            onClearToken={() => {
              setToken("");
              scan.clearToken();
            }}
            batchSize={batchSize}
            onBatchSize={setBatchSize}
            onStart={() => void scan.start(model.repos, token, batchSize)}
          />
        ) : null}

        <ScanStep
          scan={scan.scan}
          log={scan.log}
          onCancel={scan.cancel}
          onReset={scan.reset}
        />

        {done ? (
          <ResultsStep
            results={done.result.results}
            errors={done.result.errors}
            total={done.total}
            cancelled={done.result.cancelled}
            now={new Date()}
            view={view}
            onView={setView}
            onDownload={(format) => {
              // A filtered view exports only the repositories it shows.
              const filtered =
                view !== null && view.length < done.result.results.length;
              saveReports(format, {
                results: filtered ? view : done.result.results,
                errors: filtered ? [] : done.result.errors,
                total: filtered ? view.length : done.total,
                cancelled: done.result.cancelled,
                now: new Date(),
              });
            }}
          />
        ) : null}
      </main>
    </div>
  );
}
