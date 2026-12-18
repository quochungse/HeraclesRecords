import {
  callCorosMcpTool,
  corosMcpAvailability,
  corosMcpFailureState,
  corosMcpToolsHaving,
  ensureCorosMcpConnected,
  getCorosMcpTools
} from "./corosMcpService";
import {
  listSleepNightStages,
  pruneSleepNightStages,
  upsertSleepNightStages,
  type StressDayRow
} from "./database";
import { parseSleepStages } from "./sleepStagesParser";
import type { McpAvailability, SleepNightStages, SleepStagePeriod } from "./types";

/**
 * A night's sleep stages, interval by interval — the hypnogram COROS's own app
 * draws (`querySleepStages`, COROS MCP of 2026-12-17). Filed by wake-up day,
 * as every night is. COROS keeps them for months (2026-08-01 answered on
 * 2026-12-18), so unlike the HRV and stress series an old night has them too.
 *
 * A page holds seven wake-up days and costs about as much as one, so a night
 * asked for brings the six before it along: walking back through the list asks
 * COROS once a week. A night over (its wake-up day past) never changes and is
 * kept; last night is good for `UNSETTLED_STAGES_TTL_MS`, as its series is.
 */

const STAGES_TOOL = "querySleepStages";

export const UNSETTLED_STAGES_TTL_MS = 30 * 60 * 1000;
export const STAGES_RETENTION_DAYS = 400;
/** The wake-up days one page of `querySleepStages` holds. */
export const STAGES_PAGE_DAYS = 7;

interface Entry {
  periods: SleepStagePeriod[];
  fetchedAt: number;
}

const memory = new Map<string, Entry>();
let hydrated = false;

export interface SleepStagesDeps {
  now: () => number;
  ensureConnected: () => Promise<boolean>;
  listTools: () => Promise<void>;
  toolNames: () => string[];
  callTool: (name: string, args: Record<string, unknown>) => Promise<string>;
  readCache: () => StressDayRow[];
  writeCache: (rows: StressDayRow[]) => void;
  pruneCache: (beforeDay: string) => void;
  mcpState: () => McpAvailability;
  failureState: () => Exclude<McpAvailability, "ready">;
}

export function createDefaultSleepStagesDeps(): SleepStagesDeps {
  return {
    now: () => Date.now(),
    ensureConnected: ensureCorosMcpConnected,
    listTools: async () => {
      await corosMcpToolsHaving((tools) => tools.some((tool) => tool.name === STAGES_TOOL));
    },
    toolNames: () => getCorosMcpTools().map((tool) => tool.name),
    callTool: callCorosMcpTool,
    readCache: listSleepNightStages,
    writeCache: upsertSleepNightStages,
    pruneCache: pruneSleepNightStages,
    mcpState: corosMcpAvailability,
    failureState: corosMcpFailureState
  };
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
}

function todayKey(now: number): string {
  return dayKey(new Date(now));
}

function shiftDay(day: string, offset: number): string {
  const date = new Date(Number(day.slice(0, 4)), Number(day.slice(4, 6)) - 1, Number(day.slice(6, 8)));
  date.setDate(date.getDate() + offset);
  return dayKey(date);
}

function hydrate(deps: SleepStagesDeps, now: number): void {
  if (hydrated) return;
  deps.pruneCache(shiftDay(todayKey(now), -STAGES_RETENTION_DAYS));
  for (const row of deps.readCache()) {
    try {
      const periods = JSON.parse(row.payload) as SleepStagePeriod[];
      if (Array.isArray(periods)) memory.set(row.day, { periods, fetchedAt: row.fetched_at });
    } catch {
      // Unreadable row: fetched again when asked for.
    }
  }
  hydrated = true;
}

export interface SleepStagesRequest {
  happenDay: string;
  refresh?: boolean;
}

export async function getSleepNightStages(
  request: SleepStagesRequest,
  deps: SleepStagesDeps = createDefaultSleepStagesDeps()
): Promise<SleepNightStages> {
  const { happenDay } = request;
  const now = deps.now();
  hydrate(deps, now);

  const today = todayKey(now);
  const settled = (day: string) => day < today;
  const answer = (source: "cache" | "network", mcpState: McpAvailability, error?: string): SleepNightStages => {
    const entry = memory.get(happenDay);
    return {
      happenDay,
      periods: entry?.periods ?? [],
      fetchedAt: entry?.fetchedAt,
      source,
      mcpState,
      ...(error ? { error } : {})
    };
  };

  if (!/^\d{8}$/.test(happenDay)) {
    return { happenDay, periods: [], source: "cache", mcpState: deps.mcpState(), error: "A night is written YYYYMMDD." };
  }

  const cached = memory.get(happenDay);
  if (
    cached &&
    request.refresh !== true &&
    (settled(happenDay) || now - cached.fetchedAt < UNSETTLED_STAGES_TTL_MS)
  ) {
    return answer("cache", deps.mcpState());
  }

  if (!(await deps.ensureConnected())) {
    return answer("cache", deps.failureState());
  }
  await deps.listTools();
  if (!deps.toolNames().includes(STAGES_TOOL)) {
    return answer("cache", "ready", `${STAGES_TOOL}: not offered by the COROS MCP server`);
  }

  const startDate = shiftDay(happenDay, -(STAGES_PAGE_DAYS - 1));
  let response: string;
  try {
    response = await deps.callTool(STAGES_TOOL, { startDate, endDate: happenDay });
  } catch (caught) {
    return answer("cache", "ready", `${STAGES_TOOL}: ${caught instanceof Error ? caught.message : String(caught)}`);
  }

  // Only the days the page states, with stages or "not available": a page may
  // hold fewer than it was asked for (the rest behind its cursor), and an answer
  // in words the parser does not know states none. A day it leaves out is not
  // known to be empty, so nothing is kept for it and it is asked for again.
  const rows: StressDayRow[] = [];
  for (const { happenDay: day, periods } of parseSleepStages(response)) {
    if (day < startDate || day > happenDay) continue;
    // Nothing for last night may be a sync still to come: asked again, not kept.
    if (periods.length === 0 && !settled(day)) continue;
    memory.set(day, { periods, fetchedAt: now });
    rows.push({ day, payload: JSON.stringify(periods), fetched_at: now });
  }
  deps.writeCache(rows);
  return answer("network", "ready");
}

/** Signing out of COROS: the nights belong to the account that left. */
export function clearSleepStagesCache(): void {
  memory.clear();
  hydrated = false;
}
