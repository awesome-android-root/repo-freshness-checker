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
  readonly source: string;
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

/** Structural subset of the File System Access API this app uses. */
export interface FileNode {
  readonly kind: "file";
  readonly name: string;
  getFile(): Promise<File>;
}

export interface DirNode {
  readonly kind: "directory";
  readonly name: string;
  values(): AsyncIterableIterator<FileNode | DirNode>;
}

export type Pick =
  | { readonly kind: "files"; readonly files: readonly File[] }
  | { readonly kind: "directory"; readonly dir: DirNode };

const MARKDOWN = /\.(md|markdown)$/i;
const SKIP = new Set(["node_modules"]);

const isSkipped = (name: string): boolean =>
  name.startsWith(".") || SKIP.has(name);

async function walk(
  dir: DirNode,
  prefix: string,
  out: { file: File; path: string }[],
  problems: string[],
): Promise<void> {
  for await (const node of dir.values()) {
    if (isSkipped(node.name)) continue;
    const path = `${prefix}${node.name}`;
    if (node.kind === "directory") await walk(node, `${path}/`, out, problems);
    else if (!MARKDOWN.test(node.name)) continue;
    else {
      try {
        out.push({ file: await node.getFile(), path });
      } catch {
        problems.push(`Cannot read ${path}`);
      }
    }
  }
}

async function readOne(
  file: File,
  path: string,
  problems: string[],
): Promise<Doc | null> {
  try {
    return { source: path, text: await file.text(), bytes: file.size };
  } catch {
    problems.push(`Cannot read ${path}`);
    return null;
  }
}

/**
 * Read every Markdown file in a pick. Files are ordered by relative path so
 * discovery order is deterministic, mirroring the CLI's sorted directory walk.
 */
export async function readMarkdown(pick: Pick): Promise<Imported> {
  const problems: string[] = [];
  const entries: { file: File; path: string }[] = [];
  if (pick.kind === "files") {
    const skipped = pick.files.filter(
      (file) => !MARKDOWN.test(file.name),
    ).length;
    if (skipped) problems.push(`Skipped ${skipped} non-Markdown file(s).`);
    for (const file of pick.files)
      if (MARKDOWN.test(file.name))
        entries.push({ file, path: file.webkitRelativePath || file.name });
  } else {
    await walk(pick.dir, `${pick.dir.name}/`, entries, problems);
    if (!entries.length)
      problems.push(`No Markdown files found in ${pick.dir.name}.`);
  }
  const docs = await Promise.all(
    entries.map((entry) => readOne(entry.file, entry.path, problems)),
  );
  docs.sort((a, b) => (a?.source ?? "").localeCompare(b?.source ?? ""));
  return {
    docs: docs.filter((doc): doc is Doc => doc !== null),
    problems,
  };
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
