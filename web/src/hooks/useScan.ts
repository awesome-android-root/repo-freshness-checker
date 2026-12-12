import { useCallback, useEffect, useRef, useState } from "react";
import {
  makeGitHubClient,
  type GitHubClient,
} from "../../../src/core/github.ts";
import { processRepos } from "../../../src/core/processing.ts";
import { sleep } from "../../../src/core/time.ts";
import { MAX_RETRIES } from "../../../src/constants.ts";
import type {
  ProcessResult,
  ProgressInfo,
  RateLimitInfo,
  RepoPair,
  TokenInfo,
} from "../../../src/core/types.ts";

export interface ScanLogEntry {
  id: number;
  at: number;
  kind: "retry" | "rate-limit" | "error";
  message: string;
}

export type ScanPhase =
  | { kind: "idle" }
  | { kind: "running"; total: number; startedAt: number }
  | { kind: "cancelling"; total: number; startedAt: number }
  | {
      kind: "done";
      total: number;
      result: ProcessResult;
      startedAt: number;
      finishedAt: number;
    }
  | {
      kind: "error";
      total: number;
      message: string;
      startedAt: number;
      finishedAt: number;
    };

export interface ScanConfig {
  token: string;
  workers: number;
  now: Date;
}

export interface ScanState {
  phase: ScanPhase;
  progress: ProgressInfo | null;
  log: ScanLogEntry[];
}

const MAX_LOG_ENTRIES = 60;

const initialState: ScanState = {
  phase: { kind: "idle" },
  progress: null,
  log: [],
};

function classifyLog(message: string): ScanLogEntry["kind"] {
  if (/rate.?limit/i.test(message)) return "rate-limit";
  if (/retry|retrying|error|timeout|connection/i.test(message)) return "retry";
  return "retry";
}

/**
 * The only place React touches the processing engine. `processRepos()` is
 * started from an event handler, never from an effect, so rerenders cannot
 * launch redundant requests; a ref guards against a double start.
 */
export function useScan() {
  const [state, setState] = useState<ScanState>(initialState);
  const [tokenReport, setTokenReport] = useState<TokenInfo | null>(null);
  const [validating, setValidating] = useState<boolean>(false);
  const controllerRef = useRef<AbortController | null>(null);
  const runningRef = useRef<boolean>(false);
  const logIdRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  const validateToken = useCallback(
    async (token: string): Promise<TokenInfo | null> => {
      const trimmed = token.trim();
      if (!trimmed) {
        setTokenReport(null);
        return null;
      }
      setValidating(true);
      try {
        const client: GitHubClient = makeGitHubClient(trimmed);
        const info = await client.checkToken(trimmed, null);
        if (mountedRef.current) setTokenReport(info);
        return info;
      } finally {
        if (mountedRef.current) setValidating(false);
      }
    },
    [],
  );

  const clearTokenReport = useCallback((): void => {
    setTokenReport(null);
  }, []);

  const cancel = useCallback((): void => {
    const controller = controllerRef.current;
    if (controller && !controller.signal.aborted) {
      controller.abort();
      setState((previous) =>
        previous.phase.kind === "running"
          ? { ...previous, phase: { ...previous.phase, kind: "cancelling" } }
          : previous,
      );
    }
  }, []);

  const start = useCallback(
    async (repos: readonly RepoPair[], config: ScanConfig): Promise<void> => {
      if (runningRef.current || repos.length === 0) return;
      runningRef.current = true;
      const controller = new AbortController();
      controllerRef.current = controller;
      const startedAt = Date.now();
      const total = repos.length;
      setState({
        phase: { kind: "running", total, startedAt },
        progress: null,
        log: [],
      });

      const client = makeGitHubClient(config.token.trim());
      const initialRate: RateLimitInfo | null = tokenReport
        ? {
            limit: tokenReport.limit,
            remaining: tokenReport.remaining,
            resetTs: tokenReport.resetTs,
          }
        : null;

      let lastProgress: ProgressInfo | null = null;
      try {
        const result = await processRepos(repos, {
          client,
          maxWorkers: config.workers,
          maxRetries: MAX_RETRIES,
          sleep,
          now: () => Date.now(),
          signal: controller.signal,
          initialRate,
          onLog: (message: string) => {
            if (!mountedRef.current) return;
            logIdRef.current += 1;
            const entry: ScanLogEntry = {
              id: logIdRef.current,
              at: Date.now(),
              kind: classifyLog(message),
              message,
            };
            setState((previous) => ({
              ...previous,
              log: [entry, ...previous.log].slice(0, MAX_LOG_ENTRIES),
            }));
          },
          onProgress: (info: ProgressInfo) => {
            lastProgress = info;
            if (!mountedRef.current) return;
            setState((previous) => ({ ...previous, progress: info }));
          },
        });
        if (!mountedRef.current) return;
        setState((previous) => ({
          phase: {
            kind: "done",
            total,
            result,
            startedAt,
            finishedAt: Date.now(),
          },
          progress: lastProgress,
          log: previous.log,
        }));
      } catch (error) {
        if (!mountedRef.current) return;
        setState((previous) => ({
          phase: {
            kind: "error",
            total,
            message: error instanceof Error ? error.message : String(error),
            startedAt,
            finishedAt: Date.now(),
          },
          progress: lastProgress,
          log: previous.log,
        }));
      } finally {
        runningRef.current = false;
        controllerRef.current = null;
      }
    },
    [tokenReport],
  );

  const reset = useCallback((): void => {
    setState(initialState);
  }, []);

  const isRunning =
    state.phase.kind === "running" || state.phase.kind === "cancelling";

  return {
    ...state,
    isRunning,
    tokenReport,
    validating,
    validateToken,
    clearTokenReport,
    start,
    cancel,
    reset,
  };
}
