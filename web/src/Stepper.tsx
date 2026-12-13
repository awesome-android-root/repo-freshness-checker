import { Check } from "lucide-preact";

export type StageState = "complete" | "current" | "pending";

export interface Stage {
  readonly id: string;
  readonly label: string;
  readonly state: StageState;
}

/**
 * The four stages as one visible path, with the single next action beneath.
 * The current stage is marked for assistive technology, not only by colour.
 */
export function Stepper({
  stages,
  next,
}: {
  stages: readonly Stage[];
  next: string;
}) {
  return (
    <nav aria-label="Workflow" className="panel p-3 sm:p-4">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-2">
        {stages.map((stage, index) => (
          <li
            key={stage.id}
            className="flex items-center gap-1"
            aria-current={stage.state === "current" ? "step" : undefined}
            data-state={stage.state}
          >
            <span
              className="grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] font-semibold"
              style={{
                background:
                  stage.state === "complete"
                    ? "var(--ok)"
                    : stage.state === "current"
                      ? "var(--accent)"
                      : "var(--raised)",
                color: stage.state === "pending" ? "var(--ink-faint)" : "#fff",
              }}
              aria-hidden="true"
            >
              {stage.state === "complete" ? (
                <Check size={12} />
              ) : (
                String(index + 1).padStart(2, "0")
              )}
            </span>
            <span
              className={
                stage.state === "pending"
                  ? "t-meta faint"
                  : "t-meta font-medium"
              }
            >
              {stage.label}
              {stage.state === "complete" ? (
                <span className="sr-only"> (complete)</span>
              ) : null}
            </span>
            {index < stages.length - 1 ? (
              <span
                className="faint mx-1.5 hidden sm:inline"
                aria-hidden="true"
              >
                ›
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="mt-2 t-meta">
        <span className="font-medium">Next: </span>
        <span className="dim">{next}</span>
      </p>
    </nav>
  );
}
