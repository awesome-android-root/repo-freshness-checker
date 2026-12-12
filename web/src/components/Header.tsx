import { GitFork, Moon, Sun } from "lucide-react";
import { VERSION } from "../../../src/constants.ts";

export type Theme = "light" | "dark";

export function Header({
  theme,
  onThemeChange,
}: {
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
}) {
  return (
    <header
      className="border-b"
      style={{ borderColor: "var(--line)", background: "var(--surface)" }}
    >
      <div className="mx-auto flex h-auto max-w-[1180px] items-center gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-baseline gap-2">
          <h1 className="text-[15px] font-semibold tracking-tight">
            Repo Freshness Checker
          </h1>
          <span
            className="mono hidden text-[11px] sm:inline"
            style={{ color: "var(--ink-faint)" }}
          >
            v{VERSION}
          </span>
        </div>
        <span
          className="hidden text-[12px] md:inline"
          style={{ color: "var(--ink-faint)" }}
        >
          last-push freshness for the repositories linked in your Markdown
        </span>
        <div className="ml-auto flex items-center gap-1">
          <a
            className="btn btn-ghost btn-sm"
            href="https://github.com/awesome-android-root/repo-freshness-checker"
            target="_blank"
            rel="noreferrer noopener"
            aria-label="Repository source on GitHub (opens in a new tab)"
          >
            <GitFork size={14} aria-hidden="true" />
            <span className="hidden sm:inline">Source</span>
          </a>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onThemeChange(theme === "dark" ? "light" : "dark")}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? (
              <Sun size={14} aria-hidden="true" />
            ) : (
              <Moon size={14} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {theme === "dark" ? "Light" : "Dark"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
