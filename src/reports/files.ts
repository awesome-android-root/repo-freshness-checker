import { extname } from "node:path";
import type { ErrorRecord, RepoRecord, ReportFormat } from "../core/types.ts";
import { writeTextAtomic } from "../storage/storage.ts";
import { renderReports, type ReportOptions } from "./render.ts";

export type { ReportOptions } from "./render.ts";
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

/**
 * Write reports atomically: no partially written files are observable. The
 * extension of each destination path decides its format.
 */
export async function writeReports(
  results: readonly RepoRecord[],
  errors: readonly ErrorRecord[],
  paths: readonly string[],
  options: ReportOptions = {},
): Promise<void> {
  await Promise.all(
    paths.map(async (path) => {
      const format = path.endsWith(".html") ? "html" : "md";
      const [report] = renderReports(results, errors, format, options);
      if (report) await writeTextAtomic(path, report.content, 0o644);
    }),
  );
}
