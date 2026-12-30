import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "preact/hooks";
import { DEFAULT_BATCH, VERSION } from "../../src/constants.ts";
import { Moon, Sun } from "lucide-preact";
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
  ScanPanel,
  ScanStep,
} from "./Steps.tsx";
import { AccountMenu } from "./AccountMenu.tsx";
import { Button, Note } from "./ui.tsx";
import { saveLastScan } from "./lastScan.ts";
import { useLastScan } from "./useLastScan.ts";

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
  // The last finished run, restored after a refresh so results are not lost.
  const [restored, setRestored] = useState(useLastScan);
  const [notice, setNotice] = useState<string | null>(null);

  const model = useMemo(() => preview(imported), [imported]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage can be blocked; the attribute still applies */
    }
  }, [theme]);

  // A token restored from sessionStorage is verified once, so the header shows
  // the real login without the user opening the menu.
  const verifiedOnLoad = useRef(false);
  useEffect(() => {
    if (verifiedOnLoad.current) return;
    verifiedOnLoad.current = true;
    if (token && !scan.checkingToken) void scan.checkToken(token);
  }, [token, scan.checkingToken, scan.checkToken]);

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
  const failed = scan.scan.kind === "failed" ? scan.scan : null;
  // A restored run stands in for a live one until a new scan replaces it.
  const doneTotal = done?.total ?? restored?.total ?? 0;
  const doneResult = done?.result ?? restored?.result ?? null;
  const hasResults = doneResult !== null;
  // Keep the report clock stable across UI updates; a new run gets a new date.
  const resultsNow = useMemo(() => new Date(), [doneResult]);

  // While a scan runs, or once results exist, the import/files row collapses to
  // a summary so the results stay on screen. "Edit files" expands it again; it
  // does not spring open and shut on every state change, which is what made the
  // panels appear to vanish. A restored run starts collapsed, so the first
  // paint already shows the results.
  const [showSetup, setShowSetup] = useState(() => restored === null);
  useEffect(() => {
    if (running || hasResults) setShowSetup(false);
  }, [running, hasResults]);

  // A failed scan needs the files and settings back on screen: the failure
  // card explains what went wrong, and the panel is where it is fixed.
  useEffect(() => {
    if (failed) setShowSetup(true);
  }, [failed]);

  // The current view of the results table, reported by the table itself.
  // Downloads use it, so a filtered or searched table exports what is shown.
  const [view, setView] = useState<readonly RepoRecord[] | null>(null);
  // The finished-scan card can be dismissed: the results below already carry
  // the counts, and "Scan again" lives in the summary row.
  const [scanCardDismissed, setScanCardDismissed] = useState(false);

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
      // A run in flight is the current step, not a finished one.
      label: "Scan",
      state: running
        ? "current"
        : hasResults
          ? "complete"
          : hasRepos
            ? "current"
            : "pending",
    },
    {
      id: "results",
      label: "Results",
      state: stage(false, hasResults && !running),
    },
  ];
  const next = running
    ? "Scanning. You can cancel without losing results."
    : hasResults
      ? "Review results, download a report or scan again."
      : !hasDocs
        ? "Add Markdown files."
        : !hasRepos
          ? "No repository links found."
          : "Review repositories, then scan.";

  const tokenOk = scan.token?.ok === true;

  /** Open the header account menu (and focus the token field) from anywhere. */
  const openAccount = useCallback((): void => {
    const menu = document.getElementById("account");
    if (!(menu instanceof HTMLDetailsElement)) return;
    menu.open = true;
    // The header is sticky, but old browsers may lack scrollIntoView on the
    // element; the menu still opens either way.
    menu.scrollIntoView?.({ block: "nearest" });
    menu.querySelector<HTMLInputElement>("#acct-token")?.focus();
  }, []);

  const startScan = (): void => {
    if (!model.repos.length) return;
    setNotice(null);
    setShowSetup(false);
    setView(null);
    setScanCardDismissed(false);
    void scan.start(model.repos, token, batchSize, (result) => {
      saveLastScan(result.total, result.result);
      setRestored(result);
    });
  };

  return (
    <div className="min-h-dvh">
      <header className="bar">
        <div className="mx-auto flex max-w-[1200px] items-center gap-x-3 px-4 py-3 sm:px-6">
          <h1 className="min-w-0 truncate text-[16px] font-semibold tracking-tight sm:text-[18px]">
            Repo Freshness Checker
          </h1>
          <span className="mono faint hidden shrink-0 text-[11px] sm:inline">
            v{VERSION}
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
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
              <span className="hidden md:inline">
                {theme === "dark" ? "Light" : "Dark"}
              </span>
            </Button>
            <div>
              <AccountMenu
                token={token}
                info={scan.token}
                checking={scan.checkingToken}
                onSave={(value) => {
                  setToken(value);
                  setNotice(null);
                  if (value) void scan.checkToken(value);
                  else scan.clearToken();
                }}
                onSignOut={() => {
                  setToken("");
                  scan.clearToken();
                  setNotice("Signed out. Token removed from this tab.");
                }}
              />
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1200px] space-y-4 px-4 py-5 sm:px-6 sm:py-7">
        {online ? null : (
          <Note tone="warn">
            Offline. Scanning needs a connection to GitHub.
          </Note>
        )}
        {notice ? (
          <div className="flex items-start gap-2">
            <Note tone="info">
              <span>{notice}</span>
            </Note>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setNotice(null)}
              aria-label="Dismiss message"
            >
              Dismiss
            </Button>
          </div>
        ) : null}
        <Stepper stages={stages} next={next} />

        {showSetup ? (
          <>
            <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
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
            <ScanPanel
              files={model.docs.length}
              count={model.repos.length}
              batchSize={batchSize}
              onBatchSize={setBatchSize}
              token={token}
              tokenOk={tokenOk}
              checkingToken={scan.checkingToken}
              requestToken={openAccount}
              onStart={startScan}
            />
          </>
        ) : (
          <div className="panel">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <p className="t-meta">
                <span className="mono">{model.docs.length}</span> file
                {model.docs.length === 1 ? "" : "s"} ·{" "}
                <span className="mono">{model.repos.length}</span> repos
                {hasResults ? (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="faint">
                      <span className="mono">{doneTotal}</span> scanned
                    </span>
                  </>
                ) : null}
              </p>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                {hasResults || running ? (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={running || !hasRepos}
                    onClick={startScan}
                  >
                    Scan again
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  onClick={() => setShowSetup(true)}
                  aria-expanded={false}
                >
                  Edit files
                </Button>
              </div>
            </div>
          </div>
        )}

        {scanCardDismissed && scan.scan.kind === "done" ? null : (
          <ScanStep
            scan={scan.scan}
            log={scan.log}
            onCancel={scan.cancel}
            onRescan={startScan}
            onDismiss={() => setScanCardDismissed(true)}
          />
        )}

        {doneResult ? (
          <ResultsStep
            results={doneResult.results}
            errors={doneResult.errors}
            total={doneTotal}
            cancelled={doneResult.cancelled}
            now={resultsNow}
            view={view}
            onView={setView}
            restored={done === null && !running}
            onDownload={(format) => {
              // A filtered view exports only the repositories it shows.
              const filtered =
                view !== null && view.length < doneResult.results.length;
              saveReports(format, {
                results: filtered ? view : doneResult.results,
                errors: filtered ? [] : doneResult.errors,
                total: filtered ? view.length : doneTotal,
                cancelled: doneResult.cancelled,
                now: new Date(),
              });
            }}
          />
        ) : null}
      </main>
    </div>
  );
}
