import { useCallback, useEffect, useMemo, useState } from "react";
import { DEFAULT_WORKERS, MIN_WORKERS } from "../../src/constants.ts";
import { MAX_RETRIES } from "../../src/constants.ts";
import {
  buildPreview,
  mergeImports,
  type ImportOutcome,
  type PreviewModel,
} from "./lib/import.ts";
import { useScan } from "./hooks/useScan.ts";
import { Header, type Theme } from "./components/Header.tsx";
import { ImportPanel } from "./components/ImportPanel.tsx";
import { PreviewPanel } from "./components/PreviewPanel.tsx";
import { ScanSetup } from "./components/ScanSetup.tsx";
import { ScanProgress } from "./components/ScanProgress.tsx";
import { ResultsPanel } from "./components/ResultsPanel.tsx";

const THEME_KEY = "rfc-theme";

function initialTheme(): Theme {
  const value = document.documentElement.dataset.theme;
  return value === "dark" ? "dark" : "light";
}

export function App() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [batches, setBatches] = useState<ImportOutcome[]>([]);
  const [reading, setReading] = useState(false);
  const [token, setToken] = useState("");
  const [workers, setWorkers] = useState(DEFAULT_WORKERS);
  const scan = useScan();

  const preview: PreviewModel = useMemo(() => {
    const merged = mergeImports(batches);
    return buildPreview(merged.documents, merged.problems);
  }, [batches]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* storage can be blocked; the attribute still applies */
    }
  }, [theme]);

  const onImport = useCallback((outcome: ImportOutcome) => {
    setBatches((previous) => [...previous, outcome]);
  }, []);

  const setImportBusy = useCallback((busy: boolean) => setReading(busy), []);

  const clearFiles = useCallback(() => setBatches([]), []);

  const startScan = useCallback(() => {
    if (preview.repos.length === 0) return;
    void scan.start(preview.repos, {
      token,
      workers,
      now: new Date(),
    });
  }, [preview.repos, scan, token, workers]);

  const running = scan.isRunning;
  const finished = scan.phase.kind === "done" ? scan.phase.result : null;
  const startedAt =
    scan.phase.kind === "done" ? scan.phase.finishedAt : Date.now();
  const resultNow = finished ? new Date(startedAt) : new Date();

  return (
    <div className="min-h-dvh">
      <Header theme={theme} onThemeChange={setTheme} />
      <main className="mx-auto max-w-[1180px] px-4 py-5 sm:px-6">
        <section className="mb-4">
          <p
            className="max-w-[68ch] text-[13px]"
            style={{ color: "var(--ink-dim)" }}
          >
            Point this at the Markdown files that list your GitHub repositories.
            It reads real <span className="mono">github.com/owner/repo</span>{" "}
            URLs, checks each repository once against the live GitHub API, and
            classifies how recently it was pushed. Everything runs in this tab —
            no backend, no uploads, nothing cached between scans.
          </p>
        </section>

        <div className="space-y-3">
          <div className="grid gap-3 lg:grid-cols-2">
            <ImportPanel
              onImport={onImport}
              onBusyChange={setImportBusy}
              disabled={running}
            />
            <PreviewPanel
              preview={preview}
              reading={reading}
              disabled={running}
              onClear={clearFiles}
            />
          </div>

          {scan.phase.kind === "idle" || scan.phase.kind === "error" ? (
            <ScanSetup
              repoCount={preview.repos.length}
              token={token}
              onTokenChange={(value) => {
                setToken(value);
                if (!value.trim()) scan.clearTokenReport();
              }}
              tokenReport={scan.tokenReport}
              validating={scan.validating}
              onValidateToken={() => void scan.validateToken(token)}
              onClearToken={() => {
                setToken("");
                scan.clearTokenReport();
              }}
              workers={workers}
              onWorkersChange={(value) =>
                setWorkers(Math.max(MIN_WORKERS, value))
              }
              onStart={startScan}
              canStart={preview.repos.length > 0 && !running}
            />
          ) : null}

          {scan.phase.kind !== "idle" ? (
            <ScanProgress
              phase={scan.phase}
              progress={scan.progress}
              log={scan.log}
              cancelling={scan.phase.kind === "cancelling"}
              onCancel={scan.cancel}
              onReset={() => {
                scan.reset();
              }}
            />
          ) : null}

          {finished ? (
            <ResultsPanel
              results={finished.results}
              errors={finished.errors}
              total={scan.phase.kind === "done" ? scan.phase.total : 0}
              unprocessed={finished.unprocessed}
              cancelled={finished.cancelled}
              now={resultNow}
            />
          ) : null}
        </div>

        <footer
          className="mt-8 border-t pt-3 text-[11.5px]"
          style={{ borderColor: "var(--line)", color: "var(--ink-faint)" }}
        >
          <p className="flex flex-wrap gap-x-3 gap-y-1">
            <span>
              Freshness buckets by age of last push: Active &lt; 1 yr · Aging
              1–3 yrs · Old 3–5 yrs · Stale &gt; 5 yrs · Archived · Unknown.
            </span>
            <span>
              Health = share of live repositories pushed within the past year.
            </span>
            <span>
              {MAX_RETRIES} retries per repository with a shared rate-limit
              coordinator.
            </span>
          </p>
        </footer>
      </main>
    </div>
  );
}
