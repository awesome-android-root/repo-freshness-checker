import {
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  UserRound,
} from "lucide-preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { TokenInfo } from "../../src/core/types.ts";
import { quota } from "./model.ts";
import { Button } from "./ui.tsx";

const SOURCE_URL =
  "https://github.com/awesome-android-root/repo-freshness-checker";
const NEW_FINE_GRAINED =
  "https://github.com/settings/personal-access-tokens/new";
const NEW_CLASSIC = "https://github.com/settings/tokens/new";

/** Tone for a token check result, shared by the status line and the dot. */
const statusColor = (info: TokenInfo): string =>
  info.level === "ok"
    ? "var(--ok)"
    : info.level === "warn"
      ? "var(--warn)"
      : "var(--danger)";

/**
 * The account control in the header. It is the only place a token is entered,
 * changed, or removed: the navbar shows who the token belongs to, and the
 * dropdown holds the form, the quota GitHub reports, and sign-out.
 *
 * A token is the whole sign-in model of a static app: no server, no OAuth
 * redirect. GitHub is asked who the token belongs to, and that login is shown.
 */
export function AccountMenu({
  token,
  info,
  checking,
  onSave,
  onSignOut,
}: {
  token: string;
  /** Result of the last check for the current token, or null. */
  info: TokenInfo | null;
  checking: boolean;
  /** Store a token and verify it. An empty value signs out. */
  onSave: (value: string) => void;
  onSignOut: () => void;
}) {
  const root = useRef<HTMLDetailsElement | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState(token);
  const [reveal, setReveal] = useState(false);

  // The stored token is the source of truth: signing out, or a token restored
  // from sessionStorage, must be reflected in the field.
  useEffect(() => setDraft(token), [token]);

  // The mask is toggled on the live node rather than by swapping `type` in
  // JSX, so revealing the token never remounts the field and loses the caret.
  useEffect(() => {
    if (field.current) field.current.type = reveal ? "text" : "password";
  }, [reveal]);

  /** Closing the menu also forgets a draft the user did not save. */
  const close = (restore: boolean): void => {
    if (root.current) root.current.open = false;
    if (restore) setDraft(token);
    setReveal(false);
  };

  // Standard menu behaviour: a click outside or Escape dismisses it, and focus
  // returns to the trigger so keyboard users are not dropped at the top.
  useEffect(() => {
    const outside = (event: PointerEvent): void => {
      const node = root.current;
      if (!node?.open) return;
      if (event.target instanceof Node && node.contains(event.target)) return;
      close(true);
    };
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      const node = root.current;
      if (!node?.open) return;
      close(true);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [token]);

  const user = info?.ok ? info.login : null;

  // A verified token is the end of the task: close the menu so the scan is one
  // click away. Opening the menu later is unaffected; this runs on changes.
  const wasUser = useRef(user !== null);
  useEffect(() => {
    const isUser = user !== null;
    if (isUser && !wasUser.current) close(false);
    wasUser.current = isUser;
  }, [user]);
  const bad = info !== null && !info.ok;
  const identity =
    user ??
    (checking ? "Verifying…" : token.trim() ? "Verify token" : "Sign in");

  const submit = (event: Event): void => {
    event.preventDefault();
    const value = draft.trim();
    if (value === token.trim() && info?.ok) return;
    onSave(value);
  };

  return (
    <details
      id="account"
      className="menu acct"
      ref={root}
      onToggle={(event) => {
        // Opening the menu puts the caret in the field, which is what the
        // user came for whether or not a token is already stored.
        if (event.currentTarget.open)
          field.current?.focus({ preventScroll: true });
      }}
    >
      <summary
        className="acct-trigger"
        ref={trigger}
        aria-label={
          user ? `Account menu for ${user}` : "Sign in with a GitHub token"
        }
      >
        {user ? (
          <span className="avatar" aria-hidden="true">
            {user.slice(0, 1)}
          </span>
        ) : token.trim() ? (
          <KeyRound size={15} aria-hidden="true" />
        ) : (
          <UserRound size={15} aria-hidden="true" />
        )}
        <span className="acct-name hidden truncate text-[13px] font-medium sm:inline">
          {identity}
        </span>
        {user ? (
          <span
            className="dot shrink-0"
            style={{ color: "var(--ok)" }}
            aria-hidden="true"
          />
        ) : bad ? (
          <span
            className="dot shrink-0"
            style={{ color: "var(--danger)" }}
            aria-hidden="true"
          />
        ) : null}
        <ChevronDown size={13} className="chev shrink-0" aria-hidden="true" />
      </summary>

      <div className="menu-body">
        <div className="flex items-start gap-2.5">
          <span className="avatar mt-0.5 shrink-0" aria-hidden="true">
            {user ? user.slice(0, 1) : <KeyRound size={12} />}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium">
              {user
                ? user
                : token.trim()
                  ? "Token not accepted"
                  : "Not signed in"}
            </p>
            <p className="t-micro faint">
              {user
                ? "Signed in with a GitHub token"
                : "Public repositories work without a token."}
            </p>
          </div>
        </div>

        {info ? (
          <p
            className="t-meta mt-2 flex flex-wrap items-baseline gap-x-2"
            role="status"
          >
            <span
              className="inline-flex items-center gap-1"
              style={{ color: statusColor(info) }}
            >
              {info.ok ? <Check size={12} aria-hidden="true" /> : null}
              {info.ok ? "Token valid" : info.message}
            </span>
            {info.limit !== null ? (
              <span className="mono faint">{quota(info)}</span>
            ) : null}
          </p>
        ) : null}

        <form className="mt-2.5" onSubmit={submit}>
          <label className="label" htmlFor="acct-token">
            GitHub token <span className="faint">optional</span>
          </label>
          <div className="flex gap-1.5">
            <input
              ref={field}
              id="acct-token"
              type="password"
              className="field mono min-w-0 flex-1"
              autoComplete="off"
              spellcheck={false}
              placeholder="ghp_…"
              value={draft}
              onInput={(event) => setDraft(event.currentTarget.value)}
            />
            <Button
              variant="ghost"
              className="px-2"
              aria-label={reveal ? "Hide token" : "Show token"}
              aria-pressed={reveal}
              onClick={() => setReveal(!reveal)}
            >
              {reveal ? (
                <EyeOff size={14} aria-hidden="true" />
              ) : (
                <Eye size={14} aria-hidden="true" />
              )}
            </Button>
          </div>
          <p className="hint mt-1.5">
            Kept in this tab only and sent to{" "}
            <span className="mono">api.github.com</span> exclusively.
          </p>

          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              type="submit"
              disabled={
                checking ||
                draft.trim() === "" ||
                (draft.trim() === token.trim() && info?.ok === true)
              }
            >
              {checking ? "Verifying…" : user ? "Update token" : "Save token"}
            </Button>
            {user || token.trim() ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  close(false);
                  onSignOut();
                }}
              >
                <LogOut size={13} aria-hidden="true" />
                Sign out
              </Button>
            ) : null}
          </div>
        </form>

        <div className="menu-links mt-3 border-t pt-2.5">
          <a
            className="inline-flex items-center gap-1"
            href={NEW_FINE_GRAINED}
            target="_blank"
            rel="noreferrer"
          >
            Create a token on GitHub
            <ExternalLink size={11} aria-hidden="true" />
          </a>
          <a href={NEW_CLASSIC} target="_blank" rel="noreferrer">
            Create a classic token
          </a>
        </div>

        <p className="menu-foot">
          <a href={SOURCE_URL} target="_blank" rel="noreferrer">
            Source on GitHub
          </a>
        </p>
      </div>
    </details>
  );
}
