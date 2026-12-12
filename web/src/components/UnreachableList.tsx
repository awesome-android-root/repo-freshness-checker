import { ExternalLink } from "lucide-react";
import type { ErrorRecord } from "../../../src/core/types.ts";
import { Panel } from "./primitives.tsx";

/** Unreachable repositories, kept separate from unprocessed ones. */
export function UnreachableList({
  errors,
}: {
  errors: readonly ErrorRecord[];
}) {
  if (!errors.length) return null;
  const kinds = new Map<string, number>();
  for (const error of errors)
    kinds.set(error.error, (kinds.get(error.error) ?? 0) + 1);
  return (
    <Panel
      step="04"
      title={`Unreachable (${errors.length})`}
      actions={
        <span className="hint">
          {[...kinds].map(([kind, count]) => `${count} × ${kind}`).join(" · ")}
        </span>
      }
    >
      <div
        className="max-h-72 overflow-auto rounded border"
        style={{ borderColor: "var(--line)" }}
      >
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Repository</th>
              <th scope="col">Error</th>
              <th scope="col" className="w-[60px] text-right">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {errors.map((error) => (
              <tr key={error.name}>
                <td className="mono text-[12.5px]">{error.name}</td>
                <td
                  className="text-[12.5px]"
                  style={{ color: "var(--danger)" }}
                >
                  {error.error}
                </td>
                <td className="text-right">
                  <a
                    className="btn btn-ghost btn-sm px-1.5"
                    href={error.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={`Open ${error.name} on GitHub (new tab)`}
                  >
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
