import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { makeGitHubClient } from "../../src/core/github.ts";
import { processRepos } from "../../src/core/processing.ts";
import { sleep } from "../../src/core/time.ts";
import { MAX_RETRIES } from "../../src/constants.ts";
import type {
  ProcessResult,
  ProgressInfo,
  RepoPair,
  TokenInfo,
} from "../../src/core/types.ts";

/** A message from the engine, narrowed at the source instead of re-parsed. */
export interface LogEvent {
  readonly id: number;
  readonly at: number;
  readonly level: "retry" | "rate-limit";
  readonly message: string;
}

/**
 * The whole scan lifecycle as one union, so every branch of the UI is total
 * over a real state rather than over a pile of booleans.
 */
export type Scan =
  | { readonly kind: "idle" }
  | {
      readonly kind: "running";
      readonly total: number;
      readonly progress: ProgressInfo | null;
      readonly cancelling: boolean;
    }
  | {
      readonly kind: "done";
      readonly result: ProcessResult;
      readonly total: number;
    }
  | { readonly kind: "failed"; readonly error: string };

export interface ScanState {
  readonly scan: Scan;
  readonly log: readonly LogEvent[];
  readonly token: TokenInfo | null;
  readonly checkingToken: boolean;
}

const IDLE: ScanState = {
  scan: { kind: "idle" },
  log: [],
  token: null,
  checkingToken: false,
};

const LOG_LIMIT = 40;

/**
 * Owns the only mutable edges of the app: the AbortController and refs that
 * guarantee a scan starts exactly once, no matter how React re-renders.
 */
export function useScan() {
  const [state, setState] = useState<ScanState>(IDLE);
  const running = useRef(false);
  const abort = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const logged = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
      tokenCheck.current?.abort();
    };
  }, []);

  const patch = useCallback((next: Partial<ScanState>): void => {
    if (alive.current) setState((previous) => ({ ...previous, ...next }));
  }, []);

  // Token checks are cancellable, and only the newest check may write its
  // result. Clearing or changing the token invalidates any check in flight.
  const tokenCheck = useRef<AbortController | null>(null);

  const invalidateToken = useCallback((): void => {
    tokenCheck.current?.abort();
    tokenCheck.current = null;
  }, []);

  const checkToken = useCallback(
    async (token: string): Promise<void> => {
      invalidateToken();
      const value = token.trim();
      patch({ checkingToken: value !== "", token: null });
      if (!value) return;
      const controller = new AbortController();
      tokenCheck.current = controller;
      const info = await makeGitHubClient(value).checkToken(
        value,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      tokenCheck.current = null;
      patch({ token: info, checkingToken: false });
    },
    [patch, invalidateToken],
  );

  const clearToken = useCallback((): void => {
    invalidateToken();
    patch({ token: null, checkingToken: false });
  }, [patch, invalidateToken]);

  const cancel = useCallback((): void => {
    abort.current?.abort();
    setState((previous) =>
      previous.scan.kind === "running"
        ? { ...previous, scan: { ...previous.scan, cancelling: true } }
        : previous,
    );
  }, []);

  const start = useCallback(
    async (
      repos: readonly RepoPair[],
      token: string,
      batchSize: number,
      /** Called with every finished run so the page can persist it. */
      onDone?: (scan: { total: number; result: ProcessResult }) => void,
    ): Promise<void> => {
      // A finished scan can be run again from the results view; only a run in
      // flight blocks a new one.
      if (running.current || !repos.length) return;
      running.current = true;
      const controller = new AbortController();
      abort.current = controller;
      patch({
        scan: {
          kind: "running",
          total: repos.length,
          progress: null,
          cancelling: false,
        },
        log: [],
      });
      const anonymous = token.trim() === "";
      const note = (level: LogEvent["level"], message: string): void => {
        logged.current += 1;
        const event = { id: logged.current, at: Date.now(), level, message };
        setState((previous) => ({
          ...previous,
          log: [event, ...previous.log].slice(0, LOG_LIMIT),
        }));
      };
      if (anonymous)
        note(
          "rate-limit",
          "No token: one REST request per repository, about 60 an hour. Add a token in the account menu for batches.",
        );
      try {
        const result = await processRepos(repos, {
          client: makeGitHubClient(token.trim()),
          // Anonymous callers use REST, one repository per request.
          batchSize: anonymous ? 1 : batchSize,
          maxRetries: MAX_RETRIES,
          sleep,
          now: () => Date.now(),
          signal: controller.signal,
          initialRate: state.token
            ? {
                limit: state.token.limit,
                remaining: state.token.remaining,
                resetTs: state.token.resetTs,
              }
            : null,
          onProgress: (progress) =>
            setState((previous) =>
              previous.scan.kind === "running"
                ? { ...previous, scan: { ...previous.scan, progress } }
                : previous,
            ),
          onLog: (message) =>
            note(/rate/i.test(message) ? "rate-limit" : "retry", message),
        });
        patch({ scan: { kind: "done", result, total: repos.length } });
        onDone?.({ total: repos.length, result });
      } catch (error) {
        patch({
          scan: {
            kind: "failed",
            error: error instanceof Error ? error.message : String(error),
          },
        });
      } finally {
        running.current = false;
        abort.current = null;
      }
    },
    [patch, state.token],
  );

  const reset = useCallback((): void => {
    patch({ scan: { kind: "idle" }, log: [] });
  }, [patch]);

  return { ...state, start, cancel, reset, checkToken, clearToken };
}
