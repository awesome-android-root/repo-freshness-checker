import { extname } from "node:path";
import type { ErrorRecord, RepoRecord, ReportFormat } from "../core/types.ts";
import { writeTextAtomic } from "../storage/storage.ts";
import { renderHtmlReport } from "./html.ts";
import { renderMarkdownReport, type ReportOptions } from "./markdown.ts";
import { renderReports } from "./render.ts";

export type { ReportOptions } from "./markdown.ts";
export type { RenderedReport } from "./render.ts";
export { renderReports } from "./render.ts";

const FORMAT_EXTENSIONS: Record<ReportFormat, readonly string[]> = {
  md: ["md"],
  html: ["html"],
  both: ["md", "html"],
};

/**
 * Resolve the report file paths for an output base name. The extension is
 * derived from the chosen format, never blindly from the output name, so
 * `--output report.html --both` writes `report.md` + `report.html`.
 */
export function resolveOutputPaths(
  output: string,
  format: ReportFormat,
): string[] {
  const chosen = output.trim() || "freshness_report";
  const extension = extname(chosen);
  const base = extension ? chosen.slice(0, -extension.length) : chosen;
  return FORMAT_EXTENSIONS[format].map((value) => `${base}.${value}`);
}

/** Render one report for a destination path and write it atomically. */
async function writeReport(
  results: readonly RepoRecord[],
  errors: readonly ErrorRecord[],
  path: string,
  options: ReportOptions,
): Promise<void> {
  const content = path.endsWith(".html")
    ? renderHtmlReport(results, errors, options)
    : renderMarkdownReport(results, errors, options);
  await writeTextAtomic(path, content, 0o644);
}

/** Write reports atomically: no partially written files are observable. */
export async function writeReports(
  results: readonly RepoRecord[],
  errors: readonly ErrorRecord[],
  paths: readonly string[],
  options: ReportOptions = {},
): Promise<void> {
  await Promise.all(
    paths.map((path) => writeReport(results, errors, path, options)),
  );
}

/** Convenience wrappers used by tests and the CLI. */
export async function generateMarkdownReport(
  results: readonly RepoRecord[],
  errors: readonly ErrorRecord[],
  path: string,
  options: ReportOptions = {},
): Promise<void> {
  const [report] = renderReports(results, errors, "md", options);
  if (report) await writeTextAtomic(path, report.content, 0o644);
}

export async function generateHtmlReport(
  results: readonly RepoRecord[],
  errors: readonly ErrorRecord[],
  path: string,
  options: ReportOptions = {},
): Promise<void> {
  const [report] = renderReports(results, errors, "html", options);
  if (report) await writeTextAtomic(path, report.content, 0o644);
}
