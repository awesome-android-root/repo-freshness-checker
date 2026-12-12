import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { DEFAULT_BATCH, VERSION } from "../../src/constants.ts";
import { GitFork, Moon, Sun } from "lucide-preact";
import {
  preview,
  readMarkdown,
  saveReports,
  type Imported,
  type Pick,
} from "./model.ts";
import { useScan } from "./useScan.ts";
import {
  ImportStep,
  PreviewStep,
  ResultsStep,
  ScanStep,
  SetupStep,
} from "./Steps.tsx";
import { Button } from "./ui.tsx";

type Theme = "light" | "dark";

const THEME_KEY = "rfc-theme";

export function App() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === "dark" ? "dark" : "light",
  );
  const [imported, setImported] = useState<Imported>({
    docs: [],
    problems: [],
  });
  const [token, setToken] = useState("");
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

  const ingest = useCallback(async (pick: Pick): Promise<void> => {
    const next = await readMarkdown(pick);
    setImported((previous) => ({
      docs: [...previous.docs, ...next.docs],
      problems: [...previous.problems, ...next.problems],
    }));
  }, []);

  const running = scan.scan.kind === "running";
  const done = scan.scan.kind === "done" ? scan.scan : null;
  const setup = scan.scan.kind === "idle" || scan.scan.kind === "failed";

  return (
    <div className="min-h-dvh">
      <header className="bar">
        <div className="mx-auto flex max-w-[1180px] items-center gap-x-2 px-4 py-2.5 sm:px-6">
          <h1 className="min-w-0 truncate text-[15px] font-semibold tracking-tight">
            Repo Freshness Checker
          </h1>
          <span className="mono faint shrink-0 text-[11px]">v{VERSION}</span>
          <span className="hint ml-1 hidden truncate md:inline">
            last-push freshness for the repositories linked in your Markdown
          </span>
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
        <div className="grid gap-3 lg:grid-cols-2">
          <ImportStep
            disabled={running}
            onFiles={(files) => void ingest({ kind: "files", files })}
            onFolder={(pick) => void ingest(pick)}
          />
          <PreviewStep
            preview={model}
            disabled={running}
            onClear={() => setImported({ docs: [], problems: [] })}
          />
        </div>

        {setup ? (
          <SetupStep
            count={model.repos.length}
            token={token}
            onToken={(value) => {
              setToken(value);
              if (!value.trim()) scan.clearToken();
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
            onDownload={(format) =>
              saveReports(format, {
                results: done.result.results,
                errors: done.result.errors,
                total: done.total,
                cancelled: done.result.cancelled,
                now: new Date(),
              })
            }
          />
        ) : null}

        <footer className="footer">
          Active &lt; 1 yr · Aging 1–3 yrs · Old 3–5 yrs · Stale &gt; 5 yrs ·
          Archived · Unknown. Health = share of live repositories pushed within
          the past year.
        </footer>
      </main>
    </div>
  );
}
