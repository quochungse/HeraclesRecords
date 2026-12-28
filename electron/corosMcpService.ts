import type { BrowserWindow } from "electron";
import { corosMcpUrl, isCorosMcpUrl } from "./corosMcpRegions";
import { takeCorosSignIn, type CorosSignIn } from "./corosSignInHandoff";
import {
  callMcpTool,
  connectMcpServer,
  disconnectMcpServer,
  ensureMcpServerConnected,
  getMcpServerCachedTools,
  getMcpServerStatus,
  getMcpServerTools
} from "./mcpClientManager";
import { deleteSettings, getSetting, setSetting } from "./database";
import { getMcpServer } from "./mcpServersStore";
import { prefixToolName } from "./mcpToolNames";
import type {
  CorosMcpAccount,
  CorosMcpStatus,
  CorosMcpTool,
  McpAvailability,
  McpServerStatus
} from "./types";
import { ScreenError, screenKeyOf } from "./screenText";

// Back-compat shim: COROS is now the built-in "coros" entry of the generic MCP
// registry (electron/mcpClientManager.ts). These wrappers keep the original
// signatures so sleepDataService, dailyHealthDataService, and the chatMcp:*
// IPC handlers keep working unchanged.

const COROS = "coros";

// COROS user ids. The owner is whose health data this machine reads and has
// cached; it outlives the authorization, since the cached days do too.
const OWNER_SETTING = "corosMcp.account";
// Who closed COROS's page, or disconnected the server: signing in again must
// not ask them each time. Signing out or connecting forgets it.
const SKIPPED_SETTING = "corosMcp.signInSkipped";

// main.ts hands in the Training Hub account, so this module (which the sleep
// and health services import) stays free of trainingHubService.
let corosAccount: () => CorosMcpAccount = () => ({});

/** Supplies the COROS account the app is signed in with. */
export function setCorosMcpAccountSource(source: () => CorosMcpAccount): void {
  corosAccount = source;
}

/**
 * Connects a registered server. A COROS MCP server signs in with the account
 * the app already knows: its email is filled in on COROS's sign-in page, and
 * the built-in server moves to the account's regional endpoint before it is
 * first authorized — an EU account used to need an mcpeu server added by hand.
 * COROS's sign-in form takes the plaintext password, which is never stored, so
 * it is asked for there unless `signIn` carries the one just typed in the app.
 */
export async function connectMcpServerWithCorosAccount(
  id: string,
  interactive = true,
  parentWindow: BrowserWindow | null = null,
  signIn?: CorosSignIn
): Promise<McpServerStatus> {
  const server = getMcpServer(id);
  if (!interactive || !server || !isCorosMcpUrl(server.url)) {
    return connectMcpServer(id, interactive, parentWindow);
  }
  const account = readCorosAccount();
  const status = await connectMcpServer(id, interactive, parentWindow, {
    loginHint: signIn?.email ?? account.email,
    loginPassword: signIn?.password,
    preferredUrl:
      server.builtin && account.region ? corosMcpUrl(account.region) : undefined
  });
  if (id === COROS) {
    deleteSettings([SKIPPED_SETTING]);
    if (account.userId) setSetting(OWNER_SETTING, account.userId);
    else deleteSettings([OWNER_SETTING]);
  }
  return status;
}

/**
 * Lets go of an authorization that belongs to another COROS account than the
 * one now signed in, or one athlete's nights are drawn beside another's
 * sessions. True when it did: what is cached from it has to go too. Runs at
 * start-up and after every sign-in, before anything reads health data.
 */
export async function matchCorosMcpToAccount(): Promise<boolean> {
  const { userId } = readCorosAccount();
  if (!userId) return false;
  const owner = getSetting(OWNER_SETTING);
  if (owner === userId) return false;
  if (!owner) {
    // Authorized before owners were recorded: this account's, as far as anyone knows.
    if (getMcpServerStatus(COROS)?.authenticated) setSetting(OWNER_SETTING, userId);
    return false;
  }
  await releaseCorosMcp();
  return true;
}

/** Signing out of COROS ends both halves of the sign-in. */
export async function releaseCorosMcp(): Promise<void> {
  deleteSettings([OWNER_SETTING, SKIPPED_SETTING]);
  await disconnectMcpServer(COROS);
}

/** The athlete does not want the server now; see SKIPPED_SETTING. */
export function skipCorosMcpAfterSignIn(): void {
  const { userId } = readCorosAccount();
  if (userId) setSetting(SKIPPED_SETTING, userId);
}

/**
 * The second half of signing in to COROS: opens COROS's authorization page for
 * the built-in MCP server, filled in with the login that just went through.
 * True only when this connected it. A server the athlete turned off or skipped,
 * or one already authorized (even if it does not answer now), opens nothing, and
 * closing the page is a way to skip it, not a failure.
 */
