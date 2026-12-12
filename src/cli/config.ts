import { homedir } from "node:os";
import { join } from "node:path";
import type { ConfigPaths } from "../core/types.ts";

/**
 * CLI-only configuration paths. Kept out of `src/constants.ts` so the shared
 * constants module stays free of `node:*` imports and can be bundled for the
 * browser.
 */
export function configPaths(home: string = homedir()): ConfigPaths {
  const directory = join(home, ".repo-freshness-checker");
  return {
    directory,
    token: join(directory, "token"),
  };
}

export const DEFAULT_CONFIG_PATHS = configPaths();
