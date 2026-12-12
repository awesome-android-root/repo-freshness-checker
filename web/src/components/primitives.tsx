import type { ReactNode } from "react";
import type { StatusKey } from "../../../src/core/types.ts";
import { STATUS_TONE } from "../lib/presentation.ts";

export function Panel({
  step,
  title,
  actions,
  children,
  className = "",
}: {
  step?: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`} aria-label={title}>
      <header className="panel-head">
        {step ? <span className="panel-step">{step}</span> : null}
        <h2 className="panel-title">{title}</h2>
        {actions ? (
          <div className="ml-auto flex items-center gap-2">{actions}</div>
        ) : null}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}

export function StatusBadge({ status }: { status: StatusKey }) {
  const tone = STATUS_TONE[status];
  return (
    <span className="badge" style={{ color: tone.color }}>
      <span className="dot" aria-hidden="true" />
      {tone.label}
    </span>
  );
}

export function UnreachableBadge() {
  return (
    <span className="badge" style={{ color: "var(--danger)" }}>
      <span className="dot" aria-hidden="true" />
      Unreachable
    </span>
  );
}

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "warn" | "error";
  children: ReactNode;
}) {
  const color =
    tone === "error"
      ? "var(--danger)"
      : tone === "warn"
        ? "var(--warn)"
        : "var(--ink-dim)";
  return (
    <div
      role={tone === "info" ? undefined : "alert"}
      className="rounded border px-3 py-2 text-[13px]"
      style={{
        borderColor: `color-mix(in srgb, ${color} 35%, var(--line))`,
        background: `color-mix(in srgb, ${color} 7%, var(--surface))`,
        color: tone === "info" ? "var(--ink-dim)" : color,
      }}
    >
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p
      className="px-1 py-6 text-center text-[13px]"
      style={{ color: "var(--ink-faint)" }}
    >
      {children}
    </p>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ReadonlyArray<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex overflow-hidden rounded border"
      style={{ borderColor: "var(--line-strong)" }}
    >
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className="inline-flex h-7 items-center gap-1.5 px-2.5 text-[12px] font-medium"
            style={{
              background: active ? "var(--raised)" : "transparent",
              color: active ? "var(--ink)" : "var(--ink-dim)",
              borderLeft: index === 0 ? undefined : "1px solid var(--line)",
            }}
          >
            {option.label}
            {option.count !== undefined ? (
              <span
                className="mono text-[11px]"
                style={{ color: "var(--ink-faint)" }}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
