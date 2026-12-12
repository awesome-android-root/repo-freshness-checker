import type { ErrorRecord, RepoRecord, ReportFormat } from "../core/types.ts";
import { renderHtmlReport } from "./html.ts";
import { renderMarkdownReport, type ReportOptions } from "./markdown.ts";

export type { ReportOptions } from "./markdown.ts";

/** A rendered report, ready to be written to disk or downloaded. */
export interface RenderedReport {
  format: "md" | "html";
  content: string;
}

/**
 * Render the selected report formats as strings. Pure: no filesystem, no DOM,
 * so the CLI writer and the browser downloads share one implementation.
 */
export function renderReports(
  results: readonly RepoRecord[],
  errors: readonly ErrorRecord[],
  format: ReportFormat,
  options: ReportOptions = {},
): RenderedReport[] {
  const formats: Array<"md" | "html"> =
    format === "both" ? ["md", "html"] : [format];
  return formats.map((value) => ({
    format: value,
    content:
      value === "html"
        ? renderHtmlReport(results, errors, options)
        : renderMarkdownReport(results, errors, options),
  }));
}
