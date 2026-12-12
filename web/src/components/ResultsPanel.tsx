import { Download, FileType2 } from "lucide-react";
import { useState } from "react";
import type { ErrorRecord, RepoRecord } from "../../../src/core/types.ts";
import type { DownloadContext } from "../lib/download.ts";
import { downloadReports } from "../lib/download.ts";
import { Notice, Panel } from "./primitives.tsx";
import { RepoDetail } from "./RepoDetail.tsx";
import { ResultsSummary } from "./ResultsSummary.tsx";
import { ResultsTable } from "./ResultsTable.tsx";
import { UnreachableList } from "./UnreachableList.tsx";

interface Props {
  results: readonly RepoRecord[];
  errors: readonly ErrorRecord[];
  total: number;
  unprocessed: number;
  cancelled: boolean;
  now: Date;
}

/** Results step: summary, filterable table, detail panel and downloads. */
export function ResultsPanel({
  results,
  errors,
  total,
  unprocessed,
  cancelled,
  now,
}: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const record = results.find((item) => item.name === selected) ?? null;

  const context: DownloadContext = {
    results,
    errors,
    cancelled,
    total,
    now,
  };

  return (
    <div className="space-y-3">
      {cancelled ? (
        <Notice tone="warn">
          <strong>Incomplete run.</strong> The scan was cancelled after{" "}
          {results.length + errors.length} of {total} repositories were checked.
          The {unprocessed} unprocessed repositor
          {unprocessed === 1 ? "y is" : "ies are"} not counted in the summary or
          the reports, and their status is unknown.
        </Notice>
      ) : null}
      {!cancelled && unprocessed > 0 ? (
        <Notice tone="warn">
          {unprocessed} of {total} repositories were not processed. Results
          below reflect only the {results.length + errors.length} that finished.
        </Notice>
      ) : null}

      <Panel
        step="04"
        title="Results"
        actions={
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => downloadReports("md", context)}
            >
              <Download size={13} aria-hidden="true" />
              Markdown
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => downloadReports("html", context)}
            >
              <Download size={13} aria-hidden="true" />
              HTML
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => downloadReports("both", context)}
            >
              <FileType2 size={13} aria-hidden="true" />
              Both reports
            </button>
          </div>
        }
      >
        <ResultsSummary
          results={results}
          errors={errors}
          total={total}
          unprocessed={unprocessed}
          now={now}
        />
      </Panel>

      <div
        className={
          record
            ? "grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]"
            : "grid gap-3"
        }
      >
        <div className="panel">
          <header className="panel-head">
            <h2 className="panel-title">Repositories</h2>
            <span className="hint ml-auto">
              click a row for details · downloads use the CLI report format
            </span>
          </header>
          <div className="p-3">
            <ResultsTable
              results={results}
              now={now}
              selected={selected}
              onSelect={setSelected}
            />
          </div>
        </div>
        {record ? (
          <RepoDetail
            record={record}
            now={now}
            onClose={() => setSelected(null)}
          />
        ) : null}
      </div>

      <UnreachableList errors={errors} />
    </div>
  );
}
