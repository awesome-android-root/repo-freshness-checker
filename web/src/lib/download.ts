import { renderReports } from "../../../src/reports/render.ts";
import type {
  ErrorRecord,
  RepoRecord,
  ReportFormat,
} from "../../../src/core/types.ts";

/** Browser report downloads: Blob + object URL, revoked right after use. */
export function downloadReport(
  content: string,
  fileName: string,
  mime: string,
): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Give the browser a tick to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface DownloadContext {
  results: readonly RepoRecord[];
  errors: readonly ErrorRecord[];
  cancelled: boolean;
  total: number;
  now: Date;
}

/** Render with the shared pure renderers and download each format. */
export function downloadReports(
  format: ReportFormat,
  context: DownloadContext,
): void {
  const reports = renderReports(context.results, context.errors, format, {
    cancelled: context.cancelled,
    total: context.total,
    now: context.now,
  });
  reports.forEach((report, index) => {
    window.setTimeout(() => {
      downloadReport(
        report.content,
        `freshness_report.${report.format}`,
        report.format === "html" ? "text/html" : "text/markdown",
      );
    }, index * 250);
  });
}
