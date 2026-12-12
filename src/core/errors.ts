/** Human-readable text for a thrown value. */
export function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (typeof error === "number" || typeof error === "boolean")
    return `${error}`;
  const value: unknown = error;
  try {
    return (value as { message: string }).message ?? "unknown error";
  } catch {
    return "unknown error";
  }
}

/** The kind of failure behind one unreachable repository, for grouping. */
export type ErrorGroup =
  "not-found" | "forbidden" | "rate-limited" | "network" | "other";

/** Group a repository error message by what the user can act on. */
export function errorGroup(message: string): ErrorGroup {
  if (/not found|deleted|private/i.test(message)) return "not-found";
  if (/forbidden|not accessible|permission/i.test(message)) return "forbidden";
  if (/rate/i.test(message)) return "rate-limited";
  if (/timeout|timed out|connection|cannot reach|network/i.test(message))
    return "network";
  return "other";
}
