/** Bound the initial DOM cost for large scans without limiting exports or filters. */
export const PAGE_SIZE = 100;

export function visibleCount(total: number, pages: number): number {
  return Math.min(total, Math.max(1, pages) * PAGE_SIZE);
}
