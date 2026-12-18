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
import { dayDate, dayKeyOf, shiftDay } from "./stressHeartParser";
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
/**
 * A night asked for that came back with nothing to keep (last night not synced
 * yet, a page that left it out) is not asked again for this long, unless
 * refreshed: Overview, the widgets and the Sleep screen each read last night,
 * and would otherwise ask COROS every time one of them looks.
 */
export const UNANSWERED_RETRY_MS = 5 * 60 * 1000;
export const STAGES_RETENTION_DAYS = 400;
/** The wake-up days one page of `querySleepStages` holds. */
export const STAGES_PAGE_DAYS = 7;

interface Entry {
  periods: SleepStagePeriod[];
  fetchedAt: number;
}

const memory = new Map<string, Entry>();
/** When a night was last asked of COROS and came back with nothing kept. */
const unanswered = new Map<string, number>();
/** A night being asked of COROS: a second reader waits for the same answer. */
const asking = new Map<string, Promise<SleepNightStages>>();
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

function todayKey(now: number): string {
  return dayKeyOf(new Date(now));
}

/** Read once its wake-up day was over: what COROS said then is final. */
function readAfterItsDay(day: string, fetchedAt: number): boolean {
  return fetchedAt >= dayDate(shiftDay(day, 1)).getTime();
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
  const askedAt = unanswered.get(happenDay);
  if (
    request.refresh !== true &&
    ((cached && (readAfterItsDay(happenDay, cached.fetchedAt) || now - cached.fetchedAt < UNSETTLED_STAGES_TTL_MS)) ||
      (askedAt !== undefined && now - askedAt < UNANSWERED_RETRY_MS))
  ) {
    return answer("cache", deps.mcpState());
  }

  const inFlight = asking.get(happenDay);
  if (inFlight) return inFlight;
  const asked = askCoros(happenDay, now, settled, answer, deps).finally(() => asking.delete(happenDay));
  asking.set(happenDay, asked);
  return asked;
}

async function askCoros(
  happenDay: string,
  now: number,
  settled: (day: string) => boolean,
  answer: (source: "cache" | "network", mcpState: McpAvailability, error?: string) => SleepNightStages,
  deps: SleepStagesDeps
): Promise<SleepNightStages> {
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
  let stated = false;
  for (const { happenDay: day, periods } of parseSleepStages(response)) {
    if (day < startDate || day > happenDay) continue;
    if (day === happenDay) stated = true;
    // Nothing for last night may be a sync still to come: asked again, not kept.
    if (periods.length === 0 && !settled(day)) continue;
    // Nor does "not available" now undo stages kept before: they outlive COROS's own.
    if (periods.length === 0 && (memory.get(day)?.periods.length ?? 0) > 0) continue;
    memory.set(day, { periods, fetchedAt: now });
    unanswered.delete(day);
    rows.push({ day, payload: JSON.stringify(periods), fetched_at: now });
  }
  deps.writeCache(rows);
  if (memory.get(happenDay)?.fetchedAt !== now) unanswered.set(happenDay, now);
  return stated
    ? answer("network", "ready")
    : answer("network", "ready", `${STAGES_TOOL}: no word of ${happenDay} in COROS's answer`);
}

/** Signing out of COROS: the nights belong to the account that left. */
export function clearSleepStagesCache(): void {
  memory.clear();
  unanswered.clear();
  asking.clear();
  hydrated = false;
}
