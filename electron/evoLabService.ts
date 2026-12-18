import {
  callCorosMcpTool,
  corosMcpToolsHaving,
  ensureCorosMcpConnected,
  getCorosMcpTools
} from "./corosMcpService";

/**
 * COROS's recovery percentage day by day, from COROS MCP's `queryEvoLab`
 * (`section: "recovery"` with `days`, added 2026-12-17). Training Hub's
 * dashboard carries only today's figure; this is the only history of it.
 * Captured live on 2026-12-18:
 *
 *   Recovery — 2026-12-05 to 2026-12-18
 *   2026-12-18: 95 %
 *   2026-12-17: 82 %
 *
 * COROS takes at most 366 days ("Date range must not exceed 366 days."). A
 * read is held for `RECOVERY_TTL_MS`: today's figure moves with every sync.
 */

const EVOLAB_TOOL = "queryEvoLab";

/** The longest history COROS answers in one request. */
export const RECOVERY_MAX_DAYS = 366;

export const RECOVERY_TTL_MS = 10 * 60 * 1000;

/** Each day's recovery percentage, keyed `YYYYMMDD`. */
export function parseRecoveryHistory(response: string): Map<string, number> {
  const out = new Map<string, number>();
  let text = response.trim();
  if (text.startsWith('"')) {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (typeof parsed === "string") text = parsed;
    } catch {
      // Not JSON: read as it came.
    }
  }
  for (const match of text.matchAll(/^\s*(\d{4})-(\d{2})-(\d{2})\s*:\s*(\d+(?:\.\d+)?)\s*%/gm)) {
    const value = Number(match[4]);
    if (Number.isFinite(value) && value >= 0 && value <= 100) {
      out.set(`${match[1]}${match[2]}${match[3]}`, Math.round(value));
    }
  }
  return out;
}

export interface EvoLabDeps {
  now: () => number;
  ensureConnected: () => Promise<boolean>;
  offered: () => Promise<boolean>;
  callTool: (name: string, args: Record<string, unknown>) => Promise<string>;
}

function createDefaultDeps(): EvoLabDeps {
  return {
    now: () => Date.now(),
    ensureConnected: ensureCorosMcpConnected,
    offered: async () => {
      await corosMcpToolsHaving((tools) => tools.some((tool) => tool.name === EVOLAB_TOOL));
      return getCorosMcpTools().some((tool) => tool.name === EVOLAB_TOOL);
    },
    callTool: callCorosMcpTool
  };
}

let held: { days: number; at: number; value: Map<string, number> } | undefined;

/**
 * The last `days` days' recovery, newest included. Empty when COROS MCP is not
 * connected or does not offer the tool: this is an addition to what a reader
 * shows, never what it waits on.
 */
export async function getRecoveryHistory(
  days: number,
  deps: EvoLabDeps = createDefaultDeps()
): Promise<Map<string, number>> {
  const span = Math.max(1, Math.min(RECOVERY_MAX_DAYS, Math.round(days)));
  const now = deps.now();
  if (held && held.days >= span && now - held.at < RECOVERY_TTL_MS) {
    return held.value;
  }
  if (!(await deps.ensureConnected()) || !(await deps.offered())) {
    return new Map();
  }
  const value = parseRecoveryHistory(await deps.callTool(EVOLAB_TOOL, { section: "recovery", days: span }));
  held = { days: span, at: now, value };
  return value;
}

/** Signing out of COROS: the held history belongs to the account that left. */
export function clearRecoveryHistory(): void {
  held = undefined;
}
