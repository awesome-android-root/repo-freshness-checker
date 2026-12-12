import {
  ageDays,
  ageString,
  bucket,
  STATUS_BUCKETS,
  statusLabel,
  summarize,
} from "../core/classification.ts";
import { VERSION } from "../constants.ts";
import { formatInteger, percent, utcDate, utcMinute } from "../core/format.ts";
import type { ErrorRecord, RepoRecord, StatusKey } from "../core/types.ts";

/** Most urgent first; unflagged repositories sort last. */
const STATUS_ORDER: Record<StatusKey | "none", number> = {
  stale: 0,
  aging: 1,
  archived: 2,
  none: 3,
};

export interface ReportOptions {
  cancelled?: boolean;
  total?: number;
  now?: Date;
}

export function renderMarkdownReport(
  results: readonly RepoRecord[],
  errors: readonly ErrorRecord[],
  options: ReportOptions = {},
): string {
  const now = options.now ?? new Date();
  const ordered = [...results].sort((a, b) => {
    const categoryOrder =
      STATUS_ORDER[bucket(a, now) ?? "none"] -
      STATUS_ORDER[bucket(b, now) ?? "none"];
    return (
      categoryOrder ||
      (a.date?.getTime() ?? Number.MIN_SAFE_INTEGER) -
        (b.date?.getTime() ?? Number.MIN_SAFE_INTEGER)
    );
  });
  const summary = summarize(ordered, errors, now);
  const lines = [
    "# Repository Freshness\n",
    `_${utcMinute(now)} UTC | ${summary.total} repositories in report_`,
    `**${summary.healthLabel}** - ${percent(summary.ratio)} of live repos were updated not flagged as stale or aging (${summary.fresh} of ${summary.live}).\n`,
    "| Status | Range | Count | Share |",
    "|:--|:--|--:|--:|",
  ];
  for (const [key, label, range] of STATUS_BUCKETS)
    lines.push(
      `| ${label} | ${range} | ${summary.counts[key]} | ${summary.totalOk ? percent(summary.counts[key] / summary.totalOk, 1) : "-"} |`,
    );
  lines.push(`| **Total reachable** | | **${summary.totalOk}** | |`);
  if (errors.length)
    lines.push(
      `| Unreachable | 404 / 403 / network | ${summary.totalErr} | |`,
      "",
    );
  const facts = [`**${formatInteger(summary.stars)}** stars in total`];
  if (summary.oldest?.date)
    facts.push(
      `oldest push ${ageString(ageDays(summary.oldest, now) ?? 0)} ago (\`${utcDate(summary.oldest.date)}\`)`,
    );
  if (summary.medianDays !== null)
    facts.push(`median age **${ageString(summary.medianDays)}**`);
  if (summary.newest?.date)
    facts.push(`newest push \`${utcDate(summary.newest.date)}\``);
  lines.push(
    `${facts.join(" | ")}\n`,
    "## Repositories\n",
    `Grouped by flag: Stale, Aging, Archived, then not flagged; oldest first within each group. ${summary.totalOk} of ${summary.total} reachable.\n`,
    "| # | Repository | Last push | Age | Stars | Status |",
    "|--:|:--|:--|--:|--:|:--|",
  );
  ordered.forEach((record, index) => {
    const days = ageDays(record, now);
    const date = record.date;
    lines.push(
      `| ${index + 1} | [${record.name}](${record.url}) | ${date === null ? "n/a" : utcDate(date)} | ${days === null ? "-" : ageString(days)} | ${formatInteger(record.stars)} | ${statusLabel(days, record.archived) ?? "-"} |`,
    );
  });
  lines.push("");
  if (errors.length) {
    const kinds = Object.entries(summary.errorKinds)
      .map(([kind, count]) => `${count} ${kind}`)
      .join(", ");
    lines.push(
      "## Unreachable\n",
      `${errors.length} of ${summary.total} repositories could not be checked - ${kinds}.\n`,
      "| # | Repository | Error |",
      "|--:|:--|:--|",
    );
    errors.forEach((error, index) =>
      lines.push(
        `| ${index + 1} | [${error.name}](${error.url}) | ${error.error} |`,
      ),
    );
    lines.push("");
  }
  if (options.cancelled) {
    const discovered = options.total ?? summary.total;
    const remaining = Math.max(0, discovered - summary.total);
    lines.push(
      `> **Incomplete report** - the run was cancelled after ${summary.total} of ${discovered} repositories were checked (${remaining} unprocessed).\n`,
    );
  }
  lines.push(
    "---",
    `<sub>Repo Freshness Checker v${VERSION} | health: Stale &ge;18 months since last update | Aging &ge;12 months | Archived | Unreachable repositories are listed separately</sub>`,
  );
  return `${lines.join("\n")}\n`;
}
