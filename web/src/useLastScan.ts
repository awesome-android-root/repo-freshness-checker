import { useMemo } from "preact/hooks";
import { loadLastScan, type LastScan } from "./lastScan.ts";

/** Read the restored run once per mount; the value never changes underneath. */
export const useLastScan = (): LastScan | null => useMemo(loadLastScan, []);
