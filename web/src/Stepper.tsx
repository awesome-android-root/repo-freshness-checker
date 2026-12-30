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
    <nav aria-label="Workflow" className="panel workflow">
      <ol className="workflow-list">
        {stages.map((stage, index) => (
          <li
            key={stage.id}
            className="workflow-step"
            aria-current={stage.state === "current" ? "step" : undefined}
            data-state={stage.state}
          >
            <span className="step-number" aria-hidden="true">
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
              <span className="step-divider" aria-hidden="true">
                ›
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      <p className="workflow-next">
        <span className="font-medium">Next: </span>
        <span className="dim">{next}</span>
      </p>
    </nav>
  );
}