export async function connectCorosMcpAfterSignIn(
  parentWindow: BrowserWindow | null
): Promise<boolean> {
  // Taken first, so that no way out of here leaves the password held.
  const signIn = takeCorosSignIn();
  // Reconnecting a saved account promises that no password is needed, and only
  // its digest is kept: a page asking for one is not opened then.
  if (!signIn) return false;
  const server = getMcpServer(COROS);
  if (!server?.enabled || server.authType !== "oauth") return false;
  const skippedBy = getSetting(SKIPPED_SETTING);
  if (skippedBy && skippedBy === readCorosAccount().userId) return false;
  // The silent try is what finds out that stored tokens are no longer accepted.
  if (await ensureMcpServerConnected(COROS)) return false;
  if (getMcpServerStatus(COROS)?.authenticated) return false;
  try {
    await connectMcpServerWithCorosAccount(COROS, true, parentWindow, signIn);
    return true;
  } catch (error) {
    const key = screenKeyOf(error)?.key;
    if (key === "main.mcp.windowClosed") skipCorosMcpAfterSignIn();
    else if (key !== "main.mcp.cancelled") throw error;
    return false;
  }
}

function readCorosAccount(): CorosMcpAccount {
  try {
    return corosAccount();
  } catch {
    // Without the account the connection still works; the athlete types it in.
    return {};
  }
}

/**
 * Whether COROS data can be served — an open client *or* the means to open one.
 *
 * Not `status.connected` alone: that is `rt.client !== null`, false for the
 * whole of every launch until something calls `ensureCorosMcpConnected()`, so a
 * surface reading it would tell every cold start to connect a server whose
 * tokens are sitting right there. A token COROS has since rejected shows up
 * only when something tries, which is why an attempt overwrites this.
 */
export function isCorosMcpUsable(): boolean {
  const status = getMcpServerStatus(COROS);
  if (!status?.enabled) {
    return false;
  }

  return status.connected || status.authenticated;
}

/**
 * Which of the two failures a caller is looking at, once an attempt has come
 * back empty-handed.
 *
 * A server that is enabled and holds credentials was *meant* to work: it did
 * not answer this time, which is `"unreachable"` and needs no trip to Settings.
 * Anything else — no entry, disabled, never authorized — is `"disconnected"`,
 * and connecting it is the whole of the fix. Collapsing the two onto one
 * boolean sent every failed fetch to the same "please connect it" copy, on a
 * screen where the server was plainly connected.
 */
export function corosMcpFailureState(): Exclude<McpAvailability, "ready"> {
  const status = getMcpServerStatus(COROS);
  if (!status?.enabled || !status.authenticated) {
    return "disconnected";
  }
  return "unreachable";
}

/**
 * The same question as `isCorosMcpUsable`, answered so that a caller passing it
 * straight into a payload does not have to re-derive *why* it is unusable.
 */
export function corosMcpAvailability(): McpAvailability {
  return isCorosMcpUsable() ? "ready" : corosMcpFailureState();
}

export function getCorosMcpStatus(): CorosMcpStatus {
  const status = getMcpServerStatus(COROS);
  return {
    connected: status?.connected ?? false,
    authorized: status?.authenticated ?? false,
    tools: getMcpServerCachedTools(COROS),
    asksAfterSignIn: Boolean(
      status?.enabled && !status.authenticated && !getSetting(SKIPPED_SETTING)
    )
  };
}

export async function connectCorosMcp(
  mainWindow?: BrowserWindow | null,
  interactive = true
): Promise<CorosMcpStatus> {
  await connectMcpServerWithCorosAccount(COROS, interactive, mainWindow ?? null);
  return getCorosMcpStatus();
}

export async function ensureCorosMcpConnected(): Promise<boolean> {
  return ensureMcpServerConnected(COROS);
}

export async function disconnectCorosMcp(): Promise<CorosMcpStatus> {
  await disconnectMcpServer(COROS);
  return getCorosMcpStatus();
}

export async function listCorosMcpTools(): Promise<CorosMcpTool[]> {
  if (!getMcpServerStatus(COROS)?.connected) {
    throw new ScreenError("main.coros.mcpNotConnected");
  }
  return getMcpServerTools(COROS);
}

export function getCorosMcpTools(): CorosMcpTool[] {
  return getMcpServerCachedTools(COROS);
}

/**
 * The COROS tool list, asked of the server again only when the list held
 * lacks what the caller needs. It is read on every connect, and a
 * `tools/list` is ~185 KB since the server grew to 34 tools — which every
 * sleep fill, daily-health read and night series used to pay, three times on
 * one visit to the Sleep screen.
 */
export async function corosMcpToolsHaving(
  has: (tools: CorosMcpTool[]) => boolean
): Promise<CorosMcpTool[]> {
  const cached = getCorosMcpTools();
  if (has(cached)) {
    return cached;
  }
  try {
    return await listCorosMcpTools();
  } catch {
    return cached;
  }
}

export async function callCorosMcpTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  return callMcpTool(prefixToolName(COROS, name), args);
}
