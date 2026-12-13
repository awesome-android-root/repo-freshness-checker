import { extractPairs } from "../../src/core/extraction.ts";
import { formatInteger } from "../../src/core/format.ts";
import type { RepoPair, TokenInfo } from "../../src/core/types.ts";
import { renderReports } from "../../src/reports/render.ts";
import type {
  ErrorRecord,
  ReportFormat,
  RepoRecord,
} from "../../src/core/types.ts";

/** A Markdown document as text, labelled by its path for the results table. */
export interface Doc {
  /** Unique per import; keys, selection, and removal use this. */
  readonly id: string;
  /** Display label, unique within an import (e.g. `README (2).md`). */
  readonly source: string;
  /** Name and content: identical re-selections match. */
  readonly signature: string;
  readonly text: string;
  readonly bytes: number;
}

/** Above these, the import is still accepted but a warning is shown. */
export const LARGE_IMPORT = { files: 500, bytes: 5_000_000 } as const;

export interface Imported {
  readonly docs: readonly Doc[];
  readonly problems: readonly string[];
}

export interface Preview extends Imported {
  readonly repos: readonly RepoPair[];
  readonly matched: number;
}

const MARKDOWN = /\.md$/i;

async function readOne(file: File, problems: string[]): Promise<Doc | null> {
  try {
    const text = await file.text();
    return {
      id: crypto.randomUUID(),
      source: file.name,
      // Name plus exact content: the same file re-selected is a duplicate,
      // while a different file that happens to share a name is kept.
      signature: `${file.name}\u0000${text}`,
      text,
      bytes: file.size,
    };
  } catch {
    problems.push(`Cannot read ${file.name}`);
    return null;
  }
}

/**
 * Read the selected files. Only `.md` files are kept; the rest are counted as
 * a warning. Documents are ordered by name so the results are deterministic.
 */
export async function readMarkdown(files: readonly File[]): Promise<Imported> {
  const problems: string[] = [];
  const markdown = files.filter((file) => MARKDOWN.test(file.name));
  const skipped = files.length - markdown.length;
  if (skipped) problems.push(`Skipped ${skipped} file(s) that are not .md.`);
  const docs = await Promise.all(
    markdown.map((file) => readOne(file, problems)),
  );
  return {
    docs: docs
      .filter((doc): doc is Doc => doc !== null)
      .sort((a, b) => a.source.localeCompare(b.source)),
    problems,
  };
}

/**
 * A label not already in `taken`: `README.md`, then `README (2).md`, and so on.
 * Two files with the same name stay distinguishable in the results.
 */
export function uniqueLabel(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 2; ; n += 1) {
    const candidate = `${base} (${n})${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function preview(imported: Imported): Preview {
  const repos = extractPairs(imported.docs);
  const sources = new Set(repos.flatMap((repo) => repo.sources));
  return {
    ...imported,
    repos,
    matched: imported.docs.filter((doc) => sources.has(doc.source)).length,
  };
}

export interface ReportContext {
  readonly results: readonly RepoRecord[];
  readonly errors: readonly ErrorRecord[];
  readonly total: number;
  readonly cancelled: boolean;
  readonly now: Date;
}

/** Render with the shared renderers and download each file via a Blob URL. */
export function saveReports(
  format: ReportFormat,
  context: ReportContext,
): void {
  const reports = renderReports(context.results, context.errors, format, {
    cancelled: context.cancelled,
    total: context.total,
    now: context.now,
  });
  for (const [index, report] of reports.entries()) {
    window.setTimeout(() => {
      const blob = new Blob([report.content], {
        type: report.format === "html" ? "text/html" : "text/markdown",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `freshness_report.${report.format}`;
      document.body.append(link);
      link.click();
      link.remove();
      // Revoking synchronously can abort the download in some browsers.
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }, index * 150);
  }
}

export const bytesLabel = (bytes: number): string =>
  bytes < 1_000
    ? `${bytes} B`
    : bytes < 1_000_000
      ? `${(bytes / 1_000).toFixed(1)} kB`
      : `${(bytes / 1_000_000).toFixed(1)} MB`;

export const pct = (part: number, whole: number): string =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";

export function duration(seconds: number): string {
  if (!(seconds > 0)) return "—";
  const m = Math.round(seconds / 60);
  return seconds < 60
    ? `${Math.round(seconds)}s`
    : m < 60
      ? `${m}m`
      : `${Math.floor(m / 60)}h ${m % 60}m`;
}

export const rate = (perSecond: number): string =>
  perSecond >= 0.1
    ? `${perSecond.toFixed(1)}/s`
    : perSecond > 0
      ? `${Math.round(perSecond * 60)}/min`
      : "—";

const at = (ts: number): string =>
  new Date(ts * 1000).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

/** GitHub's own quota numbers, formatted once; empty when unreported. */
export function quota(info: TokenInfo): string {
  const { limit, remaining, resetTs } = info;
  if (limit === null) return "";
  return [
    `${formatInteger(limit)}/h`,
    remaining === null ? "" : `${formatInteger(remaining)} left`,
    resetTs === null ? "" : `resets ${at(resetTs)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
