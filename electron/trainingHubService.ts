import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import {
  POUNDS_PER_KILOGRAM,
  elevationUnit,
  formatDistanceValue,
  formatPaceValue,
  formatSpeedValue,
  formatWeightValue,
  metersToElevation,
  normalizeUnitSystem
} from "./unitSystem.js";
import {
  corosSportName,
  enrichActivitiesWithSportNames,
  isIndoorSportType,
  mergeSportTypeEntries
} from "./corosSportTypes";
import {
  activityDetailFingerprint,
  readCachedActivityDetail,
  writeCachedActivityDetail
} from "./activityDetailCache";
import {
  ACTIVITY_SUMMARY_VERSION,
  HEART_RATE_SUMMARY_VERSION,
  RECORDS_SUMMARY_VERSION,
  summarizeActivityDetail
} from "./activityMetrics";
import { INTENSITY_SUMMARY_VERSION, sportHasTrainingBenefit } from "./sessionIntensity";
import { PERFORMANCE_SUMMARY_VERSION, sportHasRunPerformance } from "./runPerformance";
import { SWIM_SUMMARY_VERSION, isSwimSportType, parseSwimDetail, swimLaps } from "./swimDetail";
import { CLIMB_SUMMARY_VERSION, isClimbSportType, parseClimbDetail } from "./climbDetail";
import {
  countStrengthActivitiesMissingDetail,
  countTrainingActivitiesMissingFeelType,
  countTrainingActivitiesSince,
  deleteSettings,
  getActivityDetailSummaries,
  getSetting,
  getStoredTrainingActivities,
  getStoredTrainingActivity,
  listStoredStrengthSessions,
  listStrengthActivitiesMissingDetail,
  listTrainingActivitiesMissingFeelType,
  listTrainingActivityRpeInputs,
  recordBodyWeight,
  setSetting,
  setTrainingActivityFeelType,
  upsertActivityDetailSummary,
  upsertStrengthSessionDetail,
  upsertTrainingActivities
} from "./database";
import { dayKey } from "./chatDayKeys";
import { getSecretSetting, setSecretSetting } from "./secretSettings";
import { annotateDiagnosticRequest } from "./diagnosticsLog";
import { simplifyRoute } from "./routeSimplification";
import { buildRpeDistribution, dailyRpeLoad } from "./rpeLoad";
import type {
  ActivityDetailSummary,
  ActivityDetailSummarySync,
  CorosProfile,
  CorosProfilePatch,
  CorosProfileRange,
  CorosProfileSnapshot,
  CorosProfileThresholds,
  CorosProfileZone,
  CorosProfileZoneFamily,
  StrengthHistory,
  TrainingHubActivity,
  TrainingHubActivityDetail,
  TrainingHubActivityDynamics,
  TrainingHubActivityEffect,
  TrainingHubActivityWeather,
  TrainingHubActivityZoneBucket,
  TrainingHubActivityFileType,
  TrainingHubActivityLap,
  TrainingHubActivityPause,
  TrainingHubLapPhase,
  TrainingHubExportFormat,
  TrainingHubActivityTrack,
  TrainingHubTrackPoint,
  TrainingHubAnalytics,
  TrainingHubDailyMetric,
  TrainingHubDailyMetrics,
  TrainingHubRacePredictor,
  TrainingHubRaceScore,
  TrainingHubSportStatistic,
  TrainingHubSportType,
  TrainingHubDashboard,
  TrainingHubPersonalRecord,
  TrainingHubPersonalRecordGroup,
  TrainingHubSleepHrvReading,
  TrainingHubSleepHrvSummary,
  TrainingHubStatus,
  TrainingHubLoginResult,
  TrainingHubThresholdZone,
  TrainingHubUpcomingWorkout,
  TrainingHubScheduledExercise,
  TrainingHubActivitySeriesPoint,
  TrainingHubZoneDistributionEntry,
  TrainingHubZoneDistributions,
  UploadPlanResult,
  UploadPlanResultEntry,
  CorosTrainingPlanDraftInput,
  PlanWorkoutEntryInput,
  DeleteWorkoutResult,
  TrainingHubScheduledWorkoutEntry,
  TrainingHubLibraryWorkout,
  RunWorkoutEditorDraft,
  WorkoutEditPreview,
  WorkoutEditRef,
  WorkoutEditSaveResult,
  WorkoutEditorContext,
  WorkoutEditorDocument,
  WorkoutExerciseOption,
  UnitSystem,
  WorkoutSport
} from "./types";
import {
  applyWorkoutCalculation,
  buildWorkoutPayloadFromEntry,
  isTrainingKind,
  resetProgramForCreate,
  validatePlanDraft,
  type CorosWorkoutCalculation,
  type CorosTrainingPlanDraft,
  type PlanWorkoutEntry
} from "./corosWorkoutBuilder";
import {
  corosProgramToWorkoutDraft,
  parseWorkoutEditorContext,
  runWorkoutEditPreview,
  runWorkoutEditWrite,
  workoutDraftsMatch,
  workoutDraftToCorosProgram,
  workoutEditRevision,
  type WorkoutEditSource
} from "./corosWorkoutEditor";
import {
  catalogIndex,
  libraryProgramForCalendar,
  withProgramIdentity,
  type CorosExerciseCatalog
} from "./corosExerciseCatalog";
import { corosExerciseDescription, corosText, hasCorosLocaleTable, loadCorosLocale } from "./corosLocale";
import { corosExerciseName } from "./corosExerciseNames";
import { COROS_NAME_MAX_BYTES, assertCorosTextLimit, corosCopyName } from "./corosTextLimits";
import {
  WORKOUT_SPORT_CAPABILITIES,
  decodeCorosIntensity,
  resolveWorkoutExerciseName,
  workoutExerciseId,
  workoutExerciseName,
  workoutExerciseOption,
  workoutSportFromType
} from "./workoutCapabilities";
import {
  searchWorkoutExerciseCatalog,
  type WorkoutExerciseSearchInput,
  type WorkoutExerciseSearchResult
} from "./exerciseCatalogSearch";
import { TRAINING_HUB_EXPORT_FORMATS } from "./types";
import { signRequest, sha256Hex } from "./awsSigV4";
import { createStoreZip } from "./zipStore";
import {
  regionFromBaseUrl,
  stsRequestUrl,
  decodeStsCredentials
} from "./corosUploadConfig";
import { parseStrengthDetail } from "./strengthDetail";
import { strengthProgramFromSchedule } from "./strengthExerciseMetadata";
import { parseSessionSets } from "./sessionSets";
import { corosProgramFigures, corosProgramStated, type FigureMark } from "./workoutFigures";
import {
  formatSwimPace,
  readsMovement,
  readsSpeed,
  type ActivityReading
} from "./activityReading";
import {
  clearStoredCorosCredentials,
  getStoredCorosCredentials,
  hashCorosPassword,
  storeCorosCredentials
} from "./corosCredentialStore";
import { ScreenError, withScreenKey, type ScreenKey } from "./screenText";

interface LoginResult {
  loginData: TrainingHubLoginData;
  loginBaseUrl: string;
}

const GLOBAL_BASE_URL = "https://teamapi.coros.com";
const RESULT_SUCCESS = "0000";
// Every code COROS answers a request with when the access token it carries is
// not the live one for that account. `1019` is what a token that has been
// killed by a sign-in elsewhere comes back as; it belongs here rather than
// being left to the "access token is invalid" message check below, which is
// English text COROS is free to change or localize.
const AUTH_ERROR_CODES = new Set(["0101", "0102", "1006", "1019"]);

// Thrown by the non-interactive login path when COROS answers the password
// step with a 2FA challenge instead of a token. A sentinel rather than a
// message because callers branch on it: an automatic login cannot ask for an
// emailed code, so it has to tell that apart from a wrong password.
const TWO_FACTOR_REQUIRED_CODE = "COROS_TWO_FACTOR_REQUIRED";

// Email verification code for the 2FA login challenge: codeType 20, 6 digits.
const TWO_FACTOR_CODE_TYPE = 20;
const TWO_FACTOR_CODE_LENGTH = 2;
const COROS_LOGIN_LANGUAGE = "en-US";

// The `regionId` a login answers with, as the production Training Hub
// (training.coros.com) numbers them — taken from upstream CorosLink 0.1.31.
// The table this replaced had 2 as Europe and 3 as `teamapiap.coros.com`, a
// host that does not resolve, so an EU, China or Singapore account's 2FA code
// was asked of the wrong region.
const REGION_BASE_URLS: Record<string, string> = {
  "0": GLOBAL_BASE_URL,
  "1": GLOBAL_BASE_URL,
  "2": "https://teamcnapi.coros.com",
  "3": "https://teameuapi.coros.com",
  "4": "https://teamsgapi.coros.com",
  cn: "https://teamcnapi.coros.com",
  us: GLOBAL_BASE_URL,
  eu: "https://teameuapi.coros.com",
  sg: "https://teamsgapi.coros.com",
  global: GLOBAL_BASE_URL
};

const REGION_PROBE_URLS = [
  GLOBAL_BASE_URL,
  "https://teameuapi.coros.com",
  "https://teamcnapi.coros.com",
  "https://teamsgapi.coros.com"
];

const SETTINGS = {
  accessToken: "trainingHub.accessToken",
  userId: "trainingHub.userId",
  regionId: "trainingHub.regionId",
  baseUrl: "trainingHub.baseUrl"
};

/**
 * How long a workout the athlete is not editing may be answered from memory.
 *
 * The two things this covers — the workout library and COROS's movement
 * catalog — are read by a panel the athlete opens and closes over and over,
 * and neither changes on its own. Every write *this* app makes drops the
 * cache at the endpoint that made it, so the window only ever covers a change
 * made somewhere else: a workout built in the COROS app on the phone.
 *
 * **An hour, because COROS offers nothing cheaper than refetching.** Probed
 * against the live API on 2026-09-19: `/training/program/query` answers with
 * no `ETag`, no `Last-Modified` and no `Cache-Control`, so there is no
 * conditional request to make; it ignores a filter body (`{updateTimestamp}`
 * came back byte-identical with every row); and while each program row does
 * carry its own `version`, reading it costs the same 85 KB call the cache
 * exists to avoid — it is good for detecting a conflicting edit, which is
 * what `workoutEditRevision` hashes it for, and useless as a staleness probe.
 * A shorter window would therefore not be more correct, only more often slow.
 *
 * Nothing refetches on a timer or in the background. What closes the gap is
 * the athlete saying so — `refreshWorkoutCaches`, behind the refresh buttons
 * on the Calendar header and the Workout Library panel.
 */
const WORKOUT_CACHE_MS = 60 * 60_000;

interface TrainingHubAuthState {
  accessToken: string;
  userId: string;
  regionId: string;
  baseUrl: string;
}

interface TrainingHubApiResponse<T> {
  result?: string;
  apiCode?: string;
  message?: string;
  data?: T;
}

interface TrainingHubLoginData {
  accessToken?: string;
  userId?: string | number;
  regionId?: string | number;
  twoFactorRequired?: boolean;
  // Present instead of accessToken when the account has 2FA enabled: the ticket
  // that must be echoed back to /account/2fa/login/verify along with the code.
  loginTicket?: string;
  appKey?: string;
  account?: string;
  accountType2fa?: string | number;
}

// A login that stopped at the 2FA challenge. Held in memory between the
// password step and the code-verify step (never persisted to disk).
interface PendingTwoFactorLogin {
  /** The email the athlete typed — what is remembered for the next login. */
  loginAccount: string;
  /** COROS's own identifier for the challenge, an opaque value, not the email. */
  account: string;
  pwdHash: string;
  loginBaseUrl: string;
  loginTicket: string;
  appKey: string;
  accountType: string;
  regionId: string;
  userId?: string;
  remember: boolean;
}

// Discriminated result of the password step: either a fully-authenticated
// session, or a 2FA challenge whose pending state is stashed in `pendingTwoFactor`.
type BeginLoginOutcome =
  | { kind: "authenticated"; session: TrainingHubAuthState }
  | { kind: "twoFactor"; account: string };

let pendingTwoFactor: PendingTwoFactorLogin | null = null;

/** What the one startup login attempt did. The reasons are for the log, not
 *  for the renderer: nothing in the UI branches on them, and a failure leaves
 *  the same signed-out state a fresh install has. */
export type TrainingHubSessionRestore =
  | { restored: true; status: TrainingHubStatus }
  | {
      restored: false;
      reason:
        | "already-signed-in"
        | "no-credentials"
        | "two-factor-required"
        | "failed";
    };

interface TrainingHubAccountData {
  userId?: string | number;
  unit?: number;
  zoneData?: unknown;
  lthr?: number;
  lthrZone?: unknown[];
}

interface TrainingHubActivityListData {
  dataList?: RawTrainingHubActivity[];
}

interface RawTrainingHubActivity {
  labelId?: string;
  activityId?: string;
  name?: string;
  sportType?: number;
  sportName?: string;
  sport_name?: string;
  startTime?: number;
  endTime?: number;
  /** Seconds, start to finish. */
  totalTime?: number;
  /** Seconds, pauses excluded. Never more than `totalTime`. */
  workoutTime?: number;
  distance?: number;
  avgHr?: number;
  maxHr?: number;
  calorie?: number;
  trainingLoad?: number;
  ascent?: number;
}

interface TrainingHubDashboardData {
  summaryInfo?: Record<string, unknown>;
  sportDataSummary?: {
    count?: number;
    modelValidState?: boolean;
  };
}

interface TrainingHubSportListData {
  sportList?: RawSportType[];
  dataList?: RawSportType[];
}

interface RawSportType {
  sportType?: number;
  sportName?: string;
  name?: string;
}

interface RawDailyMetric {
  happenDay?: string | number;
  date?: string | number;
  day?: string | number;
  trainingLoad?: number;
  rhr?: number;
  avgSleepHrv?: number;
  sleepHrvBase?: number;
  tiredRateNew?: number;
  tiredRateStateNew?: number;
  trainingLoadRatio?: number;
  ati?: number;
  cti?: number;
  recomendTlMin?: number;
  recomendTlMax?: number;
  staminaLevel?: number;
  vo2max?: number;
  cycleVo2max?: number;
  distance?: number;
  totalDistance?: number;
  dis?: number;
  sportDis?: number;
  totalDis?: number;
  duration?: number;
  totalTime?: number;
  workoutTime?: number;
  sportTime?: number;
  time?: number;
}

interface RawRaceScore {
  type?: number;
  distance?: number;
  duration?: number;
  avgPace?: number;
  predictSecond?: number;
  predictTime?: number;
  time?: number;
  score?: number;
  raceType?: number | string;
  raceName?: string;
  [key: string]: unknown;
}

interface TrainingHubFileUrlData {
  fileUrl?: string;
}

/**
 * Told when the session appears or disappears behind the renderer's back.
 *
 * There are exactly two such moments, and both are somebody else's decision:
 * the start-up re-login, and a token another of the athlete's machines
 * invalidated by signing in. Every other change of session answers a click, and
 * the click already carries the new status back through its own IPC reply.
 *
 * Without this the sign-in surface keeps whatever it last read: "connected" over
 * a session that is gone and screens that quietly fail to load, or "not
 * connected" over one that was just restored, until the athlete happens to
 * change view.
 */
let sessionListener: ((status: TrainingHubStatus) => void) | null = null;

export function setTrainingHubSessionListener(
  listener: ((status: TrainingHubStatus) => void) | null
): void {
  sessionListener = listener;
}

function announceTrainingHubSession(): void {
  sessionListener?.(getTrainingHubStatus());
}

/**
 * True from the moment start-up commits to a re-login until it has an answer.
 *
 * Reported as `TrainingHubStatus.restoring` so the renderer can tell "signed
 * out, waiting for you" from "signed out for the next second or two, waiting
 * for nobody" — see the field's own note for why that distinction is load
 * bearing. Module-level because there is only ever one of these per launch.
 */
let restoringSessionAtStartup = false;

export function getTrainingHubStatus(): TrainingHubStatus {
  const auth = getStoredAuth();
  const credentials = getStoredCorosCredentials();

  return {
    authenticated: Boolean(auth),
    userId: auth?.userId,
    regionId: auth?.regionId,
    baseUrl: auth?.baseUrl,
    rememberCredentials: Boolean(credentials),
    email: credentials?.account,
    restoring: restoringSessionAtStartup
  };
}

export async function loginTrainingHub(
  email: string,
  password: string,
  remember = false
): Promise<TrainingHubLoginResult> {
  const account = email.trim();
  if (!account || !password) {
    throw new ScreenError("main.coros.enterCredentials");
  }

  const pwdHash = hashCorosPassword(password);
  const outcome = await beginTrainingHubLogin(account, pwdHash, {
    remember,
    interactive: true
  });

  if (outcome.kind === "twoFactor") {
    return {
      twoFactorRequired: true,
      status: getTrainingHubStatus(),
      email: outcome.account
    };
  }

  finalizeTrainingHubLogin(outcome.session, account, pwdHash, remember);
  return { twoFactorRequired: false, status: getTrainingHubStatus() };
}

// Complete the second half of a 2FA login by submitting the emailed code.
export async function verifyTrainingHubTwoFactor(
  code: string
): Promise<TrainingHubStatus> {
  const pending = pendingTwoFactor;
  if (!pending) {
    throw new ScreenError("main.coros.noVerification");
  }

  const trimmed = code.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    throw new ScreenError("main.coros.enterCode");
  }

  const loginData = await verifyTwoFactorCode(pending, trimmed);
  const session = await completeSessionFromLogin(
    loginData,
    pending.loginBaseUrl,
    String(loginData.regionId ?? pending.regionId),
    pending.userId
  );

  finalizeTrainingHubLogin(
    session,
    pending.loginAccount,
    pending.pwdHash,
    pending.remember
  );
  pendingTwoFactor = null;
  return getTrainingHubStatus();
}

// Re-send the emailed 2FA code for the login currently awaiting verification.
export async function resendTrainingHubTwoFactorCode(): Promise<void> {
  const pending = pendingTwoFactor;
  if (!pending) {
    throw new ScreenError("main.coros.noVerification");
  }
  await requestTwoFactorCode(
    pending.loginBaseUrl,
    pending.account,
    pending.accountType
  );
}

export function cancelTrainingHubTwoFactor(): void {
  pendingTwoFactor = null;
}

function finalizeTrainingHubLogin(
  session: TrainingHubAuthState,
  account: string,
  pwdHash: string,
  remember: boolean
): void {
  persistTrainingHubSession(session);
  if (remember) {
    storeCorosCredentials(account, pwdHash);
  } else {
    clearStoredCorosCredentials();
  }
}

/** The one place a session is written. Stays on this machine: the four keys are
 *  `device` in syncPolicy, so no backup and no oplog entry carries them. */
function persistTrainingHubSession(session: TrainingHubAuthState): void {
  setSecretSetting(SETTINGS.accessToken, session.accessToken);
  setSetting(SETTINGS.userId, session.userId);
  setSetting(SETTINGS.regionId, session.regionId);
  setSetting(SETTINGS.baseUrl, session.baseUrl);
}

// Perform the password step. Returns a completed session, or — when the account
// has 2FA enabled — stashes a pending challenge (after emailing the code, in
// interactive mode) and reports that verification is required.
async function beginTrainingHubLogin(
  account: string,
  pwdHash: string,
  options: { remember: boolean; interactive: boolean }
): Promise<BeginLoginOutcome> {
  pendingTwoFactor = null;

  const { loginData, loginBaseUrl } = await loginViaAnyBase(
    account,
    pwdHash,
    options.remember
  );
  const regionId =
    loginData.regionId === undefined ? "1" : String(loginData.regionId);
  // Any region's login endpoint can answer for an account kept in another, so
  // everything after it — the code, its check, the session — goes where the
  // account lives, as the web app does.
  const accountBaseUrl = accountRegionBaseUrl(loginData, loginBaseUrl);

  if (loginData.accessToken) {
    const session = await completeSessionFromLogin(
      loginData,
      accountBaseUrl,
      regionId
    );
    return { kind: "authenticated", session };
  }

  const loginTicket = String(loginData.loginTicket ?? "").trim();
  const appKey = String(loginData.appKey ?? "").trim();
  if (!loginTicket || !appKey) {
    throw new ScreenError("main.coros.incompleteChallenge");
  }

  if (!options.interactive) {
    throw new Error(TWO_FACTOR_REQUIRED_CODE);
  }

  const challengeAccount = String(loginData.account ?? "").trim() || account;
  const accountType = String(loginData.accountType2fa ?? "").trim() || "2";
  await requestTwoFactorCode(accountBaseUrl, challengeAccount, accountType);
  pendingTwoFactor = {
    loginAccount: account,
    account: challengeAccount,
    pwdHash,
    loginBaseUrl: accountBaseUrl,
    loginTicket,
    appKey,
    accountType,
    regionId,
    userId:
      loginData.userId === undefined
        ? undefined
        : String(loginData.userId).trim(),
    remember: options.remember
  };
  return { kind: "twoFactor", account };
}

/** Where a login's account lives: its stated region, else the host that answered. */
function accountRegionBaseUrl(
  loginData: TrainingHubLoginData,
  loginBaseUrl: string
): string {
  return REGION_BASE_URLS[String(loginData.regionId ?? "")] ?? loginBaseUrl;
}

// Turn a login/verify response that carries an accessToken into a full session
// (resolving the region base URL and user id).
async function completeSessionFromLogin(
  loginData: TrainingHubLoginData,
  loginBaseUrl: string,
  regionId: string,
  fallbackUserId = ""
): Promise<TrainingHubAuthState> {
  const accessToken = loginData.accessToken;
  if (!accessToken) {
    throw new ScreenError("main.coros.noToken");
  }

  // The id first, then the region: both probes read the athlete's own data, so
  // they want the id, and the login is where it comes from. Neither the login
  // nor the fallback having one is fatal on its own — the account read is the
  // only other source, and it needs an id to ask with — so say so here rather
  // than issuing requests that cannot come back with anything.
  let userId = String(loginData.userId ?? fallbackUserId).trim();
  if (!userId) {
    throw new ScreenError("main.coros.noUserId");
  }

  const baseUrl = await resolveTrainingHubBaseUrl(
    accessToken,
    accountRegionBaseUrl(loginData, loginBaseUrl),
    userId
  );

  const accountData = await queryTrainingHubAccount(accessToken, baseUrl, userId);
  if (accountData?.userId !== undefined) {
    userId = String(accountData.userId).trim();
  }

  return { accessToken, userId, regionId, baseUrl };
}

// Silent re-authentication path (token refresh from stored credentials). Cannot
// prompt for a 2FA code, so a 2FA challenge here surfaces as a login failure.
async function establishTrainingHubSession(
  account: string,
  pwdHash: string
): Promise<TrainingHubAuthState> {
  const outcome = await beginTrainingHubLogin(account, pwdHash, {
    remember: true,
    interactive: false
  });
  if (outcome.kind !== "authenticated") {
    throw new Error(TWO_FACTOR_REQUIRED_CODE);
  }
  return outcome.session;
}

async function loginViaAnyBase(
  account: string,
  pwdHash: string,
  remember: boolean
): Promise<LoginResult> {
  const secret = buildCorosLoginSecret(pwdHash);
  const loginTargets = REGION_PROBE_URLS.map(
    (baseUrl) => [baseUrl, `${baseUrl}/account/login`] as const
  );

  let lastError: unknown;
  let apiError: CorosPasswordLoginError | undefined;

  for (const [loginBaseUrl, loginUrl] of loginTargets) {
    try {
      const loginData = await loginAtBase(
        loginUrl,
        account,
        secret,
        remember
      );
      return { loginData, loginBaseUrl };
    } catch (error) {
      lastError = error;
      // A region that understood the request and said no ("1030, wrong
      // password") outranks a later one's 1031 or a network failure, which
      // would otherwise be the message the athlete reads.
      if (
        error instanceof CorosPasswordLoginError &&
        (!apiError || apiError.result === "1031")
      ) {
        apiError = error;
      }
    }
  }

  if (apiError) {
    throw apiError;
  }
  if (lastError instanceof Error && lastError.message) {
    throw lastError;
  }

  throw new Error(
    "COROS login failed. Check your email and password, then try again."
  );
}

// COROS's web login no longer accepts the raw MD5 digest. Instead it sends a
// bcrypt hash of that digest (p1) plus the salt used (p2); the server re-derives
// bcrypt(storedMd5, p2) and compares. Mirror that exactly.
export function buildCorosLoginSecret(
  pwdHash: string
): { p1: string; p2: string } {
  const salt = bcrypt.genSaltSync(10);
  const hash = bcrypt.hashSync(pwdHash, salt);
  return { p1: hash, p2: salt };
}

export function buildCorosPasswordLoginPayload(
  account: string,
  secret: { p1: string; p2: string },
  remember: boolean
): Record<string, string | number> {
  const payload: Record<string, string | number> = {
    account,
    accountType: 2,
    p1: secret.p1,
    p2: secret.p2
  };
  if (remember) {
    payload.rmbm = 1;
  }
  return payload;
}

export function buildCorosTwoFactorCodePayload(
  account: string,
  accountType: string
): Record<string, string | number> {
  return {
    account,
    codeType: TWO_FACTOR_CODE_TYPE,
    lengthType: TWO_FACTOR_CODE_LENGTH,
    accountType
  };
}

export function buildCorosTwoFactorVerifyPayload(
  loginTicket: string,
  appKey: string,
  code: string
): Record<string, string> {
  return { loginTicket, appKey, code };
}

export function buildCorosLoginHeaders(options?: {
  suppressApiWarning?: boolean;
}): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/plain, */*",
    YFHeader: JSON.stringify({ language: COROS_LOGIN_LANGUAGE })
  };
  if (options?.suppressApiWarning) {
    headers["X-No-Warnning"] = "1";
  }
  return headers;
}

class CorosPasswordLoginError extends Error {
  constructor(readonly result: string, message: string) {
    super(`COROS password login failed (${result || "unknown"}): ${message}`);
    this.name = "CorosPasswordLoginError";
    withScreenKey(this, "main.coros.passwordFailed", { result: result || "unknown", message });
  }
}

async function loginAtBase(
  url: string,
  account: string,
  secret: { p1: string; p2: string },
  remember: boolean
): Promise<TrainingHubLoginData> {
  const response = await fetch(url, {
    method: "POST",
    headers: buildCorosLoginHeaders(),
    body: JSON.stringify(
      buildCorosPasswordLoginPayload(account, secret, remember)
    )
  });

  if (!response.ok) {
    throw new Error(
      `COROS login request failed: ${response.status} ${response.statusText}`
    );
  }

  const payload = (await response.json()) as TrainingHubApiResponse<TrainingHubLoginData>;

  if (!isTrainingHubSuccess(payload)) {
    throw new CorosPasswordLoginError(
      getTrainingHubResultCode(payload),
      payload.message || "Unknown error."
    );
  }

  // Success may carry an accessToken (no 2FA) or a loginTicket (2FA required).
  if (!payload.data?.accessToken && !payload.data?.loginTicket) {
    throw new ScreenError("main.coros.noToken");
  }

  return payload.data;
}

// Ask COROS to email the 6-digit two-factor login code.
async function requestTwoFactorCode(
  loginBaseUrl: string,
  account: string,
  accountType: string
): Promise<void> {
  const response = await fetch(`${loginBaseUrl}/account/captcha`, {
    method: "POST",
    headers: buildCorosLoginHeaders(),
    body: JSON.stringify(buildCorosTwoFactorCodePayload(account, accountType))
  });

  if (!response.ok) {
    throw new Error(
      `COROS failed to send a verification code: ${response.status} ${response.statusText}`
    );
  }

  const payload = (await response.json()) as TrainingHubApiResponse<unknown>;
  if (!isTrainingHubSuccess(payload)) {
    throw new Error(
      `COROS could not send a verification code (${getTrainingHubResultCode(payload) || "unknown"}): ${payload.message || "Unknown error."}`
    );
  }
}

// Exchange the emailed code + login ticket for a real access token.
async function verifyTwoFactorCode(
  pending: PendingTwoFactorLogin,
  code: string
): Promise<TrainingHubLoginData> {
  const response = await fetch(
    `${pending.loginBaseUrl}/account/2fa/login/verify`,
    {
      method: "POST",
      headers: buildCorosLoginHeaders({ suppressApiWarning: true }),
      body: JSON.stringify(
        buildCorosTwoFactorVerifyPayload(
          pending.loginTicket,
          pending.appKey,
          code
        )
      )
    }
  );

  if (!response.ok) {
    throw new Error(
      `COROS verification failed: ${response.status} ${response.statusText}`
    );
  }

  const payload = (await response.json()) as TrainingHubApiResponse<TrainingHubLoginData>;
  if (!isTrainingHubSuccess(payload)) {
    throw new Error(
      `COROS verification failed (${getTrainingHubResultCode(payload) || "unknown"}): ${payload.message || "That verification code didn't work."}`
    );
  }
  if (!payload.data?.accessToken) {
    throw new ScreenError("main.coros.noAccessToken");
  }
  return payload.data;
}

/**
 * Read the account back from COROS, to normalize the id the login handed over.
 *
 * Needs the id it is confirming: `/account/query` has no "whoever this token
 * belongs to" form (`corosAccountQueryUrl`). So this cannot discover a `userId`
 * the login withheld — it can only settle the shape of one already in hand,
 * which is what the caller uses it for.
 */
async function queryTrainingHubAccount(
  accessToken: string,
  baseUrl: string,
  userId: string
): Promise<TrainingHubAccountData | null> {
  try {
    const response = await fetch(corosAccountQueryUrl(baseUrl, userId), {
      headers: buildTrainingHubHeaders(accessToken, userId)
    });

    if (!response.ok) {
      return null;
    }

    const payload =
      (await response.json()) as TrainingHubApiResponse<TrainingHubAccountData>;

    if (!isTrainingHubSuccess(payload) || !payload.data) {
      return null;
    }

    return payload.data;
  } catch {
    return null;
  }
}

// Bounds for the two editable numbers COROS does not declare in `zoneData`.
const COROS_STATURE_RANGE_CM: CorosProfileRange = { min: 50, max: 280 };
const COROS_WEIGHT_RANGE_KG: CorosProfileRange = { min: 10, max: 300 };

// `zoneData` arrives either as a nested object or as a JSON string, depending
// on the account.
function corosProfileZoneData(
  account: Record<string, unknown>
): Record<string, unknown> {
  const raw = account.zoneData;
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
}

// COROS publishes each editable threshold's bounds as a `[min, max]` pair.
function corosProfileRange(value: unknown): CorosProfileRange | undefined {
  if (!Array.isArray(value) || value.length < 2) {
    return undefined;
  }

  const min = toOptionalNumber(value[0]);
  const max = toOptionalNumber(value[1]);
  return min !== undefined && max !== undefined && min <= max
    ? { min, max }
    : undefined;
}

function corosProfileZones(raw: unknown): CorosProfileZone[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw.flatMap((entry, position) => {
    if (!entry || typeof entry !== "object") {
      return [];
    }

    const zone = entry as Record<string, unknown>;
    const ratio = toOptionalNumber(zone.ratio);
    const bpm = toOptionalNumber(zone.hr);
    const pace = toOptionalNumber(zone.pace);
    const watts = toOptionalNumber(zone.power);
    return [
      {
        index: Math.round(toOptionalNumber(zone.index) ?? position),
        ...(ratio !== undefined ? { ratio } : {}),
        ...(bpm !== undefined ? { bpm } : {}),
        ...(pace !== undefined ? { paceSecondsPerKm: pace } : {}),
        ...(watts !== undefined ? { watts } : {})
      }
    ];
  });
}

function corosProfileThresholds(
  account: Record<string, unknown>,
  zoneData: Record<string, unknown>
): CorosProfileThresholds {
  const ranges: CorosProfileThresholds["ranges"] = {};
  const addRange = (
    key: CorosProfileZoneFamily | "ftp" | "weightKg",
    value: unknown
  ): void => {
    const range = corosProfileRange(value);
    if (range) {
      ranges[key] = range;
    }
  };

  addRange("maxHr", zoneData.maxHrRange);
  addRange("restingHr", zoneData.rhrRange);
  addRange("lthr", zoneData.lthrRange);
  addRange("thresholdPace", zoneData.ltspRange);
  addRange("ftp", zoneData.ftpRange);
  addRange("weightKg", zoneData.weightMetricRange);

  const maxHr = toOptionalNumber(account.maxHr) ?? toOptionalNumber(zoneData.maxHr);
  const restingHr = toOptionalNumber(account.rhr) ?? toOptionalNumber(zoneData.rhr);
  const lthr = toOptionalNumber(zoneData.lthr) ?? toOptionalNumber(account.lthr);
  const thresholdPace = toOptionalNumber(zoneData.ltsp);
  const ftp = toOptionalNumber(zoneData.ftp);

  return {
    ...(maxHr !== undefined ? { maxHr } : {}),
    ...(restingHr !== undefined ? { restingHr } : {}),
    ...(lthr !== undefined ? { lthr } : {}),
    ...(thresholdPace !== undefined
      ? { thresholdPaceSecondsPerKm: thresholdPace }
      : {}),
    ...(ftp !== undefined ? { ftp } : {}),
    zones: {
      maxHr: corosProfileZones(zoneData.maxHrZone),
      restingHr: corosProfileZones(zoneData.rhrZone),
      lthr: corosProfileZones(zoneData.lthrZone),
      thresholdPace: corosProfileZones(zoneData.ltspZone),
      cyclePower: corosProfileZones(zoneData.cyclePowerZone)
    },
    ranges
  };
}

export function normalizeCorosProfile(
  account: Record<string, unknown>
): CorosProfile {
  const zoneData = corosProfileZoneData(account);
  const userProfile =
    account.userProfile && typeof account.userProfile === "object"
      ? (account.userProfile as Record<string, unknown>)
      : {};
  const summary =
    account.sportDataSummary && typeof account.sportDataSummary === "object"
      ? (account.sportDataSummary as Record<string, unknown>)
      : {};
  const text = (value: unknown): string | undefined =>
    typeof value === "string" && value.trim() ? value.trim() : undefined;

  const avatarUrl = text(account.headPic);
  const nickname = text(account.nickname);
  const email = text(account.email);
  const countryCode = text(account.countryCode);
  const language = text(userProfile.language);
  const birthday = toOptionalNumber(account.birthday);
  const sex = toOptionalNumber(account.sex);
  const statureCm = toOptionalNumber(account.stature);
  const weightKg = toOptionalNumber(account.weight);
  const unit = toOptionalNumber(account.unit);
  const temperatureUnit = toOptionalNumber(account.temperatureUnit);
  const hrZoneType = toOptionalNumber(account.hrZoneType);
  const maxHrUpdatedAt = text(account.maxHrUpdateTime);
  const activityCount = toOptionalNumber(summary.count);

  return {
    userId: String(account.userId ?? "").trim(),
    ...(nickname !== undefined ? { nickname } : {}),
    ...(email !== undefined ? { email } : {}),
    // Only an absolute COROS URL is worth handing the renderer; anything else
    // would just render as a broken image.
    ...(avatarUrl && avatarUrl.startsWith("https://") ? { avatarUrl } : {}),
    ...(countryCode !== undefined ? { countryCode } : {}),
    ...(language !== undefined ? { language } : {}),
    ...(birthday !== undefined ? { birthday: Math.round(birthday) } : {}),
    ...(sex !== undefined ? { sex: Math.round(sex) } : {}),
    ...(statureCm !== undefined ? { statureCm } : {}),
    ...(weightKg !== undefined ? { weightKg } : {}),
    ...(unit !== undefined ? { unit: Math.round(unit) } : {}),
    ...(temperatureUnit !== undefined
      ? { temperatureUnit: Math.round(temperatureUnit) }
      : {}),
    ...(hrZoneType !== undefined ? { hrZoneType: Math.round(hrZoneType) } : {}),
    ...(maxHrUpdatedAt !== undefined ? { maxHrUpdatedAt } : {}),
    ...(typeof account.twoFactorRequired === "boolean"
      ? { twoFactorRequired: account.twoFactorRequired }
      : {}),
    ...(activityCount !== undefined
      ? { activityCount: Math.round(activityCount) }
      : {}),
    thresholds: corosProfileThresholds(account, zoneData)
  };
}

// The COROS form field each patch key is written as. `sex` is the odd one out:
// the server reads the write as `gender` and ignores a field named `sex`.
const COROS_PROFILE_FORM_FIELDS: Record<keyof CorosProfilePatch, string> = {
  nickname: "nickname",
  birthday: "birthday",
  sex: "gender",
  statureCm: "stature",
  weightKg: "weight",
  maxHr: "maxHr",
  restingHr: "rhr",
  lthr: "lthr",
  unit: "unit",
  temperatureUnit: "temperatureUnit",
  hrZoneType: "hrZoneType"
};

/**
 * Switching heart-rate zone models is not a one-field write: COROS rebuilds
 * the zones from the model's own anchor, so the request carries that anchor
 * and the zone table with it. These are the exact fields the COROS web client
 * sends per model, `hasHrCalibrated` included.
 */
function appendHrZoneModelFields(
  fields: Map<string, string>,
  model: number,
  current: CorosProfile
): void {
  if (model !== 1 && model !== 2 && model !== 3) {
    throw new Error(
      "HR zone model must be 1 (max heart rate), 2 (heart-rate reserve) or 3 (lactate threshold)."
    );
  }

  const { thresholds } = current;
  // A value edited in the same patch wins over what the account holds today.
  const anchor = (
    field: string,
    missing: ScreenKey,
    stored: number | undefined
  ): string => {
    const patched = fields.get(field);
    if (patched !== undefined) {
      return patched;
    }
    if (stored === undefined) {
      throw new ScreenError(missing);
    }
    return String(stored);
  };
  const zoneTable = (family: CorosProfileZoneFamily, missing: ScreenKey): string => {
    const rows = thresholds.zones[family];
    if (rows.length === 0) {
      throw new ScreenError(missing);
    }
    return JSON.stringify(
      rows.map((zone) => ({ index: zone.index, ratio: zone.ratio }))
    );
  };

  fields.set(COROS_PROFILE_FORM_FIELDS.hrZoneType, String(model));

  if (model === 1) {
    fields.set("maxHr", anchor("maxHr", "main.coros.zoneNeedsMaxHr", thresholds.maxHr));
    fields.set("maxHrZone", zoneTable("maxHr", "main.coros.zonesMissingMaxHr"));
  } else if (model === 2) {
    fields.set("maxHr", anchor("maxHr", "main.coros.zoneNeedsMaxHr", thresholds.maxHr));
    fields.set("rhr", anchor("rhr", "main.coros.zoneNeedsRestingHr", thresholds.restingHr));
    fields.set("rhrZone", zoneTable("restingHr", "main.coros.zonesMissingReserve"));
  } else {
    fields.set(
      "lthr",
      anchor("lthr", "main.coros.zoneNeedsLthr", thresholds.lthr)
    );
    fields.set("lthrZone", zoneTable("lthr", "main.coros.zonesMissingLthr"));
  }

  // COROS treats a max-HR or LTHR model as a hand-calibrated one; the reserve
  // model is left alone.
  if (model === 1 || model === 3) {
    fields.set("hasHrCalibrated", "1");
  }
}

function assertCorosBirthday(value: number): number {
  const packed = Math.round(value);
  const year = Math.floor(packed / 10_000);
  const month = Math.floor(packed / 100) % 100;
  const day = packed % 100;
  const date = new Date(Date.UTC(year, month - 1, day));
  const thisYear = new Date().getUTCFullYear();

  if (
    year < 1900 ||
    year > thisYear ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new ScreenError("main.coros.birthday");
  }

  return packed;
}

function corosProfileNumberField(
  label: string,
  value: number,
  range: CorosProfileRange,
  decimals = 0
): string {
  if (!Number.isFinite(value)) {
    throw new Error(`Enter a number for ${label}.`);
  }

  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  if (rounded < range.min || rounded > range.max) {
    throw new Error(`${label} must be between ${range.min} and ${range.max}.`);
  }

  return String(rounded);
}

function corosProfileFlagField(label: string, value: number): string {
  if (value !== 0 && value !== 1) {
    throw new Error(`${label} must be 0 or 1.`);
  }

  return String(value);
}

/**
 * Turn a patch into the multipart fields COROS accepts, rejecting anything the
 * server would refuse before a request goes out. The bounds come from the
 * account's own `zoneData` ranges, so they follow whatever COROS allows.
 */
export function buildCorosProfileUpdateFields(
  patch: CorosProfilePatch,
  current: CorosProfile
): Map<string, string> {
  const { ranges } = current.thresholds;
  const fields = new Map<string, string>();

  if (patch.nickname !== undefined) {
    const nickname = patch.nickname.trim();
    if (!nickname || nickname.length > 64) {
      throw new ScreenError("main.coros.nickname");
    }
    fields.set(COROS_PROFILE_FORM_FIELDS.nickname, nickname);
  }

  if (patch.birthday !== undefined) {
    fields.set(
      COROS_PROFILE_FORM_FIELDS.birthday,
      String(assertCorosBirthday(patch.birthday))
    );
  }

  if (patch.sex !== undefined) {
    fields.set(
      COROS_PROFILE_FORM_FIELDS.sex,
      corosProfileFlagField("Sex", patch.sex)
    );
  }

  if (patch.statureCm !== undefined) {
    fields.set(
      COROS_PROFILE_FORM_FIELDS.statureCm,
      corosProfileNumberField("Height", patch.statureCm, COROS_STATURE_RANGE_CM)
    );
  }

  if (patch.weightKg !== undefined) {
    fields.set(
      COROS_PROFILE_FORM_FIELDS.weightKg,
      corosProfileNumberField(
        "Weight",
        patch.weightKg,
        ranges.weightKg ?? COROS_WEIGHT_RANGE_KG,
        1
      )
    );
  }

  if (patch.maxHr !== undefined) {
    fields.set(
      COROS_PROFILE_FORM_FIELDS.maxHr,
      corosProfileNumberField(
        "Max heart rate",
        patch.maxHr,
        ranges.maxHr ?? { min: 120, max: 240 }
      )
    );
  }

  if (patch.restingHr !== undefined) {
    fields.set(
      COROS_PROFILE_FORM_FIELDS.restingHr,
      corosProfileNumberField(
        "Resting heart rate",
        patch.restingHr,
        ranges.restingHr ?? { min: 30, max: 120 }
      )
    );
  }

  if (patch.lthr !== undefined) {
    fields.set(
      COROS_PROFILE_FORM_FIELDS.lthr,
      corosProfileNumberField(
        "Lactate threshold heart rate",
        patch.lthr,
        ranges.lthr ?? { min: 100, max: 220 }
      )
    );
  }

  if (patch.unit !== undefined) {
    fields.set(
      COROS_PROFILE_FORM_FIELDS.unit,
      corosProfileFlagField("Unit", patch.unit)
    );
  }

  if (patch.temperatureUnit !== undefined) {
    fields.set(
      COROS_PROFILE_FORM_FIELDS.temperatureUnit,
      corosProfileFlagField("Temperature unit", patch.temperatureUnit)
    );
  }

  // Last, so a max-HR, resting-HR or LTHR edit in the same patch is the anchor
  // the rebuilt zones are pinned to. An LTHR edit on an account already on the
  // lactate-threshold model carries that model's fields too, as a switch would.
  const zoneModel =
    patch.hrZoneType ??
    (patch.lthr !== undefined && current.hrZoneType === 3 ? 3 : undefined);
  if (zoneModel !== undefined) {
    appendHrZoneModelFields(fields, zoneModel, current);
  }

  return fields;
}

/**
 * Read the signed-in account's profile: identity, body metrics, the thresholds
 * COROS trains from and the zone tables it derives from them.
 */
export async function getCorosProfile(): Promise<CorosProfile> {
  return keepingBodyWeight(normalizeCorosProfile(await readCorosAccount()));
}

/**
 * The profile as read, its weight kept for the day (`recordBodyWeight`):
 * COROS holds only the current one, and Heracles Training Load scores a past
 * session at the weight of its day. Best-effort: a profile read never fails
 * for it.
 */
function keepingBodyWeight(profile: CorosProfile): CorosProfile {
  if (profile.weightKg !== undefined) {
    try {
      recordBodyWeight(profile.weightKg, dayKey(new Date()));
    } catch {
      // No database yet: the next read keeps it.
    }
  }
  return profile;
}

/**
 * The signed-in account, asked for the only way `/account/query` answers.
 *
 * **It takes the account's own id.** The bare form is not a "whoever this
 * token belongs to" endpoint — `test:coros-api-envelope` has held that down
 * on the login path since the region probe was found silently dead from it —
 * but these two reads were never covered and kept asking bare. What came back
 * was enough to look right (identity and the heart-rate zone tables) and
 * short of `ltspZone` and `cyclePowerZone`, so Personal quietly hid its Pace
 * and Power tabs and the workout builder fell back to a hardcoded zone table
 * for every pace target it has ever drawn.
 */
async function readCorosAccount(): Promise<Record<string, unknown>> {
  const auth = getStoredAuth();
  if (!auth) {
    throw new ScreenError("main.coros.signInFirst");
  }
  return trainingHubGet<Record<string, unknown>>("/account/query", {
    accountid: auth.userId
  });
}

// A profile changes when the user edits it — which goes through this service —
// so re-reading it on every visit to the screen is pure noise. An hour is well
// inside how often COROS itself recalculates the derived numbers.
const COROS_PROFILE_CACHE_TTL_MS = 60 * 60_000;

let corosProfileCache:
  | { snapshot: CorosProfileSnapshot; expiresAt: number }
  | null = null;

function cachedCorosProfile(): CorosProfile | null {
  return corosProfileCache && Date.now() < corosProfileCache.expiresAt
    ? corosProfileCache.snapshot.profile
    : null;
}

/**
 * The account's `sex` as last read, however long ago — it does not change, and
 * what reads it (whether Coach is offered COROS's menstrual-cycle tool) is
 * decided before a turn has read anything. Undefined until a profile has been
 * read since sign-in; `invalidateCorosProfileCache` forgets it with the account.
 */
export function lastKnownCorosProfileSex(): number | undefined {
  return corosProfileCache?.snapshot.profile.sex ?? coachProfileCache?.profile.sex;
}

/** The account's body weight as last read, however long ago; undefined until one has been. */
export function lastKnownCorosWeightKg(): number | undefined {
  return corosProfileCache?.snapshot.profile.weightKg ?? coachProfileCache?.profile.weightKg;
}

/**
 * The account's heart-rate model as last read (`hrZoneType`: 1 Max HR, 2 HR
 * Reserve, 3 LTHR), for an activity that says 0 — COROS writes 0 on some
 * activities of an account that has been on one model all along. Undefined
 * until a profile has been read since sign-in, like the sex above.
 */
export function lastKnownCorosHrZoneType(): number | undefined {
  return corosProfileCache?.snapshot.profile.hrZoneType ?? coachProfileCache?.profile.hrZoneType;
}

function storeCorosProfileSnapshot(
  profile: CorosProfile,
  dashboard: TrainingHubDashboard | null
): CorosProfileSnapshot {
  const snapshot: CorosProfileSnapshot = {
    profile,
    dashboard,
    cachedAt: new Date().toISOString()
  };
  corosProfileCache = {
    snapshot,
    expiresAt: Date.now() + COROS_PROFILE_CACHE_TTL_MS
  };
  return snapshot;
}

/**
 * The profile the coach reads, on a cache of its own.
 *
 * It borrows the Personal screen's snapshot while that is warm, and otherwise
 * reads `/account/query` alone. It deliberately does **not** call
 * `storeCorosProfileSnapshot`: the other half of that snapshot is the
 * dashboard, and seeding it from here would hand the Personal screen an hour of
 * `dashboard: null` and empty its fitness panels.
 */
let coachProfileCache: { profile: CorosProfile; expiresAt: number } | null = null;

export async function getCoachCorosProfile(): Promise<CorosProfile | null> {
  const shared = cachedCorosProfile();
  if (shared) {
    return shared;
  }
  if (coachProfileCache && Date.now() < coachProfileCache.expiresAt) {
    return coachProfileCache.profile;
  }
  try {
    const profile = await getCorosProfile();
    coachProfileCache = {
      profile,
      expiresAt: Date.now() + COROS_PROFILE_CACHE_TTL_MS
    };
    return profile;
  } catch {
    // The snapshot is assembled from several reads and any one of them may
    // fail; a missing profile costs two lines, not the turn.
    return null;
  }
}

/**
 * The snapshot being read right now, shared by everyone who asks while it is
 * still in the air.
 *
 * The cache only answers once a read has *finished*, and three places in the
 * renderer ask for this the moment the window mounts — the rail's identity row,
 * the heart-rate zone model and the Personal screen — so on a cold cache each
 * of them opened its own `/account/query` plus dashboard pair. COROS is asked
 * once instead, and the other callers await the same promise.
 */
let corosProfileSnapshotInFlight: Promise<CorosProfileSnapshot> | null = null;

export function invalidateCorosProfileCache(): void {
  corosProfileCache = null;
  coachProfileCache = null;
  // A read still in the air was started against the account that has just gone;
  // let it finish for whoever asked, but do not hand it to anyone new.
  corosProfileSnapshotInFlight = null;
}

/**
 * The Personal screen's single read. Served from an hour-long cache so
 * revisiting the screen costs nothing; `refresh` forces a fresh pair of
 * requests for the explicit Refresh action.
 */
export async function getCorosProfileSnapshot(
  options?: { refresh?: boolean }
): Promise<CorosProfileSnapshot> {
  if (!options?.refresh) {
    if (corosProfileCache && Date.now() < corosProfileCache.expiresAt) {
      return corosProfileCache.snapshot;
    }
    if (corosProfileSnapshotInFlight) {
      return corosProfileSnapshotInFlight;
    }
  }

  const request = (async () => {
    // A failed dashboard only empties two panels, so it must not cost the user
    // the profile as well.
    const [profile, dashboard] = await Promise.all([
      getCorosProfile(),
      getTrainingDashboard().catch(() => null)
    ]);

    return storeCorosProfileSnapshot(profile, dashboard);
  })();

  corosProfileSnapshotInFlight = request;
  try {
    return await request;
  } finally {
    // Only if this is still the read others are waiting on: an explicit
    // refresh started meanwhile owns the slot from then on.
    if (corosProfileSnapshotInFlight === request) {
      corosProfileSnapshotInFlight = null;
    }
  }
}

/**
 * Write the editable subset of the profile and return the account as COROS
 * left it. Verified against the live endpoint on 2026-09-04: the request must
 * be multipart/form-data (a JSON body answers `0000` and saves nothing), and
 * COROS merges the fields it receives without disturbing the rest.
 */
export async function updateCorosProfile(
  patch: CorosProfilePatch
): Promise<CorosProfile> {
  // The cached copy carries the same zone ranges the validation needs, so an
  // edit does not have to re-read the account first.
  const current = cachedCorosProfile() ?? (await getCorosProfile());
  const fields = buildCorosProfileUpdateFields(patch, current);
  if (fields.size === 0) {
    return current;
  }

  const form = new FormData();
  for (const [name, value] of fields) {
    form.append(name, value);
  }

  const updated = await trainingHubFetch<Record<string, unknown>>(
    "/account/update",
    { method: "POST", body: form }
  );

  // The update echoes the whole account back, but fall back to a fresh read if
  // a future response ever trims it.
  const profile =
    updated && typeof updated === "object" && updated.userId !== undefined
      ? keepingBodyWeight(normalizeCorosProfile(updated))
      : await getCorosProfile();

  // The write is the newest truth there is, so it seeds the cache rather than
  // invalidating it — and the dashboard alongside it is still good.
  storeCorosProfileSnapshot(profile, corosProfileCache?.snapshot.dashboard ?? null);
  return profile;
}

export function logoutTrainingHub(): TrainingHubStatus {
  pendingTwoFactor = null;
  clearTrainingHubAuth();
  clearStoredCorosCredentials();
  return getTrainingHubStatus();
}

/**
 * Re-establish a COROS session from the stored (encrypted) credentials without
 * asking the user to re-enter their password. Used by the "Reconnect" action
 * when the access token has expired but remembered credentials are available.
 *
 * When the account has 2FA enabled the saved password alone is not enough, so
 * this surfaces the same emailed-code challenge as a fresh login.
 */
export async function reconnectTrainingHub(): Promise<TrainingHubLoginResult> {
  const credentials = getStoredCorosCredentials();
  if (!credentials) {
    throw new Error(
      "Couldn't reconnect with saved credentials. Please log in again."
    );
  }

  const outcome = await beginTrainingHubLogin(
    credentials.account,
    credentials.pwdHash,
    { remember: true, interactive: true }
  );

  if (outcome.kind === "twoFactor") {
    return {
      twoFactorRequired: true,
      status: getTrainingHubStatus(),
      email: outcome.account
    };
  }

  finalizeTrainingHubLogin(
    outcome.session,
    credentials.account,
    credentials.pwdHash,
    true
  );
  return { twoFactorRequired: false, status: getTrainingHubStatus() };
}

const COROS_ACTIVITY_PAGE_SIZE_LIMIT = 100;

export function buildTrainingHubActivityPagePlan(
  page: number,
  size: number
): { requests: Array<{ page: number; size: number }>; sliceStart: number } {
  if (!Number.isSafeInteger(page) || page < 1) {
    throw new Error("Activity page must be a positive integer.");
  }
  if (!Number.isSafeInteger(size) || size < 1) {
    throw new Error("Activity page size must be a positive integer.");
  }

  if (size <= COROS_ACTIVITY_PAGE_SIZE_LIMIT) {
    return { requests: [{ page, size }], sliceStart: 0 };
  }

  const firstIndex = (page - 1) * size;
  const lastIndex = firstIndex + size - 1;
  if (!Number.isSafeInteger(firstIndex) || !Number.isSafeInteger(lastIndex)) {
    throw new Error("Activity page is too large.");
  }

  const firstRemotePage = Math.floor(firstIndex / COROS_ACTIVITY_PAGE_SIZE_LIMIT) + 1;
  const lastRemotePage = Math.floor(lastIndex / COROS_ACTIVITY_PAGE_SIZE_LIMIT) + 1;
  return {
    requests: Array.from(
      { length: lastRemotePage - firstRemotePage + 1 },
      (_, index) => ({
        page: firstRemotePage + index,
        size: COROS_ACTIVITY_PAGE_SIZE_LIMIT
      })
    ),
    sliceStart: firstIndex % COROS_ACTIVITY_PAGE_SIZE_LIMIT
  };
}

async function queryTrainingHubActivityPage(
  page: number,
  size: number,
  startDay?: string,
  endDay?: string
): Promise<TrainingHubActivity[]> {
  const params: Record<string, string | number> = {
    size,
    pageNumber: page
  };
  // Verified live: /activity/query filters on startDay/endDay (YYYYMMDD);
  // startDate/endDate are ignored by this endpoint.
  if (startDay && endDay) {
    params.startDay = startDay;
    params.endDay = endDay;
  }
  const data = await trainingHubGet<TrainingHubActivityListData>(
    "/activity/query",
    params
  );

  return (data.dataList ?? []).map(mapTrainingHubActivity);
}

export async function listTrainingHubActivities(
  page = 1,
  size = 50,
  startDay?: string,
  endDay?: string
): Promise<TrainingHubActivity[]> {
  const plan = buildTrainingHubActivityPagePlan(page, size);
  const fetched: TrainingHubActivity[] = [];
  for (const request of plan.requests) {
    const batch = await queryTrainingHubActivityPage(
      request.page,
      request.size,
      startDay,
      endDay
    );
    fetched.push(...batch);
    if (batch.length < request.size) {
      break;
    }
  }

  const activities = enrichActivitiesWithSportNames(
    fetched.slice(plan.sliceStart, plan.sliceStart + size)
  );
  // Persist a local copy so analytics (e.g. personal pace) work offline and
  // across sessions without re-fetching from COROS.
  try {
    upsertTrainingActivities(activities);
  } catch {
    // Storage is best-effort; never block the activity list on it.
  }
  return activities;
}

/**
 * The activity as COROS last described it, hashed — or null when this machine
 * has no description to hash, which is the one case a detail cannot be cached.
 *
 * **The stored mirror decides, not the caller's list row.** Both are written
 * from the same reply, but only one of them is available to every reader: the
 * summary check and the three sweeps have no list row at all. When the two
 * disagree — a renderer still holding the array from before a correction landed
 * — hashing the caller's copy writes a file under a fingerprint nothing else
 * computes, and the next sweep reads it, sees a mismatch and *deletes* the file
 * it cannot refill. A stale row costs one refetch; two sources cost a fight.
 */
function activityFingerprintFor(
  activityId: string,
  listActivity?: TrainingHubActivity
): string | null {
  let stored: TrainingHubActivity | undefined;
  try {
    stored = getStoredTrainingActivity(activityId);
  } catch {
    // No database in this process; the cache simply does not apply.
    return null;
  }

  const source =
    stored ??
    (listActivity?.activityId === activityId ? listActivity : undefined);

  return source ? activityDetailFingerprint(source) : null;
}

/**
 * Whether a payload is worth keeping.
 *
 * COROS answers a request it cannot serve with an empty object often enough to
 * matter, and `parseTrainingHubApiResponse` reads that as success — data did
 * arrive. Cached, it is permanent: the file serves an empty detail until the
 * activity is edited, and the summary computed from it carries the current
 * fingerprint and version, so it reads as a run COROS genuinely scored nothing
 * for and the sweep never looks at it again.
 */
function isUsableActivityDetail(raw: unknown): raw is Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return false;
  }

  const payload = raw as Record<string, unknown>;
  return ["summary", "lapList", "frequencyList", "graphList", "zoneList"].some(
    (key) => payload[key] !== undefined && payload[key] !== null
  );
}

interface RawActivityDetailOptions {
  listActivity?: TrainingHubActivity;
  /**
   * Whether a fetched payload is written to the local cache. False for the
   * backfills, which read one activity after another to keep a few numbers and
   * would otherwise fill the directory with details nobody asked to see.
   */
  persist?: boolean;
  /**
   * Skip the cached file and ask COROS. For a reader after something the
   * fingerprint cannot see change: the end-of-activity feeling is set in the
   * COROS app days later and moves no figure on the activity list, so a cached
   * file would answer "still unrated" for as long as it lives.
   */
  fresh?: boolean;
}

interface RawActivityDetail {
  raw: Record<string, unknown>;
  /** null when the activity could not be fingerprinted — nothing was cached. */
  fingerprint: string | null;
  /** Served from the cached file: COROS was not asked. */
  cached?: boolean;
}

/**
 * One activity detail, from the local file if it is still valid for the
 * activity and from COROS otherwise.
 *
 * Every path that reads `/activity/detail/query` goes through here — the run
 * screen, the calendar, the globe, the coach's tools and the two backfills — so
 * there is one answer to "is this cached", one place that decides when a file
 * is stale, and no screen that quietly bypasses it.
 */
async function loadActivityDetailRaw(
  activityId: string,
  sportType: number,
  options: RawActivityDetailOptions = {}
): Promise<RawActivityDetail> {
  const fingerprint = activityFingerprintFor(activityId, options.listActivity);

  if (fingerprint !== null && options.fresh !== true) {
    const cached = readCachedActivityDetail(activityId, fingerprint);
    if (cached) {
      return { raw: cached, fingerprint, cached: true };
    }
  }

  const auth = getStoredAuth();
  const raw = await requestActivityDetail(activityId, sportType, auth?.userId);

  if (
    fingerprint !== null &&
    options.persist !== false &&
    isUsableActivityDetail(raw)
  ) {
    writeCachedActivityDetail(activityId, fingerprint, raw);
  }

  return { raw, fingerprint };
}

// COROS refuses a share of detail reads with `1001 Service exceptions` and
// serves the same read moments later (measured: about a third of reads, on runs
// and strength alike, while its other endpoints answered every time). A gone
// activity answers `1001` too, so the retries are few and quick.
const ACTIVITY_DETAIL_ATTEMPTS = 3;
const ACTIVITY_DETAIL_RETRY_DELAY_MS = 400;

async function requestActivityDetail(
  activityId: string,
  sportType: number,
  userId: string | undefined
): Promise<Record<string, unknown>> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await trainingHubRequest<Record<string, unknown>>(
        "/activity/detail/query",
        {
          method: "POST",
          params: {
            labelId: activityId,
            sportType,
            ...(userId ? { userId } : {})
          }
        }
      );
    } catch (error) {
      const refused = error instanceof TrainingHubResultError && error.result === "1001";
      if (!refused || attempt >= ACTIVITY_DETAIL_ATTEMPTS) throw error;
      await delay(ACTIVITY_DETAIL_RETRY_DELAY_MS * attempt);
    }
  }
}

/**
 * Keep the few figures a run list can show. Silent on failure: a summary is an
 * optimisation, and no screen is worse off for the absence of one than it was
 * before there were any.
 */
function cacheActivityDetailSummary(
  activityId: string,
  fingerprint: string | null,
  detail: TrainingHubActivityDetail,
  raw: Record<string, unknown>,
  sportType?: number
): ActivityDetailSummary | null {
  if (fingerprint === null || !isUsableActivityDetail(raw)) {
    return null;
  }

  try {
    const summary = summarizeActivityDetail({
      activityId,
      fingerprint,
      // The list row's sport is the one every screen sorts by; a payload that
      // names none still has one, and best efforts are counted for runs only.
      detail: { ...detail, sportType: detail.sportType ?? sportType },
      raw
    });
    upsertActivityDetailSummary(summary);
    return summary;
  } catch {
    return null;
  }
}

export async function getTrainingHubActivityDetail(
  activityId: string,
  sportType: number,
  listActivity?: TrainingHubActivity
): Promise<TrainingHubActivityDetail> {
  const { raw, fingerprint } = await loadActivityDetailRaw(
    activityId,
    sportType,
    { listActivity }
  );

  let detail = parseActivityDetail(raw, sportType);
  // Opportunistically cache the end-of-activity feeling while we have the detail.
  cacheFeelTypeFromDetail(activityId, raw);
  // And the list-level figures, so opening a run is also what fills its row.
  cacheActivityDetailSummary(activityId, fingerprint, detail, raw, sportType);
  if (listActivity) {
    detail = mergeActivityDetailWithList(detail, listActivity);
  }

  const sportName = corosSportName(
    detail.sportType ?? listActivity?.sportType ?? 0,
    detail.sportName ?? listActivity?.sportName
  );
  if (sportName) {
    detail = {
      ...detail,
      sportName
    };
  }

  const gpsPointCount =
    detail.track?.points.filter(
      (point) => point.lat !== undefined && point.lon !== undefined
    ).length ?? 0;

  // An indoor session is not asked: COROS builds the GPX export on request,
  // which is the slowest thing on this path, and on a trainer ride or a
  // treadmill run it holds no track to find. The first open of an indoor ride
  // sat on its placeholder for as long as that took.
  if (
    gpsPointCount < 2 &&
    !isIndoorSportType(detail.sportType ?? sportType) &&
    !knownTrackless(activityId, fingerprint)
  ) {
    const gpx = await fetchActivityTrackFromGpx(activityId, sportType);
    if (gpx === GPX_TIMED_OUT) {
      // Not remembered: COROS builds the export on request and keeps it, so the
      // next open is likely to find it ready. Only an answer is an answer.
    } else if (gpx) {
      detail = {
        ...detail,
        track: mergeActivityTracks(detail.track, gpx)
      };
    } else {
      rememberTrackless(activityId, fingerprint);
    }
  }

  return detail;
}

/**
 * The unparsed COROS payload for one activity — the development build's "Show
 * raw JSON" modal and nothing else.
 *
 * It is its own channel because it is ~2.2 MB: carried on
 * `TrainingHubActivityDetail` it crossed the bridge every time a row was
 * selected, for a modal almost nobody opens. This goes through
 * `loadActivityDetailRaw` like every other detail read, so it answers from the
 * cache file when one is valid and adds no COROS request of its own.
 */
export async function getTrainingHubActivityDetailRaw(
  activityId: string,
  sportType: number
): Promise<Record<string, unknown>> {
  const { raw } = await loadActivityDetailRaw(activityId, sportType, {});
  return raw;
}

/**
 * Activities whose GPX was asked for and came back with nothing. One that did
 * not come back in time (`GPX_FALLBACK_TIMEOUT_MS`) is not among them: it is
 * asked again on the next open.
 *
 * Indoor sessions never get here (`isIndoorSportType`); this is the outdoor
 * activity whose payload happens to carry no GPS. The fallback is two requests:
 * a signed URL, then the file. Once the payload itself is served from disk
 * those two are the *only* network calls left on the path, so such an activity
 * reopened offline would sit through both timing out to end up exactly where it
 * started.
 *
 * Keyed by fingerprint, so an upload COROS was still processing is asked again
 * the moment its figures change — and held in memory only, because "COROS had
 * no track for this a minute ago" is not worth a row.
 */
const tracklessActivities = new Set<string>();

function tracklessKey(activityId: string, fingerprint: string | null): string {
  return `${activityId}:${fingerprint ?? ""}`;
}

function knownTrackless(activityId: string, fingerprint: string | null): boolean {
  return tracklessActivities.has(tracklessKey(activityId, fingerprint));
}

function rememberTrackless(activityId: string, fingerprint: string | null): void {
  tracklessActivities.add(tracklessKey(activityId, fingerprint));
}

/**
 * Summaries still valid for the activities named.
 *
 * "Valid" is two things: computed by this version of the summariser, and
 * fingerprinted against the activity as COROS describes it *now*. A row whose
 * activity has since been renamed or corrected is left out rather than shown —
 * the backfill will replace it, and a stale drift figure looks exactly like a
 * current one.
 */
export function readActivityDetailSummaries(
  activityIds: readonly string[]
): ActivityDetailSummary[] {
  const stored = storedActivityIndex(activityIds);
  return validSummaries(activityIds, stored);
}

/**
 * The stored rows for a list of ids, in one query rather than one each.
 *
 * The sweep below walks the same list on every pass, and a season of running is
 * a few hundred activities: a prepared statement per row per pass adds up to
 * tens of thousands of them for one backfill.
 */
function storedActivityIndex(
  activityIds: readonly string[]
): Map<string, TrainingHubActivity> {
  return new Map(
    getStoredTrainingActivities(activityIds).map((activity) => [
      activity.activityId,
      activity
    ])
  );
}

function validSummaries(
  activityIds: readonly string[],
  stored: ReadonlyMap<string, TrainingHubActivity>
): ActivityDetailSummary[] {
  const fingerprints = new Map<string, string>();
  for (const [activityId, activity] of stored) {
    fingerprints.set(activityId, activityDetailFingerprint(activity));
  }

  return getActivityDetailSummaries(activityIds).filter(
    (summary) =>
      summary.summaryVersion === ACTIVITY_SUMMARY_VERSION &&
      summary.fingerprint === fingerprints.get(summary.activityId)
  );
}

/** Paced like the feel backfill, and for the same reason: this is a sweep over
 *  activities nobody is waiting on, sharing a connection with ones they are.
 *  The pause follows a request to COROS only — a summary worked out again from
 *  the cached file asks nobody, and waiting there made a new figure across a
 *  history of files on disk take a minute instead of seconds. */
const SUMMARY_BACKFILL_DELAY_MS = 400;
const SUMMARY_BACKFILL_MAX_CONSECUTIVE_FAILURES = 3;

/** Activities being summarised right now, so two callers — React's development
 *  double-invoke among them — cannot fetch the same 2.5 MB payload twice. */
const summaryBackfillInFlight = new Set<string>();
/**
 * Activities that failed this session, or came back short of what was asked.
 * Retried on the next launch, not sooner.
 */
const summaryBackfillFailedIds = new Set<string>();

/**
 * Fill in missing summaries, a few at a time.
 *
 * The payload is fetched, reduced and dropped — no file is written. That is the
 * deliberate shape of it: a backfill is the app deciding to read a run the
 * athlete has not asked for, and it should cost disk in proportion to what it
 * keeps, which is 130 bytes. Opening the run is what earns it a file.
 */
export interface ActivityDetailSummarySyncOptions {
  /**
   * Count a summary as missing until it carries the Hall of Records' figures
   * too (`RECORDS_SUMMARY_VERSION`). The run screens leave this off: a row
   * from before those figures existed still answers everything they ask.
   */
  requireRecords?: boolean;
  /**
   * Count a run's or a ride's summary as missing until it carries the current
   * intensity (`INTENSITY_SUMMARY_VERSION`), which its training label is read
   * from. Asked by the screens whose rows wear the label, Running and Cycling;
   * everywhere else a row from before it still answers what is asked, and a
   * label on a page is read from the detail open there.
   */
  requireIntensity?: boolean;
  /**
   * Count a road or track run's summary as missing until it carries the
   * current performance curve (`PERFORMANCE_SUMMARY_VERSION`). Only the Running
   * screen asks: the curve is read for the runs it shows, the six weeks before
   * them and the year the scale is read over, not swept across the whole history.
   */
  requirePerformance?: boolean;
  /**
   * Count a swim's summary as missing until it carries the current swim
   * figures (`SWIM_SUMMARY_VERSION`): its strokes, pool and best efforts. Only
   * the Swimming screen asks, for the swims it shows.
   */
  requireSwim?: boolean;
  /**
   * Count a climbing session's summary as missing until it carries its climbs
   * (`CLIMB_SUMMARY_VERSION`). The Climbing screen asks, for the sessions it
   * shows, and the Hall of Records for every climb (its hardest sends).
   */
  requireClimb?: boolean;
  /**
   * Count a session's summary as missing until it carries its average and
   * highest heart rate (`HEART_RATE_SUMMARY_VERSION`), which COROS's list does
   * not. Only the Heart rate screen asks, for the sessions on the days it lists.
   */
  requireHeartRate?: boolean;
}

export async function syncActivityDetailSummaries(
  activityIds: readonly string[],
  limit = 6,
  options: ActivityDetailSummarySyncOptions = {}
): Promise<ActivityDetailSummarySync> {
  const stored = storedActivityIndex(activityIds);
  // Whether a row holds everything this sweep was asked for. A row from before
  // a figure existed is read again — from the cached file, where there is one.
  const answers = (summary: ActivityDetailSummary): boolean => {
    const sportType = stored.get(summary.activityId)?.sportType;
    return (
      (!options.requireRecords || summary.recordsVersion === RECORDS_SUMMARY_VERSION) &&
      (!options.requireIntensity ||
        !sportHasTrainingBenefit(sportType) ||
        summary.intensityVersion === INTENSITY_SUMMARY_VERSION) &&
      (!options.requirePerformance ||
        !sportHasRunPerformance(sportType) ||
        summary.performanceVersion === PERFORMANCE_SUMMARY_VERSION) &&
      (!options.requireSwim ||
        !isSwimSportType(sportType) ||
        summary.swimVersion === SWIM_SUMMARY_VERSION) &&
      (!options.requireClimb ||
        !isClimbSportType(sportType) ||
        summary.climbVersion === CLIMB_SUMMARY_VERSION) &&
      (!options.requireHeartRate || summary.heartRateVersion === HEART_RATE_SUMMARY_VERSION)
    );
  };
  const valid = new Set(
    validSummaries(activityIds, stored)
      .filter(answers)
      .map((summary) => summary.activityId)
  );

  // Both brakes count **attempts**, not successes. Counting successes lets a
  // pass that keeps failing quietly — a summary the database refuses to store,
  // say — run the whole list at full speed: the limit is never reached, the
  // pause between fetches never happens, and one call pulls a payload for every
  // activity on screen.
  let attempted = 0;
  const written: ActivityDetailSummary[] = [];
  let failed = 0;
  // The reads COROS was asked for: one served from the cached file costs it nothing.
  let fetched = 0;
  let remaining = 0;
  let consecutiveFailures = 0;
  // Whether the last attempt went to COROS: only then is the next one paced.
  let pauseBeforeNext = false;

  for (const activityId of activityIds) {
    if (valid.has(activityId) || summaryBackfillFailedIds.has(activityId)) {
      continue;
    }
    if (summaryBackfillInFlight.has(activityId)) {
      remaining += 1;
      continue;
    }
    if (
      attempted >= limit ||
      consecutiveFailures >= SUMMARY_BACKFILL_MAX_CONSECUTIVE_FAILURES
    ) {
      remaining += 1;
      continue;
    }

    const activity = stored.get(activityId);
    if (!activity) {
      // Not in the local mirror, so there is nothing to fingerprint a payload
      // against — and a summary that cannot be validated is not worth fetching.
      continue;
    }

    // After a request to COROS, never before the first attempt and never
    // after a read of the cached file: a screen waiting on its first summary
    // should not sit through a pause that exists to be polite to COROS about
    // the second, and a file on disk asked COROS nothing.
    if (pauseBeforeNext) {
      await delay(SUMMARY_BACKFILL_DELAY_MS);
    }

    attempted += 1;
    summaryBackfillInFlight.add(activityId);
    try {
      const { raw, fingerprint, cached } = await loadActivityDetailRaw(
        activityId,
        activity.sportType,
        { listActivity: activity, persist: false }
      );
      if (!cached) fetched += 1;
      pauseBeforeNext = !cached;
      const summary = cacheActivityDetailSummary(
        activityId,
        fingerprint,
        parseActivityDetail(raw, activity.sportType),
        raw,
        activity.sportType
      );
      if (summary) {
        written.push(summary);
        consecutiveFailures = 0;
        // Read, and still short of what was asked — a payload naming another
        // sport than the list row, say. Reading it again would bring the same
        // answer, so not this session.
        if (!answers(summary)) {
          summaryBackfillFailedIds.add(activityId);
        }
      } else {
        // Fetched, and nothing came of it — an unusable payload, or a write the
        // database refused. Either way this activity is not worth asking for
        // again this session, and it counts against the brakes above.
        summaryBackfillFailedIds.add(activityId);
        failed += 1;
        consecutiveFailures += 1;
      }
    } catch {
      // The cached file never throws: this was a request COROS refused or never got.
      pauseBeforeNext = true;
      summaryBackfillFailedIds.add(activityId);
      failed += 1;
      fetched += 1;
      consecutiveFailures += 1;
    } finally {
      summaryBackfillInFlight.delete(activityId);
    }
  }

  return { computed: written.length, remaining, failed, fetched, summaries: written };
}

export async function getTrainingHubActivityFileUrl(
  activityId: string,
  sportType: number,
  fileType: TrainingHubActivityFileType = 4
): Promise<string> {
  const data = await trainingHubRequest<TrainingHubFileUrlData>(
    "/activity/detail/download",
    {
      method: "POST",
      params: {
        labelId: activityId,
        sportType,
        fileType
      }
    }
  );

  if (!data.fileUrl) {
    throw new ScreenError("main.coros.noFileUrl");
  }

  return data.fileUrl;
}

export function getTrainingHubExportFormat(
  fileType: TrainingHubActivityFileType
): TrainingHubExportFormat {
  const format = TRAINING_HUB_EXPORT_FORMATS.find(
    (item) => item.fileType === fileType
  );

  if (!format) {
    throw new Error(`Unsupported COROS export file type: ${fileType}`);
  }

  return format;
}

// Resolves the COROS S3 URL for the requested format and downloads the raw file
// so the main process can write it to disk via a save dialog.
export async function fetchTrainingHubActivityFile(
  activityId: string,
  sportType: number,
  fileType: TrainingHubActivityFileType
): Promise<{ format: TrainingHubExportFormat; content: Buffer }> {
  const format = getTrainingHubExportFormat(fileType);
  const fileUrl = await getTrainingHubActivityFileUrl(
    activityId,
    sportType,
    fileType
  );

  const response = await fetch(fileUrl);
  if (!response.ok) {
    throw new Error(
      `Failed to download the ${format.label} file (HTTP ${response.status}).`
    );
  }

  const content = Buffer.from(await response.arrayBuffer());
  return { format, content };
}

export async function getTrainingAnalytics(): Promise<TrainingHubAnalytics> {
  const raw = await trainingHubGet<Record<string, unknown>>("/analyse/query");
  return parseAnalytics(raw);
}

export async function getTrainingDashboard(): Promise<TrainingHubDashboard> {
  const dashboard = await trainingHubGet<TrainingHubDashboardData>(
    "/dashboard/query"
  );

  return parseTrainingDashboard(dashboard);
}

export async function getRacePredictor(): Promise<TrainingHubRacePredictor> {
  const dashboard = await getTrainingDashboard();
  return dashboard.racePredictor;
}

// Pull sportFeelInfo.feelType out of a raw /activity/detail payload and cache
// it (0 = the user left it unrated; 1..5 = a smiley). The raw payload comes
// from a successful, envelope-validated response, so a missing/invalid
// sportFeelInfo genuinely means "never rated" — persist 0 in that case too,
// otherwise the row stays NULL and the backfill would refetch it forever.
function cacheFeelTypeFromDetail(
  activityId: string,
  raw: Record<string, unknown>
): void {
  try {
    const feelInfo = raw.sportFeelInfo as { feelType?: unknown } | undefined;
    const feelType = toOptionalNumber(feelInfo?.feelType);
    setTrainingActivityFeelType(
      activityId,
      feelType !== undefined && Number.isInteger(feelType) ? feelType : 0
    );
  } catch {
    // best-effort cache; never block the detail request on it.
  }
}

const HEATMAP_WINDOW_DAYS = 365;
// Query pending activities in chunks so the DB read stays small; the whole
// window is still drained in one background run.
const FEEL_BACKFILL_CHUNK = 50;
// Pause between detail fetches: each response is ~1 MB and a full window can
// be hundreds of activities, so pace the drain instead of hammering COROS.
const FEEL_BACKFILL_DELAY_MS = 400;
// Abort the run when the API errors repeatedly (down / rate-limiting us) …
const FEEL_BACKFILL_MAX_CONSECUTIVE_FAILURES = 5;
// … and refuse to start another run for a while afterwards.
const FEEL_BACKFILL_COOLDOWN_MS = 5 * 60 * 1000;
let feelBackfillRunning = false;
let feelBackfillCooldownUntil = 0;
// Activities whose detail fetch failed this session: left NULL in the DB so a
// future session retries them, but skipped for the rest of this one.
const feelBackfillFailedIds = new Set<string>();

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function heatmapWindowStartEpochSeconds(): number {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - HEATMAP_WINDOW_DAYS);
  return Math.floor(start.getTime() / 1000);
}

/** How much of the RPE backfill is left for the heatmap window. */
export function getRpeBackfillStatus(): {
  pending: number;
  running: boolean;
} {
  const since = heatmapWindowStartEpochSeconds();
  const missing = countTrainingActivitiesMissingFeelType(since);
  // Failed fetches stay NULL in the DB (a future session retries them) but
  // won't be refetched this session — report only what can still load now.
  const pending = Math.max(0, missing - feelBackfillFailedIds.size);
  return { pending, running: feelBackfillRunning };
}

/** Per-day Foster sRPE for the heatmap window, keyed by happenDay (YYYYMMDD). */
export function getRpeLoadByDay(): Record<string, number> {
  const since = heatmapWindowStartEpochSeconds();
  const byDay = dailyRpeLoad(listTrainingActivityRpeInputs(since));
  return Object.fromEntries(byDay);
}

// Fetch feelType for every activity in the heatmap window that was never
// fetched, draining the queue in one background run paced by
// FEEL_BACKFILL_DELAY_MS between requests. Fire-and-forget; guarded so only
// one run happens at once. Transient failures leave the row NULL (retried in
// a later session), and repeated failures abort the run and start a cooldown
// so a struggling API isn't hammered.
export async function backfillFeelTypes(): Promise<void> {
  if (feelBackfillRunning || Date.now() < feelBackfillCooldownUntil) {
    return;
  }
  if (!getStoredAuth()) {
    return;
  }
  feelBackfillRunning = true;
  try {
    const since = heatmapWindowStartEpochSeconds();
    // Every activity touched this run, success or failure — filtered out of
    // each re-query so a row that stays NULL can't wedge the loop.
    const attempted = new Set<string>();
    let consecutiveFailures = 0;
    // Re-query each chunk: rows drop out of "missing" as we cache them. The
    // limit grows with the skip sets so unattempted rows stay reachable.
    for (;;) {
      const pending = listTrainingActivitiesMissingFeelType(
        since,
        FEEL_BACKFILL_CHUNK + attempted.size + feelBackfillFailedIds.size
      ).filter(
        ({ activityId }) =>
          !attempted.has(activityId) && !feelBackfillFailedIds.has(activityId)
      );
      if (pending.length === 0) {
        break;
      }
      for (const { activityId, sportType } of pending) {
        attempted.add(activityId);
        try {
          // Neither reads nor writes the cache. It writes nothing because this
          // pass wants one field out of 2.5 MB; it reads nothing because that
          // field is the one thing the fingerprint cannot see move. A feeling
          // is set in the COROS app days after the run and changes no figure on
          // the activity list, so a cached file would answer "still unrated"
          // for as long as it lives and this sweep would never finish.
          const { raw } = await loadActivityDetailRaw(activityId, sportType, {
            persist: false,
            fresh: true
          });
          cacheFeelTypeFromDetail(activityId, raw);
          consecutiveFailures = 0;
        } catch {
          // Leave the row NULL so the fetch is retried in a future session;
          // skip it for the rest of this one.
          feelBackfillFailedIds.add(activityId);
          consecutiveFailures += 1;
          if (consecutiveFailures >= FEEL_BACKFILL_MAX_CONSECUTIVE_FAILURES) {
            feelBackfillCooldownUntil = Date.now() + FEEL_BACKFILL_COOLDOWN_MS;
            return;
          }
        }
        await delay(FEEL_BACKFILL_DELAY_MS);
      }
    }
  } finally {
    feelBackfillRunning = false;
  }
}

// Gym Cardio and Strength both land in the strength bucket; only sessions that
// actually recorded exercise laps produce a breakdown, and the rest are cached
// as empty so they are asked for exactly once.
const STRENGTH_SPORT_TYPES = [400, 402];
// Detail payloads are large, so a sync call drains a slice and reports what is
// left; the renderer loops until `pending` reaches zero, filling in as it goes.
const STRENGTH_DETAIL_CHUNK = 12;
const STRENGTH_DETAIL_DELAY_MS = 250;
const STRENGTH_DETAIL_MAX_CONSECUTIVE_FAILURES = 4;
const STRENGTH_INDEX_PAGE_SIZE = 100;
const STRENGTH_INDEX_MAX_PAGES = 20;
const STRENGTH_INDEX_TTL_MS = 5 * 60 * 1000;
let strengthIndexRefreshedAt = 0;
// Widening the window reaches further back than the last refresh covered, so
// the cached index is only good for windows no longer than this one.
let strengthIndexRefreshedDays = 0;

function happenDayFromDate(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}${month}${day}`;
}

function windowStartEpochSeconds(days: number): number {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days);
  return Math.floor(start.getTime() / 1000);
}

/**
 * Pull the activity index for the window so `training_activities` knows about
 * every strength session before we go looking for breakdowns. Each page is
 * persisted by listTrainingHubActivities as a side effect.
 */
async function refreshStrengthActivityIndex(days: number): Promise<void> {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - days);
  const startDay = happenDayFromDate(start);
  const endDay = happenDayFromDate(end);

  for (let page = 1; page <= STRENGTH_INDEX_MAX_PAGES; page += 1) {
    const batch = await listTrainingHubActivities(
      page,
      STRENGTH_INDEX_PAGE_SIZE,
      startDay,
      endDay
    );
    if (batch.length < STRENGTH_INDEX_PAGE_SIZE) {
      break;
    }
  }
  strengthIndexRefreshedAt = Date.now();
  strengthIndexRefreshedDays = days;
}

/**
 * Strength history for the last `days`, fetching a slice of the missing
 * breakdowns on each call. Returns everything cached so far plus how much is
 * still outstanding, so the caller can keep going until `pending` is zero.
 */
export async function syncStrengthHistory(
  days = 180,
  force = false
): Promise<StrengthHistory> {
  const since = windowStartEpochSeconds(days);

  if (
    force ||
    days > strengthIndexRefreshedDays ||
    Date.now() - strengthIndexRefreshedAt > STRENGTH_INDEX_TTL_MS
  ) {
    await refreshStrengthActivityIndex(days);
  }

  const missing = listStrengthActivitiesMissingDetail(
    since,
    STRENGTH_SPORT_TYPES,
    STRENGTH_DETAIL_CHUNK
  );

  let fetched = 0;
  let consecutiveFailures = 0;
  let catalog: ReturnType<typeof catalogIndex> | undefined;
  const schedules = new Map<string, Promise<Record<string, unknown>>>();
  for (const { activityId, sportType } of missing) {
    try {
      // Same rule as the feel backfill: read a file if there is one, write
      // none — what this keeps is the parsed set list, already a row of its own.
      const { raw } = await loadActivityDetailRaw(activityId, sportType, {
        persist: false
      });
      // The catalog only refines the parse (the renderer fills the rest from
      // its own copy), so a failed read must not hold the whole backfill.
      catalog ??= await loadWorkoutExerciseCatalog("strength").then(catalogIndex, () => new Map());
      let detail = parseStrengthDetail(raw, { catalog });
      const summary = raw.summary as Record<string, unknown> | undefined;
      if (Number(summary?.hasProgram) > 0 && detail) {
        const at = getStoredTrainingActivity(activityId)?.startTime;
        if (at) {
          const day = formatScheduleDay(new Date(at * 1000));
          let schedule = schedules.get(day);
          if (!schedule) {
            schedule = trainingHubGet<Record<string, unknown>>("/training/schedule/query", {
              startDate: day, endDate: day, supportRestExercise: 1
            });
            schedules.set(day, schedule);
          }
          const program = strengthProgramFromSchedule(raw, await schedule);
          detail = parseStrengthDetail(raw, { catalog, program });
        }
      }
      upsertStrengthSessionDetail(activityId, sportType, detail);
      cacheFeelTypeFromDetail(activityId, raw);
      fetched += 1;
      consecutiveFailures = 0;
    } catch {
      // Leave the row uncached so a later sync retries it, and back off once
      // the API has failed repeatedly rather than draining the whole slice.
      consecutiveFailures += 1;
      if (consecutiveFailures >= STRENGTH_DETAIL_MAX_CONSECUTIVE_FAILURES) {
        break;
      }
    }
    await delay(STRENGTH_DETAIL_DELAY_MS);
  }

  return {
    sessions: listStoredStrengthSessions(since),
    pending: countStrengthActivitiesMissingDetail(since, STRENGTH_SPORT_TYPES),
    fetched,
    days
  };
}

export async function getDailyMetrics(
  dateList: string[]
): Promise<TrainingHubDailyMetrics> {
  const sortedDates = [...dateList].sort();
  const startDay = sortedDates[0];
  const endDay = sortedDates[sortedDates.length - 1];

  if (!startDay || !endDay) {
    throw new Error("At least one date is required for daily metrics.");
  }

  const raw = await trainingHubGet<Record<string, unknown>>(
    "/analyse/dayDetail/query",
    {
      startDay,
      endDay
    }
  );

  const metrics = parseDailyMetrics(raw);

  // Attach per-day Foster sRPE from cached feelType, then top up the cache in
  // the background so coverage improves on the next load.
  try {
    const since = heatmapWindowStartEpochSeconds();
    const rpeByDay = dailyRpeLoad(listTrainingActivityRpeInputs(since));
    const dayByKey = new Map(
      metrics.dayList.map((day) => [day.happenDay, day])
    );
    for (const [happenDay, load] of rpeByDay) {
      if (load <= 0) {
        continue;
      }
      const existing = dayByKey.get(happenDay);
      if (existing) {
        existing.rpeLoad = load;
      } else {
        // A rated day COROS returned no daily metric for still needs to show.
        const day = { happenDay, rpeLoad: load };
        dayByKey.set(happenDay, day);
        metrics.dayList.push(day);
      }
    }
  } catch {
    // RPE is additive; never fail daily metrics if the cache read throws.
  }
  void backfillFeelTypes();

  return metrics;
}

export async function getSportTypeMap(): Promise<TrainingHubSportType[]> {
  try {
    const data = await trainingHubGet<TrainingHubSportListData>(
      "/activity/fit/getImportSportList"
    );
    const list = data.sportList ?? data.dataList ?? [];

    const fromApi = list
      .map((item) => ({
        sportType: item.sportType ?? 0,
        sportName: item.sportName ?? item.name ?? ""
      }))
      .filter((item) => item.sportType > 0 && item.sportName.trim());

    return mergeSportTypeEntries(fromApi);
  } catch {
    return mergeSportTypeEntries([]);
  }
}

export async function getUpcomingWorkouts(
  days = 14
): Promise<TrainingHubUpcomingWorkout[]> {
  const { startDay, endDay } = upcomingScheduleDateRange(days);
  const raw = await trainingHubGet<Record<string, unknown>>(
    "/training/schedule/query",
    {
      startDate: startDay,
      endDate: endDay,
      supportRestExercise: 1
    }
  );

  return parseUpcomingWorkouts(raw, startDay);
}

/**
 * Upload a local .fit or .tcx activity file to the signed-in COROS account.
 * Reuses the stored Training Hub session (no separate COROS login).
 * Flow: STS credentials → zip the file → S3 PUT → POST /activity/fit/import.
 */
export async function uploadActivityFitToCoros(
  fitPath: string
): Promise<{ importId: string }> {
  const auth = getStoredAuth();
  if (!auth) {
    throw new ScreenError("main.coros.signInFirst");
  }

  const ext = path.extname(fitPath).toLowerCase().replace(".", "");
  if (ext !== "fit" && ext !== "tcx") {
    throw new ScreenError("main.coros.fileType", { ext });
  }

  const fileBuf = fs.readFileSync(fitPath);
  const md5 = crypto.createHash("md5").update(fileBuf).digest("hex");
  const oriFileName = path.basename(fitPath);

  // 1. STS credentials (unauthenticated app-level request).
  const region = regionFromBaseUrl(auth.baseUrl);
  const stsResp = await fetch(stsRequestUrl(region));
  if (!stsResp.ok) {
    throw new ScreenError("main.coros.uploadFailed", { detail: `STS ${stsResp.status}` });
  }
  const stsJson = (await stsResp.json()) as {
    data?: { credentials?: string };
  };
  if (!stsJson.data?.credentials) {
    throw new ScreenError("main.coros.uploadFailed");
  }
  const sts = decodeStsCredentials(stsJson.data.credentials);

  // 2. Zip the file as <md5>/<oriFileName> and upload to S3.
  const zipBuf = createStoreZip([
    { name: `${md5}/${oriFileName}`, data: fileBuf }
  ]);
  const objectKey = `fit_zip/${auth.userId}/${md5}.zip`;
  const host = `${sts.Bucket}.s3.${sts.Region}.amazonaws.com`;
  const putUrl = `https://${host}/${objectKey}`;
  const payloadHash = sha256Hex(zipBuf);
  // Compute the timestamp once so the signed value and the sent header match.
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const { authorization } = signRequest({
    method: "PUT",
    url: putUrl,
    region: sts.Region,
    service: "s3",
    accessKeyId: sts.AccessKeyId,
    secretAccessKey: sts.SecretAccessKey,
    sessionToken: sts.SessionToken,
    payloadHash,
    amzDate,
    signedHeaders: {
      host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      "x-amz-security-token": sts.SessionToken
    }
  });
  const putResp = await fetch(putUrl, {
    method: "PUT",
    headers: {
      Host: host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      "x-amz-security-token": sts.SessionToken,
      Authorization: authorization,
      "Content-Type": "application/zip"
    },
    body: zipBuf
  });
  if (!putResp.ok) {
    throw new ScreenError("main.coros.uploadFailed", { detail: `S3 ${putResp.status}` });
  }

  // 3. Register the import with COROS.
  const body = {
    source: 1,
    timezone: (-new Date().getTimezoneOffset() / 60) * 4,
    bucket: sts.Bucket,
    md5,
    size: zipBuf.byteLength,
    object: objectKey,
    serviceName: "aws",
    oriFileName
  };
  const form = new FormData();
  form.append("jsonParameter", JSON.stringify(body));
  const importResp = await fetch(`${auth.baseUrl}/activity/fit/import`, {
    method: "POST",
    headers: buildTrainingHubHeaders(auth.accessToken, auth.userId),
    body: form
  });
  if (!importResp.ok) {
    throw new ScreenError("main.coros.uploadFailed", { detail: `import ${importResp.status}` });
  }
  const importJson = (await importResp.json()) as {
    result?: string;
    message?: string;
    data?: { importId?: string | number };
  };
  if (importJson.result && importJson.result !== "0000") {
    throw new ScreenError("main.coros.importRejected", { detail: importJson.message ?? "unknown" });
  }
  return { importId: String(importJson.data?.importId ?? "") };
}

export async function createWorkoutProgram(
  program: Record<string, unknown>
): Promise<{ programId: string; program: Record<string, unknown> }> {
  const payload = await calculateWorkoutProgram(program);
  const name = String(payload.name ?? "").trim();
  const rawId = await trainingHubPost<string | number>(
    "/training/program/add",
    payload,
    { allowEmptyData: true }
  );
  // Before the by-name lookup below, which reads the very list this changed.
  invalidateLibraryWorkoutPrograms();

  let programId =
    rawId !== undefined && rawId !== null && String(rawId).trim()
      ? String(rawId)
      : undefined;

  if (!programId && name) {
    const found = await findLibraryWorkoutByName(name);
    if (found?.id !== undefined && found.id !== null) {
      programId = String(found.id);
    }
  }

  if (!programId) {
    throw new Error(
      "Workout may have been created but COROS did not return a program ID."
    );
  }

  // Return the full payload we just wrote. /training/program/query is only a
  // library summary and can omit structured fields needed for scheduling.
  const fullProgram = {
    ...payload,
    id: programId
  } as Record<string, unknown>;

  return { programId, program: fullProgram };
}

export async function calculateWorkoutProgram(
  program: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const payload = resetProgramForCreate(program);
  const calculation = await trainingHubPost<CorosWorkoutCalculation>(
    "/training/program/calculate",
    payload
  );
  if (!calculation) {
    throw new ScreenError("main.coros.noMetrics");
  }
  return applyWorkoutCalculation(payload, calculation);
}

export async function scheduleWorkoutOnDate(
  program: Record<string, unknown>,
  happenDay: string,
  sortNo?: number
): Promise<void> {
  if (!/^\d{8}$/.test(happenDay)) {
    throw new Error("happenDay must be YYYYMMDD.");
  }

  const scheduleRaw = await trainingHubGet<Record<string, unknown>>(
    "/training/schedule/query",
    {
      startDate: happenDay,
      endDate: happenDay,
      supportRestExercise: 1
    }
  );

  const maxIdInPlan = toOptionalNumber(scheduleRaw.maxIdInPlan) ?? 0;
  const idInPlan = maxIdInPlan + 1;

  const programPayload = structuredClone(program);
  programPayload.idInPlan = idInPlan;

  // The web app's add (`ct()`), placed after what the day already holds so
  // two sessions on a day do not share a position.
  const entity: Record<string, unknown> = {
    happenDay,
    idInPlan,
    sortNo: 0,
    dayNo: 0,
    sortNoInPlan: 0,
    sortNoInSchedule: sortNo ?? nextScheduleSlot(scheduleRaw, happenDay)
  };
  if (Array.isArray(programPayload.exerciseBarChart)) {
    entity.exerciseBarChart = structuredClone(programPayload.exerciseBarChart);
  }

  await trainingHubPostVoid("/training/schedule/update", {
    entities: [entity],
    programs: [programPayload],
    versionObjects: [{ id: idInPlan, status: 1 }],
    pbVersion: toOptionalNumber(program.pbVersion) || 2
  });
}

/** One past the highest `sortNoInSchedule` on `happenDay` in a schedule read; 1 on an empty day. */
function nextScheduleSlot(scheduleRaw: Record<string, unknown>, happenDay: string): number {
  const entities = extractArray(scheduleRaw, ["entities"]) ?? [];
  let highest = 0;
  for (const item of entities) {
    if (!item || typeof item !== "object") continue;
    const entity = item as Record<string, unknown>;
    if (String(entity.happenDay ?? "") !== happenDay || toOptionalNumber(entity.status) === 3) continue;
    highest = Math.max(highest, toOptionalNumber(entity.sortNoInSchedule) ?? 0);
  }
  return highest + 1;
}

/**
 * A calendar session as COROS holds it — its entity and program — read off a
 * schedule spanning `days`, with the read itself for a caller that needs more
 * of the range.
 */
async function readScheduledSession(
  entry: { planId: string; idInPlan: string },
  days: string[]
): Promise<{ entity: Record<string, unknown>; program: Record<string, unknown>; raw: Record<string, unknown> }> {
  const sorted = [...days].sort();
  const raw = await trainingHubGet<Record<string, unknown>>(
    "/training/schedule/query",
    { startDate: sorted[0]!, endDate: sorted[sorted.length - 1]!, supportRestExercise: 1 }
  );
  const entities = extractArray(raw, ["entities"]) ?? [];
  const programs = extractArray(raw, ["programs"]) ?? [];
  const { programsByIdInPlan, programsById } = buildScheduledProgramMaps(programs);
  for (const [index, item] of entities.entries()) {
    if (!item || typeof item !== "object") continue;
    const entity = item as Record<string, unknown>;
    if (toOptionalNumber(entity.status) === 3) continue;
    if (String(entity.planId ?? "") !== String(entry.planId)) continue;
    if (String(entity.idInPlan ?? "") !== String(entry.idInPlan)) continue;
    const program = resolveScheduledProgram(entity, index, programsByIdInPlan, programsById, programs);
    if (!program) throw new ScreenError("main.coros.noProgramData");
    return { entity, program, raw };
  }
  throw new ScreenError("main.coros.scheduledNotFound");
}

function readSchedule(startDay: string, endDay: string): Promise<Record<string, unknown>> {
  return trainingHubGet<Record<string, unknown>>(
    "/training/schedule/query",
    {
      startDate: startDay,
      endDate: endDay,
      supportRestExercise: 1
    }
  );
}

export async function listScheduledWorkoutEntries(
  startDay: string,
  endDay: string
): Promise<TrainingHubScheduledWorkoutEntry[]> {
  return parseScheduledWorkoutEntries(await readSchedule(startDay, endDay));
}

/** The editor's ref for a session as the calendar lists it: the ref its revision is hashed with. */
export function scheduledWorkoutEditRef(
  entry: Pick<TrainingHubScheduledWorkoutEntry, "planId" | "idInPlan" | "happenDay" | "planProgramId">
): WorkoutEditRef {
  return {
    kind: "scheduled",
    planId: entry.planId,
    idInPlan: entry.idInPlan,
    happenDay: entry.happenDay,
    planProgramId: entry.planProgramId ?? ""
  };
}

/**
 * The calendar over a range, each session with the revision `getWorkoutForEdit`
 * would give it, from the one read. A range of /training/schedule/query and a
 * single day of it return the same entity and program — probed on a real
 * account on 2026-10-28, 11 of 11 sessions over 14 and over 42 days — so Coach
 * can patch a session it has listed without reading it again.
 */
export async function listScheduledWorkoutEntriesForEdit(
  startDay: string,
  endDay: string
): Promise<Array<TrainingHubScheduledWorkoutEntry & { revision?: string }>> {
  const raw = await readSchedule(startDay, endDay);
  const entities = extractArray(raw, ["entities"]) ?? [];
  return parseScheduledWorkoutEntries(raw).map((entry) => {
    const index = scheduledEntityIndex(entities, entry);
    if (index < 0 || !entry.rawProgram) return entry;
    return {
      ...entry,
      revision: workoutEditRevision({
        ref: scheduledWorkoutEditRef(entry),
        entity: entities[index] as Record<string, unknown>,
        program: entry.rawProgram
      })
    };
  });
}

/** Where a session stands in a schedule/query answer, a removed one (status 3) never. */
function scheduledEntityIndex(
  entities: unknown[],
  ref: { planId: string; idInPlan: string; happenDay: string }
): number {
  return entities.findIndex((candidate) => {
    if (!candidate || typeof candidate !== "object") {
      return false;
    }
    const item = candidate as Record<string, unknown>;
    return (
      String(item.planId ?? "") === ref.planId &&
      String(item.idInPlan ?? "") === ref.idInPlan &&
      String(item.happenDay ?? "") === ref.happenDay &&
      toOptionalNumber(item.status) !== 3
    );
  });
}

export async function removeScheduledWorkout(entry: {
  planId: string;
  idInPlan: string;
  planProgramId?: string;
  /** Set on a session that has an activity matched to it; the web app sends it back. */
  labelId?: string;
}): Promise<void> {
  const idInPlan = entry.idInPlan;
  // The web app's delete: the version object alone, at PB_VERSION 2 whatever
  // the program's own.
  await trainingHubPostVoid("/training/schedule/update", {
    versionObjects: [
      {
        id: idInPlan,
        ...(entry.labelId !== undefined ? { labelId: entry.labelId } : {}),
        planProgramId: entry.planProgramId ?? idInPlan,
        planId: entry.planId,
        status: 3
      }
    ],
    pbVersion: 2
  });
}

export async function deleteWorkoutProgram(programId: string): Promise<void> {
  const id = String(programId ?? "").trim();
  if (!id) {
    throw new Error("A program ID is required to delete a library workout.");
  }
  await trainingHubPostVoid("/training/program/delete", [id]);
  invalidateLibraryWorkoutPrograms();
}

export async function listLibraryWorkouts(): Promise<TrainingHubLibraryWorkout[]> {
  const programs = await listLibraryWorkoutPrograms();
  return programs
    .filter((program) => program.id !== undefined && program.id !== null)
    .map((program) => libraryWorkoutOf(program, toOptionalNumber(program.createTimestamp)))
    .sort((left, right) => (right.createTimestamp ?? 0) - (left.createTimestamp ?? 0));
}

export async function duplicateLibraryWorkout(
  programId: string,
  name: string,
  targetSportType?: number
): Promise<TrainingHubLibraryWorkout> {
  assertCorosTextLimit(name.trim(), "Workout name", COROS_NAME_MAX_BYTES);
  const source = await getWorkoutProgramDetail(programId);
  if (!source) throw new ScreenError("main.coros.workoutNotLoaded");
  const sourceSport = toOptionalNumber(source.sportType);
  const targetSport = targetSportType ?? sourceSport;
  if (!sourceSport || !targetSport) throw new Error("Workout sport is unavailable.");
  const crossSport = sourceSport !== targetSport;
  const runTrailCompatible =
    (sourceSport === 1 && targetSport === 5) ||
    (sourceSport === 5 && targetSport === 1);
  if (crossSport && !runTrailCompatible) {
    throw new Error(
      "This sport conversion is not compatible with the workout's targets and intensities. Duplicate it in the same sport instead."
    );
  }
  if (
    sourceSport === 5 &&
    targetSport === 1 &&
    Array.isArray(source.exercises) &&
    source.exercises.some(
      (exercise) =>
        typeof exercise === "object" &&
        exercise !== null &&
        toOptionalNumber((exercise as Record<string, unknown>).targetType) === 8
    )
  ) {
    throw new Error(
      "Trail elevation-gain targets are not supported by Run. Remove that target before converting the workout."
    );
  }
  const duplicate = resetProgramForCreate(source);
  duplicate.name = name.trim() || corosCopyName(String(source.name ?? "Workout"));
  duplicate.sportType = targetSport;
  const created = await createWorkoutProgram(duplicate);
  return {
    ...libraryWorkoutOf(created.program, Date.now()),
    id: created.programId,
    name: String(created.program.name ?? duplicate.name)
  };
}

/** A library workout's row: its figures marked, one hidden as mostly unknown left out (`programFigures`). */
function libraryWorkoutOf(program: Record<string, unknown>, createTimestamp: number | undefined): TrainingHubLibraryWorkout {
  const figures = programFigures(program);
  return {
    id: String(program.id),
    name: pickString(program, ["name"]) ?? "Workout",
    sportType: toOptionalNumber(program.sportType),
    volume: formatUpcomingWorkoutVolume(program, figures),
    trainingLoad: resolveUpcomingWorkoutLoad(program),
    durationSeconds: figures.hideDuration ? undefined : previewFromProgram(program).durationSeconds,
    exerciseCount: toProgramFigure(program.exerciseNum),
    setCount: toProgramFigure(program.totalSets) ?? toProgramFigure(program.sets),
    createTimestamp,
    ...(figures.distanceMark ? { distanceMark: figures.distanceMark } : {}),
    ...(figures.durationMark ? { durationMark: figures.durationMark } : {})
  };
}

async function resolveWorkoutEditSource(ref: WorkoutEditRef): Promise<WorkoutEditSource> {
  if (ref.kind === "library") {
    const program = await trainingHubGet<Record<string, unknown>>(
      "/training/program/detail",
      { id: ref.programId, supportRestExercise: 1 }
    );
    return { ref, program };
  }

  if (!/^\d{8}$/.test(ref.happenDay)) {
    throw new Error("Scheduled workout date must be YYYYMMDD.");
  }
  const raw = await readSchedule(ref.happenDay, ref.happenDay);
  const entities = extractArray(raw, ["entities"]) ?? [];
  const programs = extractArray(raw, ["programs"]) ?? [];
  const entityIndex = scheduledEntityIndex(entities, ref);
  if (entityIndex < 0) {
    throw new ScreenError("main.coros.scheduledNotFound");
  }
  const entity = entities[entityIndex] as Record<string, unknown>;
  const maps = buildScheduledProgramMaps(programs);
  const program = resolveScheduledProgram(
    entity,
    entityIndex,
    maps.programsByIdInPlan,
    maps.programsById,
    programs
  );
  if (!program) {
    throw new ScreenError("main.coros.noProgram");
  }
  return { ref, entity, program };
}

async function loadWorkoutEditorAccount(): Promise<Record<string, unknown>> {
  try {
    return await readCorosAccount();
  } catch {
    return {};
  }
}

/**
 * The account's workout context as last read, however long ago — for the
 * figures Coach's tools state of a draft (`workoutFigures`: a heart-rate
 * step's distance needs the account's thresholds), worked out where nothing
 * waits on `/account/query`. Every read refreshes it; the Coach screen's own
 * (`useAthleteContext`) is the one that usually has. Forgotten with the
 * account.
 */
let lastReadEditorContext: WorkoutEditorContext | undefined;

export function lastReadWorkoutEditorContext(): WorkoutEditorContext | undefined {
  return lastReadEditorContext;
}

function remembered(context: WorkoutEditorContext): WorkoutEditorContext {
  if (context.maxHr && context.restingHr && context.lthrBpm) lastReadEditorContext = context;
  return context;
}

export async function getWorkoutEditorContext(
  unitSystem: UnitSystem = "metric"
): Promise<WorkoutEditorContext> {
  return remembered(parseWorkoutEditorContext(await loadWorkoutEditorAccount(), unitSystem));
}

async function documentFromWorkoutEditSource(
  source: WorkoutEditSource,
  unitSystem: UnitSystem = "metric"
): Promise<WorkoutEditorDocument> {
  const account = await loadWorkoutEditorAccount();
  const context = remembered(parseWorkoutEditorContext(account, unitSystem));
  const sportType = toOptionalNumber(source.program.sportType);
  const isPastOccurrence =
    source.ref.kind === "scheduled" &&
    source.ref.happenDay < formatScheduleDay(new Date());
  const supportedSport = workoutSportFromType(sportType);
  const canEdit = Boolean(supportedSport) && !isPastOccurrence;
  const draft = corosProgramToWorkoutDraft(source.program, context);
  if (draft.sport === "swim" && !draft.sportOptions?.poolLength) {
    draft.sportOptions = { ...draft.sportOptions, poolLength: context.defaultPoolLength };
  }
  if (
    (draft.sport === "indoorClimb" || draft.sport === "bouldering") &&
    !draft.sportOptions?.gradingSystem
  ) {
    draft.sportOptions = {
      ...draft.sportOptions,
      gradingSystem: context.climbSystems[draft.sport] ??
        (draft.sport === "bouldering" ? "vScale" : "yds")
    };
  }
  const estimate = corosProgramFigures(source.program);
  return {
    ref: source.ref,
    revision: workoutEditRevision(source),
    draft,
    context,
    canEdit,
    ...(estimate.distanceMeters || estimate.durationSeconds ? { estimate } : {}),
    ...(canEdit
      ? {}
      : {
          unsupportedReason: isPastOccurrence
            ? "Past scheduled workouts are read-only."
            : `COROS sport type ${sportType ?? "unknown"} is not supported by this editor.`
        })
  };
}

export async function getWorkoutForEdit(
  ref: WorkoutEditRef,
  unitSystem: UnitSystem = "metric"
): Promise<WorkoutEditorDocument> {
  return documentFromWorkoutEditSource(
    await resolveWorkoutEditSource(ref),
    unitSystem
  );
}

export async function calculateExistingWorkoutProgram(
  program: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const payload = structuredClone(program);
  const calculation = await trainingHubPost<CorosWorkoutCalculation>(
    "/training/program/calculate",
    payload
  );
  if (!calculation) {
    throw new ScreenError("main.coros.noMetrics");
  }
  return applyWorkoutCalculation(payload, calculation);
}

function workoutEditEndpointAdapter() {
  return {
    calculate: calculateExistingWorkoutProgram,
    updateLibrary: async (program: Record<string, unknown>) => {
      await trainingHubPostVoid("/training/program/update", program);
      invalidateLibraryWorkoutPrograms();
    },
    updateScheduled: (request: Record<string, unknown>) =>
      trainingHubPostVoid("/training/schedule/update", request),
    estimateScheduled: async (request: {
      entity: Record<string, unknown>;
      program: Record<string, unknown>;
    }) => {
      const estimate = await trainingHubPost<Record<string, unknown>>(
        "/training/program/estimate",
        request
      );
      if (!estimate) {
        throw new ScreenError("main.coros.noEstimate");
      }
      return estimate;
    }
  };
}

/**
 * A COROS program total, where **zero means the field is not filled in**.
 *
 * Every one of these figures — duration, distance, training load, set count —
 * is a quantity a real workout has some of, and COROS writes `0` into the ones
 * it has not computed. `/training/program/query` returns a trimmed row where
 * they are all `0`, so a plain `??` chain stops at the first field it finds
 * rather than at the first field that says anything: an hour's easy run read
 * back as a training load of nothing, and the fallbacks behind it were never
 * reached. `resolveWorkoutDistanceMeters` has always read these with `> 0`;
 * this is the same rule, named, for the fields that were not.
 */
function toProgramFigure(value: unknown): number | undefined {
  const parsed = toOptionalNumber(value);
  return parsed !== undefined && parsed > 0 ? parsed : undefined;
}

function previewFromProgram(program: Record<string, unknown>): WorkoutEditPreview {
  const { durationSeconds, distanceMeters } = corosProgramFigures(program);
  const trainingLoad =
    toProgramFigure(program.planTrainingLoad) ??
    toProgramFigure(program.trainingLoad) ??
    toProgramFigure(program.essence);
  return {
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    ...(distanceMeters !== undefined ? { distanceMeters } : {}),
    ...(trainingLoad !== undefined ? { trainingLoad } : {})
  };
}

function previewFromEstimate(raw: Record<string, unknown>): WorkoutEditPreview {
  const programPreview = previewFromProgram(raw);
  const currentDaySum = pickObject(raw, ["currentDaySum"]) ?? {};
  return {
    ...programPreview,
    ...(toOptionalNumber(currentDaySum.planCti) !== undefined
      ? { baseFitness: toOptionalNumber(currentDaySum.planCti) }
      : {}),
    ...(toOptionalNumber(currentDaySum.planAti) !== undefined
      ? { loadImpact: toOptionalNumber(currentDaySum.planAti) }
      : {}),
    ...(toOptionalNumber(currentDaySum.planTrainingLoadRatio) !== undefined
      ? {
          intensityTrendPercent:
            (toOptionalNumber(currentDaySum.planTrainingLoadRatio) ?? 0) *
            (Math.abs(toOptionalNumber(currentDaySum.planTrainingLoadRatio) ?? 0) <= 2
              ? 100
              : 1)
        }
      : {})
  };
}

export async function previewWorkoutEdit(
  ref: WorkoutEditRef,
  revision: string,
  draft: RunWorkoutEditorDraft,
  unitSystem: UnitSystem = "metric"
): Promise<WorkoutEditPreview> {
  // Validated in workoutDraftToCorosProgram, against the source's own text.
  const source = await resolveWorkoutEditSource(ref);
  if (ref.kind === "scheduled" && ref.happenDay < formatScheduleDay(new Date())) {
    throw new ScreenError("main.coros.pastReadOnly");
  }
  if (workoutEditRevision(source) !== revision) {
    throw new ScreenError("main.coros.changedReload");
  }
  const context = parseWorkoutEditorContext(
    await loadWorkoutEditorAccount(),
    unitSystem
  );
  const program = workoutDraftToCorosProgram(
    source.program,
    draft,
    context,
    await workoutEditCatalog(draft)
  );

  const result = await runWorkoutEditPreview(
    ref,
    source.entity,
    program,
    workoutEditEndpointAdapter()
  );
  return ref.kind === "scheduled"
    ? previewFromEstimate(result as Record<string, unknown>)
    : previewFromProgram(result as Record<string, unknown>);
}

async function verifyWorkoutEdit(
  ref: WorkoutEditRef,
  expected: RunWorkoutEditorDraft,
  calculated: Record<string, unknown>
): Promise<WorkoutEditSource | undefined> {
  const totalsMatch = (actual: Record<string, unknown>): boolean => {
    const fieldPairs: Array<[unknown, unknown]> = [
      [calculated.distance, actual.distance],
      [calculated.duration, actual.duration],
      [calculated.trainingLoad, actual.trainingLoad],
      [calculated.sets ?? calculated.totalSets, actual.sets ?? actual.totalSets]
    ];
    return fieldPairs.every(([expectedValue, actualValue]) => {
      const expectedNumber = toOptionalNumber(expectedValue);
      if (expectedNumber === undefined) {
        return true;
      }
      const actualNumber = toOptionalNumber(actualValue);
      return actualNumber !== undefined && Math.abs(expectedNumber - actualNumber) < 0.01;
    });
  };
  const delays = [0, 250, 600, 1_200];
  for (const waitMs of delays) {
    if (waitMs > 0) {
      await delay(waitMs);
    }
    try {
      const source = await resolveWorkoutEditSource(ref);
      if (workoutDraftsMatch(expected, source.program) && totalsMatch(source.program)) {
        return source;
      }
    } catch {
      // COROS is eventually consistent after updates; retry the read only.
    }
  }
  return undefined;
}

export async function saveWorkoutEdit(
  ref: WorkoutEditRef,
  revision: string,
  draft: RunWorkoutEditorDraft,
  unitSystem: UnitSystem = "metric"
): Promise<WorkoutEditSaveResult> {
  // Validated in workoutDraftToCorosProgram, against the source's own text.
  const source = await resolveWorkoutEditSource(ref);
  if (ref.kind === "scheduled" && ref.happenDay < formatScheduleDay(new Date())) {
    throw new ScreenError("main.coros.pastReadOnly");
  }
  if (!workoutSportFromType(source.program.sportType)) {
    throw new ScreenError("main.coros.sportUnsupported", { type: String(source.program.sportType) });
  }
  if (workoutEditRevision(source) !== revision) {
    throw new ScreenError("main.coros.changedReloadSave");
  }

  const context = parseWorkoutEditorContext(
    await loadWorkoutEditorAccount(),
    unitSystem
  );
  const edited = workoutDraftToCorosProgram(
    source.program,
    draft,
    context,
    await workoutEditCatalog(draft)
  );
  const calculated = await runWorkoutEditWrite(
    ref,
    source.entity,
    edited,
    workoutEditEndpointAdapter()
  );

  const verifiedSource = await verifyWorkoutEdit(ref, draft, calculated);
  let latestSource = verifiedSource;
  if (!latestSource) {
    try {
      latestSource = await resolveWorkoutEditSource(ref);
    } catch {
      latestSource = {
        ref,
        ...(source.entity ? { entity: source.entity } : {}),
        program: calculated
      };
    }
  }
  return {
    verified: Boolean(verifiedSource),
    ...(!verifiedSource
      ? {
          warning:
            "COROS accepted the save, but the updated workout could not be verified yet. The view was refreshed."
        }
      : {}),
    document: await documentFromWorkoutEditSource(latestSource, unitSystem)
  };
}

export async function scheduleLibraryWorkout(
  programId: string,
  happenDay: string
): Promise<void> {
  const id = String(programId);
  const program =
    (await getWorkoutProgramDetail(id)) ??
    (await findLibraryWorkoutById(id));
  if (!program) {
    throw new ScreenError("main.coros.libraryNotFound");
  }
  await scheduleWorkoutOnDate(libraryProgramForCalendar(program), happenDay);
}

/**
 * One plan session as the full COROS program a plan write carries.
 *
 * `/training/plan/add` and `update` take each session as a complete program —
 * what `/training/program/detail` answers, or what `calculate` answers for one
 * built here — and COROS gives it an id of its own inside the plan. So this is
 * the schedule path's own payload, calculated and not written anywhere, and an
 * unresolved exercise refuses it as a schedule write does: it would put the
 * wrong movement on the watch.
 *
 * A plan save builds its sessions one after another, so it reads the editor
 * context once (`getWorkoutEditorContext`) and hands it to each; without it
 * every session read the account again.
 */
export async function buildCalculatedPlanProgram(
  entryInput: PlanWorkoutEntryInput,
  unitSystem: UnitSystem = "metric",
  context?: WorkoutEditorContext
): Promise<Record<string, unknown>> {
  const entry = toPlanWorkoutEntry(entryInput);
  const exerciseResolution = await resolveTrainingPlanExercises({
    name: entry.name,
    workouts: [entry]
  });
  if (exerciseResolution.issues.length > 0) {
    throw new Error(exerciseResolution.issues.map((issue) => issue.message).join(" "));
  }
  const resolvedEntry = exerciseResolution.draft.workouts[0]!;
  return calculateWorkoutProgram(
    buildWorkoutPayloadFromEntry(
      resolvedEntry,
      context ?? (await getWorkoutEditorContext(unitSystem)),
      exerciseResolution.catalog
    )
  );
}

export async function createAndScheduleWorkout(
  entryInput: PlanWorkoutEntryInput,
  happenDay: string,
  unitSystemOrSave: UnitSystem | boolean = "metric",
  saveToLibrary = false
): Promise<{ programId?: string }> {
  const unitSystem = normalizeUnitSystem(unitSystemOrSave);
  if (typeof unitSystemOrSave === "boolean") {
    saveToLibrary = unitSystemOrSave;
  }
  const entry = toPlanWorkoutEntry(entryInput);
  const exerciseResolution = await resolveTrainingPlanExercises({
    name: entry.name,
    workouts: [entry]
  });
  if (exerciseResolution.issues.length > 0) {
    throw new Error(exerciseResolution.issues.map((issue) => issue.message).join(" "));
  }
  const resolvedEntry = exerciseResolution.draft.workouts[0]!;
  const context = parseWorkoutEditorContext(
    await loadWorkoutEditorAccount(),
    unitSystem
  );
  const payload = buildWorkoutPayloadFromEntry(resolvedEntry, context, exerciseResolution.catalog);
  // Schedule a calculated full payload, not the library query summary. The
  // summary omits fields needed by simple and structured workouts.
  let program: Record<string, unknown>;
  let programId: string | undefined;

  if (saveToLibrary) {
    const created = await createWorkoutProgram(payload);
    programId = created.programId;
    program = created.program;
  } else {
    program = await calculateWorkoutProgram(payload);
  }

  await scheduleWorkoutOnDate(program, happenDay, entryInput.sort_no);
  return { programId };
}

/**
 * Moves a calendar session to another day, in place: one `schedule/update`
 * carrying the session's own entity on its new day, `status 2` — the web
 * app's `sportMove`. It keeps the session's `idInPlan`, and a session of a
 * plan on the calendar stays that plan's session: COROS moves it in the
 * running copy too (verified on the live account 2026-10-20, the copy's
 * `dayNo` moved and its version rose).
 *
 * The app used to add the session again and delete the original, because a
 * probe of `status 2` had been refused with 17004 — that probe sent a
 * stripped entity. The add-then-delete cost four requests, gave the session a
 * new identity, and took a plan's session out of its plan.
 */
export async function rescheduleScheduledWorkout(
  entry: {
    planId: string;
    idInPlan: string;
    planProgramId?: string;
    happenDay: string;
  },
  newHappenDay: string
): Promise<void> {
  if (!/^\d{8}$/.test(newHappenDay)) {
    throw new Error("newHappenDay must be YYYYMMDD.");
  }
  if (newHappenDay === entry.happenDay) {
    return;
  }
  if (newHappenDay < formatScheduleDay(new Date())) {
    throw new ScreenError("main.coros.beforeToday");
  }

  const { entity, program, raw } = await readScheduledSession(entry, [entry.happenDay, newHappenDay]);
  const moved: Record<string, unknown> = {
    ...structuredClone(entity),
    happenDay: typeof entity.happenDay === "number" ? Number(newHappenDay) : newHappenDay,
    sortNoInSchedule: nextScheduleSlot(raw, newHappenDay)
  };
  await trainingHubPostVoid("/training/schedule/update", {
    entities: [moved],
    programs: [program],
    versionObjects: [{
      type: 0,
      id: entity.idInPlan,
      status: 2,
      planId: entity.planId,
      planProgramId: entity.planProgramId
    }],
    pbVersion: 2
  });
}

/**
 * Puts another workout in a calendar session's place: the web app's edit of
 * an occurrence (`status 2`), one request, so the session keeps its
 * `idInPlan` — and, on a plan running on the calendar, its place in the plan
 * — and nothing is left half done. `program` is a calculated program; it is
 * written as the row it replaces (`withProgramIdentity`).
 */
export async function replaceScheduledWorkout(
  entry: { planId: string; idInPlan: string; happenDay: string },
  program: Record<string, unknown>
): Promise<void> {
  const { entity, program: stored } = await readScheduledSession(entry, [entry.happenDay]);
  const replacement = withProgramIdentity(program, stored);
  replacement.idInPlan = stored.idInPlan ?? entity.idInPlan;
  replacement.planId = stored.planId ?? entity.planId;
  delete replacement.happenDay;
  await trainingHubPostVoid("/training/schedule/update", {
    entities: [structuredClone(entity)],
    programs: [replacement],
    versionObjects: [{
      id: entity.idInPlan,
      status: 2,
      planProgramId: entity.planProgramId,
      planId: entity.planId
    }],
    pbVersion: toOptionalNumber(replacement.pbVersion) || 2
  });
}

export async function deleteWorkout(options: {
  target: "scheduled" | "library" | "both";
  schedule_date?: string;
  workout_name?: string;
  program_id?: string;
  plan_id?: string;
  id_in_plan?: string;
  plan_program_id?: string;
}): Promise<DeleteWorkoutResult> {
  const target = options.target;
  const scheduleDate = options.schedule_date
    ? String(options.schedule_date).replace(/-/g, "")
    : undefined;
  const workoutName = options.workout_name?.trim();
  const programId = options.program_id?.trim();

  let removedFromSchedule = false;
  let removedFromLibrary = false;
  let resolvedProgramId = programId;
  let resolvedName = workoutName;

  if (target === "scheduled" || target === "both") {
    let scheduleEntry: TrainingHubScheduledWorkoutEntry | undefined;

    if (options.plan_id && options.id_in_plan) {
      const entries = scheduleDate
        ? await listScheduledWorkoutEntries(scheduleDate, scheduleDate)
        : await listScheduledWorkoutEntries(
            formatScheduleDay(new Date()),
            formatScheduleDay(
              new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)
            )
          );
      scheduleEntry = entries.find(
        (entry) =>
          entry.planId === String(options.plan_id) &&
          entry.idInPlan === String(options.id_in_plan)
      );
    } else if (scheduleDate && workoutName) {
      const entries = await listScheduledWorkoutEntries(
        scheduleDate,
        scheduleDate
      );
      const matches = entries.filter((entry) => entry.name === workoutName);
      if (matches.length > 1) {
        throw new Error(
          `Multiple scheduled workouts named "${workoutName}" on ${scheduleDate}. ` +
            "Use plan_id and id_in_plan to disambiguate."
        );
      }
      scheduleEntry = matches[0];
    } else {
      throw new Error(
        "Scheduled delete requires schedule_date + workout_name, or plan_id + id_in_plan."
      );
    }

    if (!scheduleEntry) {
      throw new ScreenError("main.coros.scheduledNotOnCalendar");
    }

    await removeScheduledWorkout({
      planId: scheduleEntry.planId,
      idInPlan: scheduleEntry.idInPlan,
      planProgramId: scheduleEntry.planProgramId
    });
    removedFromSchedule = true;
    resolvedName = resolvedName ?? scheduleEntry.name;
    resolvedProgramId = resolvedProgramId ?? scheduleEntry.programId;
  }

  if (target === "library" || target === "both") {
    let libraryId = resolvedProgramId;
    if (!libraryId && workoutName) {
      const found = await findLibraryWorkoutByName(workoutName);
      libraryId =
        found?.id !== undefined && found.id !== null
          ? String(found.id)
          : undefined;
      resolvedName = resolvedName ?? (found?.name as string | undefined);
    }

    if (!libraryId) {
      if (target === "library") {
        throw new ScreenError("main.coros.libraryNotFound");
      }
    } else {
      await deleteWorkoutProgram(libraryId);
      removedFromLibrary = true;
      resolvedProgramId = libraryId;
    }
  }

  const parts: string[] = [];
  if (removedFromSchedule) {
    parts.push("removed from calendar");
  }
  if (removedFromLibrary) {
    parts.push("removed from library");
  }
  if (parts.length === 0) {
    throw new ScreenError("main.coros.nothingDeleted");
  }

  return {
    removedFromSchedule,
    removedFromLibrary,
    workoutName: resolvedName,
    scheduleDate,
    programId: resolvedProgramId,
    message: `Workout ${parts.join(" and ")}.`
  };
}

export function parseScheduledWorkoutEntries(
  raw: Record<string, unknown>
): TrainingHubScheduledWorkoutEntry[] {
  const entities = extractArray(raw, ["entities"]) ?? [];
  const programs = extractArray(raw, ["programs"]) ?? [];
  const { programsByIdInPlan, programsById } = buildScheduledProgramMaps(programs);

  const entries: TrainingHubScheduledWorkoutEntry[] = [];

  entities.forEach((item, index) => {
    if (!item || typeof item !== "object") {
      return;
    }

    const entity = item as Record<string, unknown>;
    const status = toOptionalNumber(entity.status);

    if (status === 3) {
      return;
    }

    const happenDay = String(entity.happenDay ?? "");
    if (!/^\d{8}$/.test(happenDay)) {
      return;
    }

    const idInPlan = String(entity.idInPlan ?? "");
    const planProgramId = String(entity.planProgramId ?? "");
    const planId = String(entity.planId ?? "");
    const program = resolveScheduledProgram(
      entity,
      index,
      programsByIdInPlan,
      programsById,
      programs
    );

    entries.push({
      planId,
      idInPlan,
      planProgramId,
      happenDay,
      name: resolveUpcomingWorkoutName(program, entity),
      programId:
        program?.id !== undefined && program.id !== null
          ? String(program.id)
          : planProgramId || undefined,
      sportType: toOptionalNumber(program?.sportType ?? entity.sportType),
      sortNo: toOptionalNumber(entity.sortNoInSchedule ?? entity.sortNo),
      volume: formatUpcomingWorkoutVolume(program),
      trainingLoad: resolveUpcomingWorkoutLoad(program),
      ...scheduledWorkoutDescription(program),
      ...completedActivityOf(entity),
      exercises: parseScheduledExercises(program),
      rawProgram: program
    });
  });

  return entries.sort((left, right) => {
    if (left.happenDay !== right.happenDay) {
      return left.happenDay.localeCompare(right.happenDay);
    }
    return (left.sortNo ?? 0) - (right.sortNo ?? 0);
  });
}

function toPlanWorkoutEntry(entry: PlanWorkoutEntryInput): PlanWorkoutEntry {
  return {
    key: entry.key,
    name: entry.name,
    description: entry.description,
    sport: entry.sport ?? "run",
    sport_options: entry.sport_options,
    steps: entry.steps as PlanWorkoutEntry["steps"],
    distance_km: entry.distance_km,
    schedule_date: entry.schedule_date,
    sort_no: entry.sort_no,
    save_to_library: entry.save_to_library
  };
}

function exerciseCatalogRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.flatMap(exerciseCatalogRows);
  }
  if (!value || typeof value !== "object") return [];
  const object = value as Record<string, unknown>;
  const looksLikeExercise = ["id", "originId", "exerciseId"].some(
    (key) => object[key] !== undefined
  ) && ["name", "nameText", "displayName", "exerciseName"].some(
    (key) => object[key] !== undefined
  );
  return [
    ...(looksLikeExercise ? [object] : []),
    ...["list", "rows", "data", "exercises", "records"].flatMap((key) =>
      exerciseCatalogRows(object[key])
    )
  ];
}

const workoutExerciseCatalogCache = new Map<
  string,
  { expiresAt: number; rows: Record<string, unknown>[] }
>();

/**
 * A catalog row named as COROS's own app names it (`corosExerciseName`).
 *
 * Read alone, a row is named off `overview`, a `sid_…` key that is not the
 * name: T1173 came out "Lower Oblique Load Roll" for COROS's Decline Weighted
 * Crunch, and T1016's is Chinese text, so it came out as the bare code. COROS's
 * locale table names them, so its words are put on the row as `displayName`,
 * which `workoutExerciseName` reads first and which every reader of the
 * catalog (picker, search, name resolution, Coach) therefore shares. A row the
 * table does not name keeps the name it had.
 */
export function nameFromCorosLocale(row: Record<string, unknown>): Record<string, unknown> {
  const key = typeof row.name === "string" ? row.name.trim() : "";
  if (!/^[TS]\d+$/i.test(key)) return row;
  const words = corosExerciseName(key, corosText(key));
  return words && words !== workoutExerciseName(row) ? { ...row, displayName: words } : row;
}

async function loadWorkoutExerciseCatalog(sport: WorkoutSport): Promise<Record<string, unknown>[]> {
  if (sport !== "strength" && sport !== "hyrox") return [];
  const auth = getStoredAuth();
  const catalogSport = workoutSportTypeForService(sport);
  const cacheKey = `${auth?.userId ?? "anonymous"}:${catalogSport}`;
  const cached = workoutExerciseCatalogCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.rows;
  }
  const raw = await trainingHubGet<unknown>("/training/exercise/query", {
    sportType: catalogSport,
    ...(auth?.userId ? { userId: auth.userId } : {}),
    keyword: ""
  });
  // The load puts a copy on disk in memory before it awaits anything, so only a
  // machine that has never had the table waits for the CDN — a stale copy is
  // refreshed behind the picker rather than holding it up to 15 s.
  const locale = loadCorosLocale().catch(() => undefined);
  if (!hasCorosLocaleTable()) await locale;
  const rows = exerciseCatalogRows(raw).map(nameFromCorosLocale);
  workoutExerciseCatalogCache.set(cacheKey, {
    expiresAt: Date.now() + WORKOUT_CACHE_MS,
    rows
  });
  return rows;
}

/**
 * The catalog an edited workout's movements are written from. Only a sport
 * whose steps are movements has one; a read that fails leaves the editor to
 * keep each movement by its id, which it does without inventing muscles.
 */
async function workoutEditCatalog(
  draft: RunWorkoutEditorDraft
): Promise<CorosExerciseCatalog | undefined> {
  if (draft.sport !== "strength" && draft.sport !== "hyrox") return undefined;
  try {
    return catalogIndex(await loadWorkoutExerciseCatalog(draft.sport));
  } catch {
    return undefined;
  }
}

export async function listWorkoutExercises(
  sport: WorkoutSport
): Promise<WorkoutExerciseOption[]> {
  const catalog = await loadWorkoutExerciseCatalog(sport);
  return [...new Map(catalog.flatMap((row) => {
    const option = workoutExerciseOption(row);
    if (!option) return [];
    // Put on the option, never on the row: a row is cloned into the steps
    // written to COROS, and a field of ours would ride along.
    const description = corosExerciseDescription(option.corosKey);
    return [[option.id, description ? { ...option, description } : option] as const];
  })).values()].sort((left, right) => left.name.localeCompare(right.name));
}

export async function searchWorkoutExercises(
  sport: WorkoutSport,
  input: WorkoutExerciseSearchInput
): Promise<WorkoutExerciseSearchResult[]> {
  return searchWorkoutExerciseCatalog(await loadWorkoutExerciseCatalog(sport), input);
}

export interface TrainingPlanExerciseResolutionIssue {
  workoutKey: string;
  workoutName: string;
  sport: WorkoutSport;
  exerciseName: string;
  candidates: string[];
  reason: "ambiguous" | "unavailable";
  message: string;
}

export async function resolveTrainingPlanExercises(
  draft: CorosTrainingPlanDraft
): Promise<{
  draft: CorosTrainingPlanDraft;
  issues: TrainingPlanExerciseResolutionIssue[];
  /**
   * The catalog rows the movements were found in. A step is written from its
   * row (`buildWorkoutPayloadFromEntry`'s `catalog`), which is what carries the
   * muscles COROS draws a session's muscle map from.
   */
  catalog: CorosExerciseCatalog;
}> {
  const resolved = structuredClone(draft);
  const issues: TrainingPlanExerciseResolutionIssue[] = [];
  const catalogs = new Map<WorkoutSport, Promise<Record<string, unknown>[]>>();
  const catalogFor = (sport: WorkoutSport): Promise<Record<string, unknown>[]> => {
    let catalog = catalogs.get(sport);
    if (!catalog) {
      catalog = loadWorkoutExerciseCatalog(sport);
      catalogs.set(sport, catalog);
    }
    return catalog;
  };

  for (const entry of resolved.workouts) {
    const sport = entry.sport ?? "run";
    const capability = WORKOUT_SPORT_CAPABILITIES[sport];
    if (!capability?.requiresExercise || !entry.steps?.length) continue;
    const plainSteps = entry.steps.flatMap((step) =>
      "repeat" in step ? step.steps : [step]
    );
    const exerciseSteps = plainSteps.filter(
      (step) => isTrainingKind(step.kind) && (step.exercise_id || step.exercise_name)
    );
    if (!exerciseSteps.length) continue;
    const catalog = await catalogFor(sport);

    for (const step of exerciseSteps) {
      const requestedId = step.exercise_id?.trim();
      const exerciseName = step.exercise_name?.trim() || (requestedId ? `ID ${requestedId}` : "Exercise");
      const idMatch = requestedId
        ? catalog.find((row) => workoutExerciseId(row) === requestedId)
        : undefined;
      const resolution = idMatch || !step.exercise_name
        ? { match: idMatch, candidates: [] }
        : resolveWorkoutExerciseName(catalog, step.exercise_name);
      const match = resolution.match;
      const id = match ? workoutExerciseId(match) : undefined;
      if (!match || !id) {
        const reason = resolution.candidates.length > 0 ? "ambiguous" : "unavailable";
        issues.push({
          workoutKey: entry.key,
          workoutName: entry.name,
          sport,
          exerciseName,
          candidates: resolution.candidates,
          reason,
          message: reason === "ambiguous"
            ? `Exercise "${exerciseName}" in "${entry.name}" is ambiguous. Choose one of: ${resolution.candidates.join(", ")}.`
            : `Exercise "${exerciseName}" in "${entry.name}" is unavailable in the COROS ${capability.label} catalog.`
        });
        continue;
      }
      step.exercise_id = id;
      step.exercise_name = workoutExerciseName(match) || exerciseName;
      const exerciseKind = toOptionalNumber(match.exerciseKind);
      if (exerciseKind !== undefined) step.exercise_kind = exerciseKind;
    }
  }

  const rows: Record<string, unknown>[] = [];
  for (const catalog of catalogs.values()) rows.push(...(await catalog));
  return { draft: resolved, issues, catalog: catalogIndex(rows) };
}

function workoutSportTypeForService(sport: keyof typeof WORKOUT_SPORT_CAPABILITIES): number {
  // HYROX functional stations use COROS's Strength exercise catalog.
  return sport === "hyrox" ? 4 : WORKOUT_SPORT_CAPABILITIES[sport].sportType;
}

/**
 * An upload COROS stopped part-way through: the sessions in `written` are on
 * COROS already — in the library, on the calendar — and the rest are not.
 * Each session is its own request, so a failure on the fifth leaves four
 * behind, and a caller that retried the whole upload would write those four
 * twice.
 */
export class PartialUploadError extends Error {
  constructor(
    message: string,
    readonly written: UploadPlanResult["entries"],
    readonly workoutsCreated: number,
    readonly workoutsScheduled: number
  ) {
    super(message);
    this.name = "PartialUploadError";
  }
}

export async function uploadTrainingPlan(
  draftInput: CorosTrainingPlanDraftInput,
  unitSystem: UnitSystem = "metric"
): Promise<UploadPlanResult> {
  const draft: CorosTrainingPlanDraft = {
    name: draftInput.name,
    workouts: draftInput.workouts.map(toPlanWorkoutEntry)
  };

  const validation = validatePlanDraft(draft);
  if (!validation.ok) {
    throw new Error(validation.errors.join(" "));
  }

  const exerciseResolution = await resolveTrainingPlanExercises(draft);
  if (exerciseResolution.issues.length > 0) {
    throw new Error(exerciseResolution.issues.map((issue) => issue.message).join(" "));
  }
  const resolvedDraft = exerciseResolution.draft;

  const existingByDate = await loadExistingScheduleDates(resolvedDraft);
  const entries: UploadPlanResultEntry[] = [];
  let workoutsCreated = 0;
  let workoutsScheduled = 0;
  const libraryPrograms = new Map<
    string,
    { programId: string; program: Record<string, unknown> }
  >();
  const calculatedPrograms = new Map<string, Record<string, unknown>>();
  const context = parseWorkoutEditorContext(
    await loadWorkoutEditorAccount(),
    unitSystem
  );

  for (const entry of resolvedDraft.workouts) {
    try {
      await uploadOneWorkout(entry);
    } catch (cause) {
      if (!entries.length && !workoutsCreated) throw cause;
      throw new PartialUploadError(
        cause instanceof Error ? cause.message : String(cause),
        entries,
        workoutsCreated,
        workoutsScheduled
      );
    }
  }

  return {
    planName: draft.name,
    workoutsCreated,
    workoutsScheduled,
    entries
  };

  async function uploadOneWorkout(entry: (typeof resolvedDraft.workouts)[number]): Promise<void> {
    const payload = buildWorkoutPayloadFromEntry(entry, context, exerciseResolution.catalog);
    const workoutSignature = JSON.stringify(payload);
    const saveToLibrary = entry.save_to_library !== false;
    // Schedule a calculated full payload, not the library query summary. The
    // summary omits fields needed by simple and structured workouts.
    let program: Record<string, unknown>;
    let programId: string | undefined;

    if (saveToLibrary) {
      let created = libraryPrograms.get(workoutSignature);
      if (!created) {
        created = await createWorkoutProgram(payload);
        libraryPrograms.set(workoutSignature, created);
        workoutsCreated += 1;
      }
      programId = created.programId;
      program = structuredClone(created.program);
    } else {
      let calculated = calculatedPrograms.get(workoutSignature);
      if (!calculated) {
        calculated = await calculateWorkoutProgram(payload);
        calculatedPrograms.set(workoutSignature, calculated);
      }
      program = structuredClone(calculated);
    }

    if (entry.schedule_date) {
      if (existingByDate.get(entry.schedule_date)?.length) {
        // Still schedule — user confirmed via UI; conflict was shown in preview.
      }
      await scheduleWorkoutOnDate(program, entry.schedule_date, entry.sort_no);
      workoutsScheduled += 1;
      entries.push({
        key: entry.key,
        name: entry.name,
        date: entry.schedule_date,
        programId,
        scheduled: true,
        savedToLibrary: saveToLibrary
      });
    } else {
      entries.push({
        key: entry.key,
        name: entry.name,
        programId,
        scheduled: false,
        savedToLibrary: saveToLibrary
      });
    }
  }
}

export async function createLibraryWorkout(
  entry: PlanWorkoutEntryInput,
  unitSystem: UnitSystem = "metric"
): Promise<{ programId?: string }> {
  const result = await uploadTrainingPlan(
    {
      name: entry.name,
      workouts: [
        {
          ...entry,
          key: entry.key || `library-${Date.now()}`,
          schedule_date: undefined,
          save_to_library: true
        }
      ]
    },
    unitSystem
  );
  return { programId: result.entries[0]?.programId };
}

async function loadExistingScheduleDates(
  draft: CorosTrainingPlanDraft
): Promise<Map<string, string[]>> {
  const dates = [
    ...new Set(
      draft.workouts
        .map((entry) => entry.schedule_date)
        .filter((day): day is string => Boolean(day))
    )
  ].sort();

  if (dates.length === 0) {
    return new Map();
  }

  const startDay = dates[0]!;
  const endDay = dates[dates.length - 1]!;
  const raw = await trainingHubGet<Record<string, unknown>>(
    "/training/schedule/query",
    {
      startDate: startDay,
      endDate: endDay,
      supportRestExercise: 1
    }
  );

  const workouts = parseUpcomingWorkouts(raw, startDay);
  const byDate = new Map<string, string[]>();

  for (const workout of workouts) {
    const list = byDate.get(workout.happenDay) ?? [];
    list.push(workout.name);
    byDate.set(workout.happenDay, list);
  }

  return byDate;
}

async function trainingHubPost<T>(
  path: string,
  body: unknown,
  options?: { allowEmptyData?: boolean }
): Promise<T | undefined> {
  return trainingHubFetch<T>(path, {
    method: "POST",
    body: JSON.stringify(body),
    allowEmptyData: options?.allowEmptyData
  });
}

async function trainingHubPostVoid(path: string, body: unknown): Promise<void> {
  await trainingHubPost(path, body, { allowEmptyData: true });
}

/**
 * The athlete's whole workout library, held between reads.
 *
 * `/training/program/query` has no paging and no filter — it answers with
 * every program the account owns — and four callers each paid a full round
 * trip for it: the Calendar's Workout Library panel, the Add-to-calendar
 * library tab, and the by-id and by-name lookups the write paths fall back
 * on. Opening that panel twice in a minute fetched the same list twice, and
 * the wait was the first thing the panel showed.
 *
 * **Every write this app makes drops it**, at the three endpoints that change
 * a program — add, update, delete — rather than at each call site, so a path
 * that learns to write cannot forget to. That is what lets `createWorkoutProgram`
 * look its own new workout up by name immediately afterwards. The TTL is for
 * the changes this process is never told about: a workout built in the COROS
 * app on the phone. See `WORKOUT_CACHE_MS` for why it is an hour and why
 * nothing shorter would be more correct.
 *
 * It holds the **promise**, not the rows, so two panels opening together share
 * one request instead of racing two. A rejected one is dropped rather than
 * replayed for an hour: a failed fetch is not an answer.
 */
let libraryProgramsCache:
  | { key: string; expiresAt: number; programs: Promise<Record<string, unknown>[]> }
  | undefined;

/** The library list is read again on its next use — what a check before a write needs. */
export function invalidateLibraryWorkoutPrograms(): void {
  libraryProgramsCache = undefined;
}

/**
 * Drop everything held about workouts, because the athlete asked.
 *
 * The one way past `WORKOUT_CACHE_MS` short of waiting it out. It clears
 * rather than refetches: the panel that asked is about to read, and a fetch
 * started here would be a second request racing the one it is about to make.
 *
 * The renderer keeps the movement catalog for the life of its window, so a
 * surface offering this has to drop that copy too — clearing only this side
 * leaves the exercise names exactly as stale as they were.
 */
export function refreshWorkoutCaches(): void {
  invalidateLibraryWorkoutPrograms();
  workoutExerciseCatalogCache.clear();
}

async function listLibraryWorkoutPrograms(): Promise<Record<string, unknown>[]> {
  const key = getStoredAuth()?.userId ?? "anonymous";
  const cached = libraryProgramsCache;
  if (cached && cached.key === key && cached.expiresAt > Date.now()) {
    return cached.programs;
  }

  const programs = (async () => {
    const data = await trainingHubPost<unknown>("/training/program/query", {});
    return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  })();
  const entry = {
    key,
    expiresAt: Date.now() + WORKOUT_CACHE_MS,
    programs
  };
  libraryProgramsCache = entry;
  void programs.catch(() => {
    if (libraryProgramsCache === entry) {
      libraryProgramsCache = undefined;
    }
  });

  return programs;
}

/**
 * One program row, copied out of the cache.
 *
 * `listLibraryWorkouts` builds fresh objects and never touches these, but a
 * caller handed a row does own it — `scheduleLibraryWorkout` passes one
 * straight into the payload builder — and a row mutated in place would be the
 * row every later read gets back.
 */
function detachProgram(
  program: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  return program ? (structuredClone(program) as Record<string, unknown>) : undefined;
}

async function findLibraryWorkoutById(
  programId: string
): Promise<Record<string, unknown> | undefined> {
  const programs = await listLibraryWorkoutPrograms();
  return detachProgram(
    programs.find((program) => String(program.id ?? "") === programId)
  );
}

export async function getWorkoutProgramDetail(
  programId: string
): Promise<Record<string, unknown> | undefined> {
  try {
    return await trainingHubGet<Record<string, unknown>>(
      "/training/program/detail",
      { id: programId, supportRestExercise: 1 }
    );
  } catch {
    return undefined;
  }
}

async function findLibraryWorkoutByName(
  name: string
): Promise<Record<string, unknown> | undefined> {
  const programs = await listLibraryWorkoutPrograms();
  const matches = programs.filter((program) => program.name === name);
  if (matches.length === 0) {
    return undefined;
  }

  return detachProgram(
    matches.sort((left, right) => {
      const leftTs = toOptionalNumber(left.createTimestamp) ?? 0;
      const rightTs = toOptionalNumber(right.createTimestamp) ?? 0;
      return rightTs - leftTs;
    })[0]
  );
}

function upcomingScheduleDateRange(days: number): {
  startDay: string;
  endDay: string;
} {
  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + Math.max(0, days - 1));

  return {
    startDay: formatScheduleDay(start),
    endDay: formatScheduleDay(end)
  };
}

function formatScheduleDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

export function parseUpcomingWorkouts(
  raw: Record<string, unknown>,
  todayDay: string
): TrainingHubUpcomingWorkout[] {
  const entities = extractArray(raw, ["entities"]) ?? [];
  const programs = extractArray(raw, ["programs"]) ?? [];
  const { programsByIdInPlan, programsById } = buildScheduledProgramMaps(programs);

  const workouts: TrainingHubUpcomingWorkout[] = [];

  entities.forEach((item, index) => {
    if (!item || typeof item !== "object") {
      return;
    }

    const entity = item as Record<string, unknown>;
    const status = toOptionalNumber(entity.status);

    if (status === 3) {
      return;
    }

    const happenDay = String(entity.happenDay ?? "");

    if (!/^\d{8}$/.test(happenDay) || happenDay < todayDay) {
      return;
    }

    const program = resolveScheduledProgram(
      entity,
      index,
      programsByIdInPlan,
      programsById,
      programs
    );

    const figures = programFigures(program);
    workouts.push({
      happenDay,
      name: resolveUpcomingWorkoutName(program, entity),
      volume: formatUpcomingWorkoutVolume(program, figures),
      trainingLoad: resolveUpcomingWorkoutLoad(program),
      durationSeconds: program && !figures.hideDuration
        ? (toProgramFigure(program.estimatedTime) ?? toProgramFigure(program.duration))
        : undefined,
      distanceMeters: resolveUpcomingWorkoutDistanceMeters(program, figures),
      ...programFigureFields(figures),
      sportType: toOptionalNumber(program?.sportType),
      sortNo: toOptionalNumber(entity.sortNoInSchedule ?? entity.sortNo),
      ...scheduledWorkoutDescription(program),
      ...completedActivityOf(entity),
      exercises: parseScheduledExercises(program)
    });
  });

  return workouts.sort((left, right) => {
    if (left.happenDay !== right.happenDay) {
      return left.happenDay.localeCompare(right.happenDay);
    }

    return (left.sortNo ?? 0) - (right.sortNo ?? 0);
  });
}

/**
 * Index schedule/query programs for entity lookup. `idInPlan` values repeat
 * across plans (the response can merge a training plan with the user's ad-hoc
 * schedule plan), so programs are additionally keyed by `planId|idInPlan`.
 */
function buildScheduledProgramMaps(programs: Record<string, unknown>[]): {
  programsByIdInPlan: Map<string, Record<string, unknown>>;
  programsById: Map<string, Record<string, unknown>>;
} {
  const programsByIdInPlan = new Map<string, Record<string, unknown>>();
  const programsById = new Map<string, Record<string, unknown>>();

  for (const item of programs) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const program = item as Record<string, unknown>;
    const idInPlan = program.idInPlan;

    if (idInPlan !== undefined && idInPlan !== null) {
      const planId = program.planId;
      if (planId !== undefined && planId !== null) {
        programsByIdInPlan.set(`${planId}|${idInPlan}`, program);
      }
      if (!programsByIdInPlan.has(String(idInPlan))) {
        programsByIdInPlan.set(String(idInPlan), program);
      }
    }

    if (program.id !== undefined && program.id !== null) {
      programsById.set(String(program.id), program);
    }
  }

  return { programsByIdInPlan, programsById };
}

function resolveScheduledProgram(
  entity: Record<string, unknown>,
  index: number,
  programsByIdInPlan: Map<string, Record<string, unknown>>,
  programsById: Map<string, Record<string, unknown>>,
  programs: Record<string, unknown>[]
): Record<string, unknown> | undefined {
  const planId = String(entity.planId ?? "");
  const planProgramId = String(entity.planProgramId ?? "");
  const idInPlan = String(entity.idInPlan ?? "");

  return (
    (planId && planProgramId
      ? programsByIdInPlan.get(`${planId}|${planProgramId}`)
      : undefined) ??
    (planId && idInPlan
      ? programsByIdInPlan.get(`${planId}|${idInPlan}`)
      : undefined) ??
    (planProgramId ? programsByIdInPlan.get(planProgramId) : undefined) ??
    (idInPlan ? programsByIdInPlan.get(idInPlan) : undefined) ??
    (planProgramId ? programsById.get(planProgramId) : undefined) ??
    (programs[index] && typeof programs[index] === "object"
      ? programs[index]
      : undefined)
  );
}

/*
 * A session's planned figures are read off its program, never off the entity's
 * `sportData`: that is the activity COROS recorded as the session done (probed
 * 2026-10-31, 44 of 44 done sessions: its load, start and `labelId` are the
 * activity's). Read first, it gave a done session the activity's load as its
 * plan, so every one paired at 100%. Its name stands in only where the program
 * has none.
 */
function resolveUpcomingWorkoutName(
  program: Record<string, unknown> | undefined,
  entity: Record<string, unknown>
): string {
  const sportData = pickObject(entity, ["sportData"]);

  return (
    (program ? pickString(program, ["name"]) : undefined) ??
    pickString(entity, ["name"]) ??
    (sportData ? pickString(sportData, ["name"]) : undefined) ??
    "Scheduled workout"
  );
}

/**
 * The activity COROS recorded as this session done — the entity's `labelId`,
 * which is that activity's id — and how much of the session COROS says it
 * covered (`completeRate`, a string "0.95"; "-1.00" on a session not done).
 * Absent on a session not done.
 */
function completedActivityOf(
  entity: Record<string, unknown>
): { completedActivityId?: string; corosCompleteRate?: number } {
  const id = pickString(entity, ["labelId"]);
  if (!id || id === "0") return {};
  const rate = Number(entity.completeRate);
  return { completedActivityId: id, ...(Number.isFinite(rate) && rate >= 0 ? { corosCompleteRate: rate } : {}) };
}

/**
 * A session's description, as a field to spread: the program's `overview`,
 * the text the builder's Description box writes. A session of an official
 * plan is described by key (`P11058`) like its name, so it goes through
 * `corosText`; one with none adds no key at all.
 */
function scheduledWorkoutDescription(
  program: Record<string, unknown> | undefined
): { description?: string } {
  const overview = program ? pickString(program, ["overview"]) : undefined;
  const description = overview ? corosText(overview).trim() : "";
  return description ? { description } : {};
}

/** COROS's `estimatedType` when `estimatedValue` is a training load. */
const ESTIMATED_TYPE_LOAD = 6;

function resolveUpcomingWorkoutLoad(
  program: Record<string, unknown> | undefined
): number | undefined {
  if (!program) return undefined;
  // `toProgramFigure`, not `toOptionalNumber`: a `trainingLoad` of 0 is COROS
  // saying it has not computed one (every strength program), and reading it
  // as a figure stopped this chain before its fallback. `estimatedValue` is
  // the same figure when `estimatedType` says it is a load (60 of 60 probed).
  return (
    toProgramFigure(program.trainingLoad) ??
    (toOptionalNumber(program.estimatedType) === ESTIMATED_TYPE_LOAD
      ? toProgramFigure(program.estimatedValue)
      : undefined)
  );
}

function corosWorkoutDistanceToMeters(value?: number): number {
  if (!value || value <= 0) {
    return 0;
  }

  // COROS schedule workout distance fields are stored in centimeters.
  return value / 100;
}

/**
 * How a program's distance and time are known, off COROS's own steps
 * (`corosProgramStated`), worked out once per program: their marks, which
 * `volume`, `distanceMeters` and `durationSeconds` are drawn with, and
 * whether its steps leave a figure mostly unknown — a 200 m warm-up and two
 * untargeted hours have no distance to state — so it is stated nowhere, only
 * counted toward a sum (`hidden…`). A program without steps is as COROS has it.
 */
interface ProgramFigures {
  distanceMark?: FigureMark;
  durationMark?: FigureMark;
  hiddenDistanceMeters?: number;
  hiddenDurationSeconds?: number;
  hideDistance: boolean;
  hideDuration: boolean;
}

function programFigures(program: Record<string, unknown> | undefined): ProgramFigures {
  if (!Array.isArray(program?.exercises) || !program.exercises.length) {
    return { hideDistance: false, hideDuration: false };
  }
  const stated = corosProgramStated(program);
  return {
    distanceMark: stated.distanceMark,
    durationMark: stated.durationMark,
    ...(stated.hiddenDistanceMeters !== undefined ? { hiddenDistanceMeters: stated.hiddenDistanceMeters } : {}),
    ...(stated.hiddenDurationSeconds !== undefined ? { hiddenDurationSeconds: stated.hiddenDurationSeconds } : {}),
    hideDistance: stated.distanceMeters === undefined,
    hideDuration: stated.durationSeconds === undefined
  };
}

/** What a session states of itself beside its volume: the marks, and a hidden figure's part for sums. */
function programFigureFields(figures: ProgramFigures): Pick<
  ProgramFigures,
  "distanceMark" | "durationMark" | "hiddenDistanceMeters" | "hiddenDurationSeconds"
> {
  const { distanceMark, durationMark, hiddenDistanceMeters, hiddenDurationSeconds } = figures;
  return {
    ...(distanceMark ? { distanceMark } : {}),
    ...(durationMark ? { durationMark } : {}),
    ...(hiddenDistanceMeters !== undefined ? { hiddenDistanceMeters } : {}),
    ...(hiddenDurationSeconds !== undefined ? { hiddenDurationSeconds } : {})
  };
}

/** The distance a scheduled session states, as the volume reads it; undefined for none. */
function resolveUpcomingWorkoutDistanceMeters(
  program: Record<string, unknown> | undefined,
  figures = programFigures(program)
): number | undefined {
  if (figures.hideDistance) return undefined;
  const meters = resolveWorkoutDistanceMeters(program);
  return meters > 0 ? meters : undefined;
}

/**
 * A session's volume as one string: a strength or HYROX session's sets
 * (`totalSets`, the sum of its steps' sets; `exerciseNum` counts its
 * exercises, and was read as sets), anything else's distance. On another
 * sport both count steps, which is no volume: "4 set(s)" was a 17 km run.
 */
function formatUpcomingWorkoutVolume(
  program: Record<string, unknown> | undefined,
  figures = programFigures(program)
): string | undefined {
  if (!program) {
    return undefined;
  }

  const sport = workoutSportFromType(program.sportType);
  if (sport === "strength" || sport === "hyrox") {
    const sets = toProgramFigure(program.totalSets) ?? resolveWorkoutSetCount(program);
    return sets > 0 ? `${sets} set(s)` : undefined;
  }

  if (figures.hideDistance) return undefined;
  const distanceMeters = resolveWorkoutDistanceMeters(program);
  return distanceMeters > 0 ? `${(distanceMeters / 1000).toFixed(2)}km` : undefined;
}

function resolveWorkoutDistanceMeters(
  program: Record<string, unknown> | undefined
): number {
  if (!program) {
    return 0;
  }

  const directDistance = corosWorkoutDistanceToMeters(
    toOptionalNumber(program.distance)
  );

  if (directDistance > 0) {
    return directDistance;
  }

  const estimatedDistance = corosWorkoutDistanceToMeters(
    toOptionalNumber(program.estimatedDistance)
  );

  if (estimatedDistance > 0) {
    return estimatedDistance;
  }

  // Simple distance runs come back with distance/estimatedDistance zeroed out —
  // COROS keeps the target only in the program-level targetType/targetValue
  // (targetType 5 = distance, targetValue in centimeters). Read it so the
  // calendar shows the planned km instead of Volume "--".
  const programTargetType = toOptionalNumber(program.targetType);
  const programTargetValue = toOptionalNumber(program.targetValue);

  if (programTargetType === 5 && programTargetValue && programTargetValue > 0) {
    return corosWorkoutDistanceToMeters(programTargetValue);
  }

  const exercises = (Array.isArray(program.exercises) ? program.exercises : []).filter(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object"
  );
  // A repeat is a group row whose `sets` is the repeat count; its steps carry
  // their own `sets` (1) and the group's id in `groupId`. A 2×(200 m) swim
  // counted once each read 500 m of a 1400 m session.
  const repeats = new Map<string, number>();
  for (const exercise of exercises) {
    if (exercise.isGroup) {
      repeats.set(String(exercise.id ?? ""), Math.max(1, toOptionalNumber(exercise.sets) ?? 1));
    }
  }
  let total = 0;

  for (const exercise of exercises) {
    if (exercise.isGroup) {
      continue;
    }
    const targetType = toOptionalNumber(exercise.targetType);
    const targetValue = toOptionalNumber(exercise.targetValue);
    const sets = Math.max(1, toOptionalNumber(exercise.sets) ?? 1);
    const repeat = repeats.get(String(exercise.groupId ?? "")) ?? 1;

    if (targetType === 5 && targetValue) {
      total += corosWorkoutDistanceToMeters(targetValue) * sets * repeat;
    }
  }

  return total;
}

function resolveWorkoutSetCount(
  program: Record<string, unknown> | undefined
): number {
  if (!program) {
    return 0;
  }

  const exerciseNum = toOptionalNumber(program.exerciseNum);

  if (exerciseNum && exerciseNum > 0) {
    return Math.round(exerciseNum);
  }

  const exercises = Array.isArray(program.exercises) ? program.exercises : [];

  for (const item of exercises) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const exercise = item as Record<string, unknown>;

    if (exercise.isGroup) {
      const groupSets = toOptionalNumber(exercise.sets);

      if (groupSets && groupSets > 0) {
        return Math.round(groupSets);
      }
    }
  }

  const totalSets =
    toOptionalNumber(program.totalSets) ??
    toOptionalNumber(program.sets);

  if (totalSets && totalSets > 0) {
    return Math.round(totalSets);
  }

  if (exercises.length === 0) {
    return 0;
  }

  return exercises.reduce((count, item) => {
    if (!item || typeof item !== "object") {
      return count;
    }

    const exercise = item as Record<string, unknown>;
    return count + Math.max(1, toOptionalNumber(exercise.sets) ?? 1);
  }, 0);
}

export function mapTrainingHubActivity(
  raw: RawTrainingHubActivity
): TrainingHubActivity {
  const activityId = raw.labelId ?? raw.activityId ?? "";

  return {
    activityId,
    name: raw.name,
    sportType: raw.sportType ?? 0,
    sportName: raw.sportName ?? raw.sport_name,
    startTime: raw.startTime,
    endTime: raw.endTime,
    // Verified live: `totalTime` is `endTime - startTime` to the second, and
    // `workoutTime` is that less the pauses — 7 102 s against 4 190 s on a run
    // with two of them. Both arrive in whole seconds on this endpoint; a zero
    // `workoutTime` is COROS's not-recorded, not a zero-second activity.
    duration:
      raw.workoutTime !== undefined && raw.workoutTime > 0
        ? raw.workoutTime
        : raw.totalTime,
    elapsedDuration: raw.totalTime,
    distance: raw.distance,
    avgHr: raw.avgHr,
    maxHr: raw.maxHr,
    calories:
      raw.calorie && raw.calorie > 0
        ? Math.round(raw.calorie / 1000)
        : undefined,
    trainingLoad: raw.trainingLoad,
    elevationGain: raw.ascent
  };
}

function pickDailyMetricNumber(
  raw: Record<string, unknown>,
  keys: string[]
): number | undefined {
  for (const key of keys) {
    const value = toOptionalNumber(raw[key]);
    if (value !== undefined) {
      return value;
    }
  }

  return undefined;
}

function normalizeDailyDistanceMeters(value?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  // COROS detail payloads store distance at 0.01 m precision (see activity detail parsing).
  if (value >= 100_000) {
    return value / 100;
  }

  return value;
}

function normalizeDailyDurationSeconds(value?: number): number | undefined {
  const normalized = normalizePersonalRecordDuration(value);
  return normalized === undefined ? undefined : Math.round(normalized);
}

function parseDailyMetric(raw: RawDailyMetric): TrainingHubDailyMetric {
  const record = raw as Record<string, unknown>;
  const distanceRaw = pickDailyMetricNumber(record, [
    "distance",
    "totalDistance",
    "dis",
    "sportDis",
    "totalDis"
  ]);
  const durationRaw = pickDailyMetricNumber(record, [
    "duration",
    "workoutTime",
    "totalTime",
    "sportTime",
    "time"
  ]);

  return {
    happenDay: String(raw.happenDay ?? raw.date ?? raw.day ?? ""),
    trainingLoad: toOptionalNumber(raw.trainingLoad),
    rhr: toOptionalNumber(raw.rhr),
    avgSleepHrv: toOptionalNumber(raw.avgSleepHrv),
    sleepHrvBase: toOptionalNumber(raw.sleepHrvBase),
    tiredRateNew: toOptionalNumber(raw.tiredRateNew),
    tiredRateStateNew: toOptionalNumber(raw.tiredRateStateNew),
    trainingLoadRatio: toOptionalNumber(raw.trainingLoadRatio),
    ati: toOptionalNumber(raw.ati),
    cti: toOptionalNumber(raw.cti),
    recommendedLoadMin: positiveNumber(raw.recomendTlMin),
    recommendedLoadMax: positiveNumber(raw.recomendTlMax),
    staminaLevel: toOptionalNumber(raw.staminaLevel),
    vo2max: toOptionalNumber(raw.vo2max),
    cycleVo2max: positiveNumber(raw.cycleVo2max),
    distance: normalizeDailyDistanceMeters(distanceRaw),
    duration: normalizeDailyDurationSeconds(durationRaw)
  };
}

export function parseDailyMetrics(raw: Record<string, unknown>): TrainingHubDailyMetrics {
  const dayList = extractDayList(raw).map((item) =>
    parseDailyMetric(item as RawDailyMetric)
  );
  const weekList = extractArray(raw, ["weekList", "evoLab.weekList"]);

  return {
    dayList,
    weekList,
    raw
  };
}

function parseAnalytics(raw: Record<string, unknown>): TrainingHubAnalytics {
  const dayList = extractDayList(raw).map((item) =>
    parseDailyMetric(item as RawDailyMetric)
  );
  const weekList = extractArray(raw, ["weekList", "evoLab.weekList"]);
  const sportStatistics = extractSportStatistics(raw);
  const summary = pickObject(raw, ["summaryInfo"]) ?? {};

  const fourWeeksAgoSec = Math.floor(
    (Date.now() - 28 * 24 * 60 * 60 * 1000) / 1000
  );
  const rpeDistribution = buildRpeDistribution(
    listTrainingActivityRpeInputs(fourWeeksAgoSec),
    countTrainingActivitiesSince(fourWeeksAgoSec)
  );

  return {
    dayList,
    weekList,
    sportStatistics,
    zoneDistributions: parseZoneDistributions(summary),
    rpeDistribution,
    raw
  };
}

/**
 * The heart-rate area lists, and deliberately only those.
 *
 * COROS numbers its HR zones and these buckets from zero alike, so the nth
 * bucket is the nth zone and the account's own zone list supplies the bpm
 * bounds. Its **distance** area lists — `distanceCountAreaList`,
 * `distanceTlAreaList`, `distanceTimeAreaList` — carry no boundaries at all,
 * and the renderer used to paste 10 km labels onto them by array position.
 * Probed against the live API on 2026-09-09, they are **5 km** buckets
 * (0–5, 5–10, 10–15, 15–20, 20–25, 25+): an athlete with eight runs of
 * 10–11 km and three of 15–17 km got `[8, 1, 8, 3, 0, 0]`, which the panel
 * drew as eight runs in "20–30 km" and three in "30–40 km". They also count
 * every session, so seven distance-less strength workouts sat in the first
 * bucket, reading 8 where the honest answer was 1.
 *
 * Overview stopped drawing distance zones on 2026-10-27; the panel that did
 * had tallied the activity list itself on those 5 km boundaries. Parsing
 * these again would only invite the unstated boundaries and the padded first
 * bucket back.
 */
function parseZoneDistributions(
  summary: Record<string, unknown>
): TrainingHubZoneDistributions {
  return {
    hrTrainingLoad: parseZoneDistributionEntries(summary.hrTlAreaList),
    hrDistance: parseZoneDistributionEntries(summary.hrDisAreaList),
    hrTime: parseZoneDistributionEntries(summary.hrTimeAreaList)
  };
}

function parseZoneDistributionEntries(
  raw: unknown
): TrainingHubZoneDistributionEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((item): TrainingHubZoneDistributionEntry | null => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const entry = item as Record<string, unknown>;
      const index = toOptionalNumber(entry.index);

      if (index === undefined) {
        return null;
      }

      const ratio = toOptionalNumber(entry.ratio);
      const value = toOptionalNumber(entry.value);

      return {
        index,
        ...(ratio !== undefined ? { ratio } : {}),
        ...(value !== undefined ? { value } : {})
      };
    })
    .filter(
      (entry): entry is TrainingHubZoneDistributionEntry => entry !== null
    )
    .sort((left, right) => left.index - right.index);
}

const RECORD_TYPE_LABELS: Record<number, string> = {
  2: "Half Marathon",
  3: "15K",
  4: "10K",
  5: "5K",
  6: "3K",
  7: "1K",
  8: "1 Mile",
  9: "2 Mile",
  10: "3 Mile",
  11: "5 Mile",
  12: "10 Mile",
  13: "Marathon",
  101: "Longest Run",
  102: "Best Pace",
  103: "Most Elevation Gain"
};

const DISTANCE_PR_RECORD_TYPES = new Set([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

const PERSONAL_RECORD_SLOT_TYPES = [103, 2, 13] as const;

const RECORD_TYPE_EXCLUDED = new Set([8, 9, 10, 11, 12, 102]);

const RECORD_DISPLAY_ORDER: Record<number, number> = {
  101: 0,
  103: 1,
  7: 2,
  6: 3,
  5: 4,
  4: 5,
  3: 6,
  2: 7,
  13: 8
};

const DISTANCE_PR_DISTANCE_METERS: Record<number, number> = {
  2: 21097.5,
  3: 15000,
  4: 10000,
  5: 5000,
  6: 3000,
  7: 1000,
  8: 1609,
  9: 3218,
  10: 4828.032,
  11: 8046.72,
  12: 16093.44,
  13: 42195
};

const RACE_PREDICTOR_TYPE_LABELS: Record<number, string> = {
  5: "5K",
  4: "10K",
  2: "Half Marathon",
  1: "Marathon"
};

const RACE_PREDICTOR_TYPE_DISTANCE_METERS: Record<number, number> = {
  5: 5000,
  4: 10000,
  2: 21097,
  1: 42195
};

const RACE_PREDICTOR_DISPLAY_ORDER = [5, 4, 2, 1];

const RECORD_GROUP_LABELS: Record<number, string> = {
  1: "4 weeks",
  2: "12 weeks",
  3: "Half year",
  4: "All"
};

const RECORD_GROUP_DISPLAY_ORDER: Record<number, number> = {
  1: 0,
  2: 1,
  3: 2,
  4: 3
};

function parseTrainingDashboard(
  dashboard: TrainingHubDashboardData
): TrainingHubDashboard {
  const summary = dashboard.summaryInfo ?? {};
  const racePredictor = parseRacePredictor(summary);

  return {
    racePredictor,
    rhr: toOptionalNumber(summary.rhr),
    recoveryPct: toOptionalNumber(summary.recoveryPct),
    recoveryState: toOptionalNumber(summary.recoveryState),
    fullRecoveryHours: toOptionalNumber(summary.fullRecoveryHours),
    fitnessMaxHr: toOptionalNumber(summary.fitnessMaxHr),
    runningLevelHr: toOptionalNumber(summary.runningLevelHr),
    lthrZones: parseThresholdZones(summary.lthrZone),
    ltspZonesDefault: parseThresholdZones(summary.ltspZoneDefault),
    personalRecords: parsePersonalRecordGroups(summary.recordDetailList),
    sleepHrv: parseSleepHrvSummary(summary.sleepHrvData),
    sportDataCount: toOptionalNumber(dashboard.sportDataSummary?.count),
    raw: dashboard as Record<string, unknown>
  };
}

function parseThresholdZones(raw: unknown): TrainingHubThresholdZone[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const zones: TrainingHubThresholdZone[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const zone = item as Record<string, unknown>;
    const index = toOptionalNumber(zone.index);

    if (index === undefined) {
      continue;
    }

    zones.push({
      index,
      hr: toOptionalNumber(zone.hr),
      pace: toOptionalNumber(zone.pace),
      ratio: toOptionalNumber(zone.ratio)
    });
  }

  return zones.sort((left, right) => left.index - right.index);
}

const RECORD_TYPE_BEST_PACE = 102;
const RECORD_TYPE_LONGEST_RUN = 101;
const RECORD_TYPE_ELEVATION_GAIN = 103;

function isPlausiblePaceSecondsPerKm(value: number): boolean {
  return value >= 120 && value <= 900;
}

function corosCentimetersToMeters(value?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  return value / 100;
}

function normalizePersonalRecordDuration(value?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  return value >= 10_000 ? value / 100 : value;
}

function normalizeExplicitPersonalRecordDuration(
  value?: number
): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  // Current dashboard payloads expose `duration` directly in seconds. Other
  // fields such as legacy `record` values can still be centiseconds.
  return value;
}

function normalizePersonalRecordPace(
  type: number,
  record?: number,
  avgPace?: number
): number | undefined {
  if (avgPace !== undefined) {
    const normalized = normalizePersonalRecordPaceValue(avgPace);
    if (normalized !== undefined) {
      return normalized;
    }
  }

  if (type === RECORD_TYPE_BEST_PACE && record !== undefined) {
    return normalizePersonalRecordPaceValue(record);
  }

  return undefined;
}

function normalizePersonalRecordPaceValue(value?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  if (isPlausiblePaceSecondsPerKm(value)) {
    return value;
  }

  const fromMilliseconds = value / 1000;
  if (isPlausiblePaceSecondsPerKm(fromMilliseconds)) {
    return fromMilliseconds;
  }

  const fromCentiseconds = value / 100;
  if (isPlausiblePaceSecondsPerKm(fromCentiseconds)) {
    return fromCentiseconds;
  }

  return undefined;
}

function derivePersonalRecordPaceFromDuration(
  type: number,
  duration?: number
): number | undefined {
  const knownDistance = DISTANCE_PR_DISTANCE_METERS[type];

  if (
    duration === undefined ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    knownDistance === undefined
  ) {
    return undefined;
  }

  return duration / (knownDistance / 1000);
}

function derivePersonalRecordPaceFromDistance(
  distanceMeters?: number,
  duration?: number
): number | undefined {
  if (
    distanceMeters === undefined ||
    duration === undefined ||
    distanceMeters <= 0 ||
    duration <= 0
  ) {
    return undefined;
  }

  return duration / (distanceMeters / 1000);
}

function resolveDistancePersonalRecordPace(
  type: number,
  duration?: number,
  rawAvgPace?: number
): number | undefined {
  return (
    derivePersonalRecordPaceFromDuration(type, duration) ??
    normalizePersonalRecordPace(type, undefined, rawAvgPace)
  );
}

function normalizeElevationGainMeters(value?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  if (value >= 10_000) {
    return Math.round(value / 100);
  }

  // COROS often encodes meters * 100 (8400 → 84 m).
  if (value >= 500 && Number.isInteger(value) && value % 100 === 0) {
    const fromCentimeters = value / 100;
    if (fromCentimeters >= 1 && fromCentimeters <= 5000) {
      return Math.round(fromCentimeters);
    }
  }

  return Math.round(value);
}

function resolveElevationGainMeters(raw: Record<string, unknown>): number | undefined {
  const candidates = [
    "record",
    "recordDis",
    "recordValue",
    "time",
    "distance",
    "ascent",
    "elevGain",
    "totalAscent",
    "value"
  ]
    .map((key) => normalizeElevationGainMeters(toOptionalNumber(raw[key])))
    .filter((value): value is number => value !== undefined && value > 0);

  if (candidates.length === 0) {
    return undefined;
  }

  return Math.max(...candidates);
}

function isCorosFiveKPersonalRecord(
  raw: Record<string, unknown>,
  resolvedType: number
): boolean {
  if (resolvedType !== 5) {
    return true;
  }

  const rawType = toOptionalNumber(raw.type) ?? 0;

  if (rawType === 5) {
    return true;
  }

  const rawRecord = toOptionalNumber(raw.record);

  if (rawRecord !== undefined && rawRecord >= 10_000) {
    return true;
  }

  const distance = pickDistanceScalar(raw);

  if (distance === undefined) {
    return true;
  }

  return Math.abs(distance - 5000) <= 100;
}

function distancePersonalRecordQuality(
  record: TrainingHubPersonalRecord
): number {
  if (record.type !== 5) {
    return 0;
  }

  if (record.apiType === 5) {
    return 3;
  }

  if (
    record.distance !== undefined &&
    Math.abs(record.distance - 5000) <= 100
  ) {
    return 2;
  }

  return 1;
}

function inferDistanceRecordType(
  name: string,
  distanceMeters?: number
): number | undefined {
  const normalizedName = name.trim().toLowerCase().replace(/\s+/g, "");

  const nameAliases: Record<string, number> = {
    "15k": 3,
    "15km": 3,
    "10k": 4,
    "10km": 4,
    "1k": 7,
    "1km": 7,
    "3k": 6,
    "3km": 6,
    "5k": 5,
    "5km": 5,
    "1mile": 8,
    "2mile": 9,
    "3mile": 10,
    "3mi": 10,
    "5mile": 11,
    "5mi": 11,
    halfmarathon: 2,
    "10mile": 12,
    "10mi": 12,
    marathon: 13
  };

  if (nameAliases[normalizedName]) {
    return nameAliases[normalizedName];
  }

  if (distanceMeters === undefined || distanceMeters <= 0) {
    return undefined;
  }

  const roundedDistance = Math.round(distanceMeters);
  const distanceAliases: Record<number, number> = {
    15000: 3,
    10000: 4,
    1000: 7,
    3000: 6,
    5000: 5,
    1609: 8,
    3218: 9,
    4828: 10,
    8047: 11,
    21097: 2,
    16093: 12,
    42195: 13
  };

  return distanceAliases[roundedDistance];
}

function isCorosBestPaceRecord(raw: Record<string, unknown>): boolean {
  const record = pickRecordScalar(raw);
  const avgPace = toOptionalNumber(raw.avgPace);

  if (record === undefined || avgPace === undefined) {
    return false;
  }

  const normalizedRecord = normalizePersonalRecordPaceValue(record);
  const normalizedAvgPace = normalizePersonalRecordPaceValue(avgPace);

  if (
    normalizedRecord === undefined ||
    normalizedAvgPace === undefined ||
    !isPlausiblePaceSecondsPerKm(normalizedRecord)
  ) {
    return false;
  }

  return Math.abs(normalizedRecord - normalizedAvgPace) <= 2;
}

function resolvePersonalRecordType(
  raw: Record<string, unknown>,
  type: number
): number {
  const name = pickString(raw, ["name", "site"])?.toLowerCase() ?? "";
  const rawDistance = pickDistanceScalar(raw);
  const rawRecord = pickRecordScalar(raw);

  if (name.includes("longest run") || name.includes("longest ride")) {
    return RECORD_TYPE_LONGEST_RUN;
  }

  if (
    name.includes("elevation") ||
    name.includes("elev gain") ||
    name.includes("elevgain") ||
    name.includes("most elev")
  ) {
    return RECORD_TYPE_ELEVATION_GAIN;
  }

  if (name.includes("best pace")) {
    return RECORD_TYPE_BEST_PACE;
  }

  if (type === 100) {
    return RECORD_TYPE_LONGEST_RUN;
  }

  // COROS uses type 102 for both best pace and most elevation gain.
  if (type === RECORD_TYPE_BEST_PACE) {
    return isCorosBestPaceRecord(raw)
      ? RECORD_TYPE_BEST_PACE
      : RECORD_TYPE_ELEVATION_GAIN;
  }

  // Earlier Training Hub payloads encoded metric 5K/10K records as types 10/11
  // without a distance and in centiseconds. Current payloads include the distance,
  // where those types correctly mean 3 and 5 miles respectively.
  if (rawDistance === undefined && rawRecord !== undefined && rawRecord >= 10_000) {
    if (type === 10) {
      return 5;
    }

    if (type === 11) {
      return 4;
    }
  }

  if (RECORD_TYPE_LABELS[type]) {
    return type;
  }

  const inferredType = inferDistanceRecordType(name, rawDistance);

  if (inferredType !== undefined) {
    return inferredType;
  }

  return type;
}

function normalizePersonalRecordLabelKey(label: string): string {
  const normalized = label.trim().toLowerCase().replace(/\s+/g, "").replace(/\.0km$/, "km");

  const labelAliases: Record<string, string> = {
    "5k": "5km",
    "10k": "10km",
    "3k": "3km",
    "1k": "1km"
  };

  return labelAliases[normalized] ?? normalized;
}

function canonicalPersonalRecordKey(record: TrainingHubPersonalRecord): string {
  const aliases: Record<number, string> = {
    2: "halfmarathon",
    3: "15km",
    4: "10km",
    5: "5km",
    6: "3km",
    7: "1km",
    8: "1mile",
    9: "2mile",
    10: "3mile",
    11: "5mile",
    12: "10mile",
    13: "marathon",
    101: "longestrun",
    102: "bestpace",
    103: "mostelevationgain"
  };

  if (aliases[record.type]) {
    return aliases[record.type];
  }

  const inferredType = inferDistanceRecordType(record.label, record.distance);

  if (inferredType !== undefined && aliases[inferredType]) {
    return aliases[inferredType];
  }

  return normalizePersonalRecordLabelKey(record.label);
}

function isNativePersonalRecordType(
  apiType: number | undefined,
  resolvedType: number
): boolean {
  // Older Training Hub payloads used 10/11 for metric 5K/10K records.
  if (
    (apiType === 10 && resolvedType === 5) ||
    (apiType === 11 && resolvedType === 4)
  ) {
    return true;
  }

  return apiType === resolvedType && RECORD_TYPE_LABELS[resolvedType] !== undefined;
}

function isBetterPersonalRecord(
  candidate: TrainingHubPersonalRecord,
  current: TrainingHubPersonalRecord
): boolean {
  if (candidate.type === RECORD_TYPE_BEST_PACE) {
    return (
      (candidate.avgPace ?? Number.POSITIVE_INFINITY) <
      (current.avgPace ?? Number.POSITIVE_INFINITY)
    );
  }

  if (candidate.type === RECORD_TYPE_LONGEST_RUN) {
    return (candidate.distance ?? 0) > (current.distance ?? 0);
  }

  if (candidate.type === RECORD_TYPE_ELEVATION_GAIN) {
    const candidateNative = isNativePersonalRecordType(candidate.apiType, candidate.type);
    const currentNative = isNativePersonalRecordType(current.apiType, current.type);

    if (candidateNative && !currentNative) {
      return true;
    }

    if (!candidateNative && currentNative) {
      return false;
    }

    return (candidate.distance ?? 0) > (current.distance ?? 0);
  }

  if (DISTANCE_PR_RECORD_TYPES.has(candidate.type)) {
    const candidateQuality = distancePersonalRecordQuality(candidate);
    const currentQuality = distancePersonalRecordQuality(current);

    if (candidateQuality !== currentQuality) {
      return candidateQuality > currentQuality;
    }

    const candidateNative = isNativePersonalRecordType(candidate.apiType, candidate.type);
    const currentNative = isNativePersonalRecordType(current.apiType, current.type);

    if (candidateNative && !currentNative) {
      return true;
    }

    if (!candidateNative && currentNative) {
      return false;
    }

    const candidateDuration = candidate.duration ?? Number.POSITIVE_INFINITY;
    const currentDuration = current.duration ?? Number.POSITIVE_INFINITY;

    if (
      candidateNative &&
      currentNative &&
      candidate.happenDay &&
      candidate.happenDay === current.happenDay &&
      candidateDuration !== currentDuration
    ) {
      // Same-day duplicates are usually overlapping segments; COROS keeps the validated effort.
      return candidateDuration > currentDuration;
    }

    return candidateDuration < currentDuration;
  }

  return false;
}

function createPersonalRecordPlaceholder(
  type: number
): TrainingHubPersonalRecord {
  return {
    type,
    label: RECORD_TYPE_LABELS[type] ?? `Record ${type}`,
    duration: undefined,
    distance: undefined,
    avgPace: undefined,
    happenDay: undefined
  };
}

function ensurePersonalRecordSlots(
  records: TrainingHubPersonalRecord[]
): TrainingHubPersonalRecord[] {
  const presentTypes = new Set(records.map((record) => record.type));
  const placeholders = PERSONAL_RECORD_SLOT_TYPES.filter(
    (type) => !presentTypes.has(type)
  ).map((type) => createPersonalRecordPlaceholder(type));

  return [...records, ...placeholders];
}

function finalizePersonalRecords(
  records: TrainingHubPersonalRecord[]
): TrainingHubPersonalRecord[] {
  const deduped = new Map<string, TrainingHubPersonalRecord>();

  for (const record of records) {
    if (RECORD_TYPE_EXCLUDED.has(record.type)) {
      continue;
    }

    const key = canonicalPersonalRecordKey(record);
    const existing = deduped.get(key);

    if (!existing || isBetterPersonalRecord(record, existing)) {
      deduped.set(key, record);
    }
  }

  const sorted = [...deduped.values()].sort((left, right) => {
    const leftOrder = RECORD_DISPLAY_ORDER[left.type] ?? 99;
    const rightOrder = RECORD_DISPLAY_ORDER[right.type] ?? 99;

    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }

    return left.label.localeCompare(right.label);
  });

  return ensurePersonalRecordSlots(sorted);
}

function isPersonalRecordEntryPopulated(
  record: TrainingHubPersonalRecord
): boolean {
  if (record.type === RECORD_TYPE_BEST_PACE) {
    return record.avgPace !== undefined && record.avgPace > 0;
  }

  if (record.type === RECORD_TYPE_LONGEST_RUN || record.type === RECORD_TYPE_ELEVATION_GAIN) {
    return record.distance !== undefined && record.distance > 0;
  }

  if (
    record.type === 5 &&
    record.distance !== undefined &&
    record.distance > 0 &&
    Math.abs(record.distance - 5000) > 100
  ) {
    return false;
  }

  return record.duration !== undefined && record.duration > 0;
}

export function parsePersonalRecordGroups(raw: unknown): TrainingHubPersonalRecordGroup[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const group = item as Record<string, unknown>;
      const type = toOptionalNumber(group.type) ?? 0;
      const recordList = extractArray(group, ["recordList"]) ?? [];

      return {
        type,
        label: RECORD_GROUP_LABELS[type] ?? `Period ${type}`,
        records: finalizePersonalRecords(
          recordList
            .map((record) =>
              parsePersonalRecord(record as Record<string, unknown>, type)
            )
            .filter(
              (record, index) =>
                isPersonalRecordEntryPopulated(record) &&
                isCorosFiveKPersonalRecord(
                  recordList[index] as Record<string, unknown>,
                  record.type
                )
            )
        )
      };
    })
    .filter((group): group is TrainingHubPersonalRecordGroup => group !== null)
    .sort((left, right) => {
      const leftOrder = RECORD_GROUP_DISPLAY_ORDER[left.type] ?? 99;
      const rightOrder = RECORD_GROUP_DISPLAY_ORDER[right.type] ?? 99;

      if (leftOrder !== rightOrder) {
        return leftOrder - rightOrder;
      }

      return left.type - right.type;
    });
}

function parsePersonalRecord(
  raw: Record<string, unknown>,
  _periodGroupType = 4
): TrainingHubPersonalRecord {
  const rawType = toOptionalNumber(raw.type) ?? 0;
  const type = resolvePersonalRecordType(raw, rawType);
  const rawRecord = pickRecordScalar(raw);
  const rawAvgPace = toOptionalNumber(raw.avgPace);
  const rawDistance = pickDistanceScalar(raw);
  const happenDay = normalizePersonalRecordDay(raw);
  let label = RECORD_TYPE_LABELS[type];

  if (!label && rawDistance && rawDistance > 0) {
    label =
      rawDistance >= 1000
        ? `${(rawDistance / 1000).toFixed(rawDistance % 1000 === 0 ? 0 : 1)} km`
        : `${Math.round(rawDistance)} m`;
  }

  if (!label) {
    label = pickString(raw, ["name", "site"]) ?? `Record ${type}`;
  }

  if (RECORD_TYPE_LABELS[type]) {
    label = RECORD_TYPE_LABELS[type];
  }

  if (type === RECORD_TYPE_BEST_PACE) {
    return {
      type,
      apiType: rawType,
      label,
      name: pickString(raw, ["name", "site"]),
      duration: undefined,
      distance: undefined,
      avgPace: normalizePersonalRecordPace(type, rawRecord, rawAvgPace),
      happenDay,
      activityId: pickString(raw, ["labelIdStr", "labelId"])
    };
  }

  if (type === RECORD_TYPE_LONGEST_RUN) {
    const distanceMeters = resolveLongestRunDistanceMeters(raw);
    const duration = resolveLongestRunDuration(raw, distanceMeters);
    const avgPace = resolveLongestRunAvgPace(
      raw,
      rawRecord,
      rawAvgPace,
      distanceMeters,
      duration
    );

    return {
      type,
      apiType: rawType,
      label,
      name: pickString(raw, ["name", "site"]),
      distance: distanceMeters,
      duration,
      avgPace,
      happenDay,
      activityId: pickString(raw, ["labelIdStr", "labelId"])
    };
  }

  if (type === RECORD_TYPE_ELEVATION_GAIN) {
    const elevationMeters = resolveElevationGainMeters(raw);
    const duration = normalizeExplicitPersonalRecordDuration(
      toOptionalNumber(raw.duration)
    );

    return {
      type,
      apiType: rawType,
      label,
      name: pickString(raw, ["name", "site"]),
      distance: elevationMeters,
      duration,
      avgPace: normalizePersonalRecordPace(type, rawRecord, rawAvgPace),
      happenDay,
      activityId: pickString(raw, ["labelIdStr", "labelId"])
    };
  }

  const duration = resolveDistancePersonalRecordDuration(type, raw);
  const avgPace = resolveDistancePersonalRecordPace(type, duration, rawAvgPace);

  return {
    type,
    apiType: rawType,
    label,
    name: pickString(raw, ["name", "site"]),
    distance: rawDistance && rawDistance > 0 ? rawDistance : undefined,
    duration,
    avgPace,
    happenDay,
    activityId: pickString(raw, ["labelIdStr", "labelId"])
  };
}

function parseSleepHrvSummary(
  raw: unknown
): TrainingHubSleepHrvSummary | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }

  const data = raw as Record<string, unknown>;
  const readings: TrainingHubSleepHrvReading[] = [];

  if (Array.isArray(data.sleepHrvList)) {
    for (const item of data.sleepHrvList) {
      if (!item || typeof item !== "object") {
        continue;
      }

      const reading = item as Record<string, unknown>;
      const happenDay = normalizeHappenDay(reading.happenDay);

      if (!happenDay) {
        continue;
      }

      readings.push({
        happenDay,
        avgSleepHrv: toOptionalNumber(reading.avgSleepHrv),
        sleepHrvBase: toOptionalNumber(reading.sleepHrvBase)
      });
    }
  }

  return {
    happenDay: normalizeHappenDay(data.happenDay),
    avgSleepHrv: toOptionalNumber(data.avgSleepHrv),
    sleepHrvBase: toOptionalNumber(data.sleepHrvBase),
    remainWearDays: toOptionalNumber(data.remainWearDays),
    recentReadings: readings
  };
}

function normalizeHappenDay(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const text = String(value).trim();

  if (/^\d{8}$/.test(text) && text !== "00000000") {
    return text;
  }

  return undefined;
}

function normalizePersonalRecordDay(
  raw: Record<string, unknown>
): string | undefined {
  for (const key of ["happenDay", "date", "recordDay", "day"]) {
    const happenDay = normalizeHappenDay(raw[key]);

    if (happenDay) {
      return happenDay;
    }
  }

  return undefined;
}

function pickRecordScalar(raw: Record<string, unknown>): number | undefined {
  for (const key of ["record", "recordValue", "value", "best"]) {
    const value = toOptionalNumber(raw[key]);

    if (value !== undefined && value > 0) {
      return value;
    }
  }

  return undefined;
}

function pickNormalizedPersonalRecordDuration(
  raw: Record<string, unknown>,
  key: string
): number | undefined {
  const value = toOptionalNumber(raw[key]);
  return key === "duration"
    ? normalizeExplicitPersonalRecordDuration(value)
    : normalizePersonalRecordDuration(value);
}

function resolveDistancePersonalRecordDuration(
  type: number,
  raw: Record<string, unknown>
): number | undefined {
  const explicitDuration = pickNormalizedPersonalRecordDuration(raw, "duration");

  if (explicitDuration !== undefined) {
    return explicitDuration;
  }

  const validatedDuration = pickNormalizedPersonalRecordDuration(raw, "best");

  if (validatedDuration !== undefined) {
    return validatedDuration;
  }

  const candidates = [
    pickNormalizedPersonalRecordDuration(raw, "record"),
    pickNormalizedPersonalRecordDuration(raw, "time"),
    pickNormalizedPersonalRecordDuration(raw, "recordValue"),
    pickNormalizedPersonalRecordDuration(raw, "duration")
  ].filter((value): value is number => value !== undefined && value > 0);

  if (candidates.length === 0) {
    return undefined;
  }

  let duration = Math.max(...candidates);

  const knownDistance = DISTANCE_PR_DISTANCE_METERS[type];
  const normalizedPace = normalizePersonalRecordPaceValue(toOptionalNumber(raw.avgPace));

  if (knownDistance !== undefined && normalizedPace !== undefined) {
    const durationFromPace = normalizedPace * (knownDistance / 1000);
    const delta = durationFromPace - duration;

    // COROS sometimes stores average-pace extrapolation in `record` (e.g. timer * 5km / distance)
    // while the validated best-effort time matches `avgPace` (see activity 478506322034196580.fit).
    if (delta > 5 && delta < 120) {
      duration = durationFromPace;
    }
  }

  return duration;
}

function resolveLongestRunDuration(
  raw: Record<string, unknown>,
  distanceMeters?: number
): number | undefined {
  const explicitDuration = normalizeExplicitPersonalRecordDuration(
    toOptionalNumber(raw.duration)
  );

  if (explicitDuration !== undefined) {
    return explicitDuration;
  }

  const timeDuration = normalizePersonalRecordDuration(toOptionalNumber(raw.time));

  if (
    timeDuration !== undefined &&
    distanceMeters !== undefined &&
    isPlausiblePaceSecondsPerKm(timeDuration / (distanceMeters / 1000))
  ) {
    return timeDuration;
  }

  return undefined;
}

function resolveLongestRunAvgPace(
  _raw: Record<string, unknown>,
  rawRecord?: number,
  rawAvgPace?: number,
  distanceMeters?: number,
  duration?: number
): number | undefined {
  const fromApi = normalizePersonalRecordPace(
    RECORD_TYPE_LONGEST_RUN,
    rawRecord,
    rawAvgPace
  );

  if (fromApi !== undefined) {
    return fromApi;
  }

  const derived = derivePersonalRecordPaceFromDistance(distanceMeters, duration);

  if (derived !== undefined && isPlausiblePaceSecondsPerKm(derived)) {
    return derived;
  }

  return undefined;
}

function pickDistanceScalar(raw: Record<string, unknown>): number | undefined {
  for (const key of ["distance", "totalDistance", "dis", "recordDis"]) {
    const value = toOptionalNumber(raw[key]);

    if (value !== undefined && value > 0) {
      return value;
    }
  }

  return undefined;
}

function normalizeLongestRunDistanceScalar(value: number): number | undefined {
  if (value >= 100_000) {
    return value / 100;
  }

  if (value >= 1000) {
    return value;
  }

  if (value >= 100) {
    return value * 10;
  }

  const fromCentimeters = value / 100;

  if (fromCentimeters >= 1) {
    return fromCentimeters;
  }

  return undefined;
}

function resolveLongestRunDistanceMeters(
  raw: Record<string, unknown>
): number | undefined {
  const rawRecord = pickRecordScalar(raw);

  if (rawRecord !== undefined) {
    const fromRecord = normalizeLongestRunDistanceScalar(rawRecord);

    if (fromRecord !== undefined) {
      return fromRecord;
    }
  }

  const rawDistance = pickDistanceScalar(raw);

  if (rawDistance !== undefined) {
    return normalizeLongestRunDistanceScalar(rawDistance);
  }

  return undefined;
}

export function parseRacePredictor(
  summary: Record<string, unknown>
): TrainingHubRacePredictor {
  const rawList = Array.isArray(summary.runScoreList) ? summary.runScoreList : [];
  const parsedByType = new Map<number, TrainingHubRaceScore>();

  for (const item of rawList) {
    const parsed = parseRaceScore(item as RawRaceScore);

    if (parsed.predictSeconds === undefined) {
      continue;
    }

    const raceType = resolveRacePredictorType(item as RawRaceScore);

    if (raceType !== undefined) {
      parsedByType.set(raceType, parsed);
    } else {
      parsedByType.set(parsedByType.size, parsed);
    }
  }

  const runScoreList = RACE_PREDICTOR_DISPLAY_ORDER.map((type) =>
    parsedByType.get(type)
  ).filter((entry): entry is TrainingHubRaceScore => entry !== undefined);

  if (runScoreList.length === 0) {
    for (const entry of parsedByType.values()) {
      runScoreList.push(entry);
    }
  }

  return {
    staminaLevel: toOptionalNumber(summary.staminaLevel),
    recoveryPct: toOptionalNumber(summary.recoveryPct),
    aerobicEnduranceScore: toOptionalNumber(summary.aerobicEnduranceScore),
    lactateThresholdCapacityScore: toOptionalNumber(
      summary.lactateThresholdCapacityScore
    ),
    anaerobicEnduranceScore: toOptionalNumber(summary.anaerobicEnduranceScore),
    anaerobicCapacityScore: toOptionalNumber(summary.anaerobicCapacityScore),
    lthr: toOptionalNumber(summary.lthr),
    ltsp: toOptionalNumber(summary.ltsp),
    runScoreList,
    raw: summary
  };
}

function resolveRacePredictorType(raw: RawRaceScore): number | undefined {
  const raceType = toOptionalNumber(raw.type) ?? toOptionalNumber(raw.raceType);

  if (raceType === undefined) {
    return undefined;
  }

  return Math.trunc(raceType);
}

function parseRaceScore(raw: RawRaceScore): TrainingHubRaceScore {
  const raceType = resolveRacePredictorType(raw);
  const distance =
    toOptionalNumber(raw.distance) ??
    (raceType !== undefined
      ? RACE_PREDICTOR_TYPE_DISTANCE_METERS[raceType]
      : undefined);
  const predictSeconds =
    toOptionalNumber(raw.duration) ??
    toOptionalNumber(raw.predictSecond) ??
    toOptionalNumber(raw.predictTime) ??
    toOptionalNumber(raw.time);
  const distanceLabel =
    (raceType !== undefined ? RACE_PREDICTOR_TYPE_LABELS[raceType] : undefined) ??
    formatRaceDistanceLabel(distance, raw.raceName, raw.raceType);

  return {
    distance,
    distanceLabel,
    predictSeconds,
    avgPace: toOptionalNumber(raw.avgPace),
    score: toOptionalNumber(raw.score),
    raw
  };
}

function normalizeActivityDuration(value?: number): number | undefined {
  const normalized = normalizePersonalRecordDuration(value);
  return normalized === undefined ? undefined : Math.round(normalized);
}

// Epoch-second bounds for a sane activity date (2001-01-01 .. 2100-01-01).
const MIN_ACTIVITY_EPOCH_SECONDS = 978_307_200;
const MAX_ACTIVITY_EPOCH_SECONDS = 4_102_444_800;

function normalizeActivityStartTimeSeconds(value?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  // COROS mixes units per endpoint: the list API sends epoch seconds while
  // detail payloads store startTimestamp at 0.01 s precision (same x100
  // convention as distance/totalTime). Scale by whichever divisor lands in a
  // sane date range; anything else is garbage and the list value wins.
  for (const divisor of [1, 100, 1000]) {
    const seconds = value / divisor;
    if (
      seconds >= MIN_ACTIVITY_EPOCH_SECONDS &&
      seconds < MAX_ACTIVITY_EPOCH_SECONDS
    ) {
      return Math.round(seconds);
    }
  }

  return undefined;
}

function normalizeCorosDetailDistanceMeters(value?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  // COROS detail payloads store distance at 0.01 m precision (see splitlog cmToKm / 100_000).
  return value / 100;
}

function normalizeActivityDistanceMeters(value?: number): number | undefined {
  return normalizeCorosDetailDistanceMeters(value);
}

/**
 * Durations out of `/activity/detail/query`, in seconds.
 *
 * That payload stores every duration at 0.01 s precision — the same x100
 * convention as its distances — for `summary.totalTime`, each lap's `time`, and
 * the lap timestamps. This used to go through the personal-record helper, which
 * only divides once a value clears 10 000. That threshold is right for records,
 * whose payloads genuinely mix seconds and centiseconds, and wrong here: a
 * 47.12 s gym lap arrives as 4712, stayed 4712, and rendered as 1:18:32, so an
 * hour-long strength session showed 58 laps adding up to sixty hours.
 */
function normalizeCorosDetailDurationSeconds(value?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  return Math.round(value / 100);
}

function normalizeActivityElevationMeters(value?: number): number | undefined {
  return normalizeElevationGainMeters(value);
}

function normalizeActivityCalories(value: unknown): number | undefined {
  const numeric = toOptionalNumber(value);
  if (numeric === undefined) {
    return undefined;
  }

  return numeric > 1000 ? Math.round(numeric / 1000) : Math.round(numeric);
}

function pickActivityCalories(
  raw: Record<string, unknown>,
  summary: Record<string, unknown>
): number | undefined {
  return normalizeActivityCalories(
    raw.calorie ?? raw.calories ?? summary.calorie ?? summary.calories
  );
}

function pickActivityNumber(
  raw: Record<string, unknown>,
  summary: Record<string, unknown>,
  keys: string[]
): number | undefined {
  for (const key of keys) {
    const fromRaw = toOptionalNumber(raw[key]);
    if (fromRaw !== undefined) {
      return fromRaw;
    }

    const fromSummary = toOptionalNumber(summary[key]);
    if (fromSummary !== undefined) {
      return fromSummary;
    }
  }

  return undefined;
}

function isPopulatedActivityLap(lap: TrainingHubActivityLap): boolean {
  return (
    (lap.distance !== undefined && lap.distance > 0) ||
    (lap.duration !== undefined && lap.duration > 0)
  );
}

function flattenLapItems(entry: unknown): Record<string, unknown>[] {
  if (!entry || typeof entry !== "object") {
    return [];
  }

  const lap = entry as Record<string, unknown>;
  const nested = pickArray(lap, ["lapItemList", "itemList", "items"]);

  if (nested?.length) {
    return nested.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object"
    );
  }

  return [lap];
}

/**
 * A gym `lapItemList` carries the same session at two granularities: `mode` 14
 * is a set and 15 the rest after it, while 16 and 17 are those same sets and
 * rests rolled up per exercise. Both cover the whole activity, so reading them
 * as one list counts every set twice — an hour of strength came out as 58 laps
 * adding up to two hours. Separating the roll-up rows leaves the caller two
 * candidate views to choose between.
 *
 * A group is only ever split when it holds both kinds. A structured run puts
 * warm-up, interval, recovery and cool-down laps (`mode` 2 through 5) in one
 * group with no roll-up rows anywhere near them, and that is one timeline, not
 * four views of it. `lapType` looks like the discriminator on some payloads and
 * is not one: the same account has strength sessions that file the two
 * granularities under different `lapType`s and sessions that file both under 0.
 */
const COROS_LAP_MODE_ROLLUP = new Set([16, 17]);

/**
 * What each structured-workout lap `mode` is for.
 *
 * Read off a structured run that files its four laps as modes 4, 2, 3, 5 in the
 * order they were run, with average HR 130, 170, 140 and 125: only warm-up →
 * interval → recovery → cool-down fits that HR shape, so 4 is the warm-up and 2
 * the work rep, not the other way round. 14 and 15 are the gym set and the rest
 * after it, already established by the roll-up grouping above. Every other
 * value — 0 on an unstructured run, 16/17 on the roll-up rows — is left
 * unmapped rather than guessed at.
 */
const COROS_LAP_PHASES: Record<number, TrainingHubLapPhase> = {
  2: "work",
  3: "recovery",
  4: "warmup",
  5: "cooldown",
  14: "set",
  15: "rest"
};

/** `programExerciseIndex` on a lap run after a structured workout's last step. */
const COROS_PAST_PROGRAM_STEP = 255;

function isRollupLapItem(item: Record<string, unknown>): boolean {
  const mode = toOptionalNumber(item.mode);
  return mode !== undefined && COROS_LAP_MODE_ROLLUP.has(mode);
}

function splitLapItemsByGranularity(
  items: Record<string, unknown>[]
): Record<string, unknown>[][] {
  const rollup = items.filter(isRollupLapItem);

  if (rollup.length === 0 || rollup.length === items.length) {
    return [items];
  }

  return [items.filter((item) => !isRollupLapItem(item)), rollup];
}

function lapGroupSignature(items: Record<string, unknown>[]): string {
  return JSON.stringify(
    items.map((item) => [
      item.distance ?? item.totalDistance,
      item.time ?? item.totalTime ?? item.duration
    ])
  );
}

function hasNestedLapItems(entry: unknown): boolean {
  if (!entry || typeof entry !== "object") {
    return false;
  }

  const lap = entry as Record<string, unknown>;
  const nested = pickArray(lap, ["lapItemList", "itemList", "items"]);
  return Boolean(nested?.length);
}

function extractActivityLaps(raw: Record<string, unknown>): TrainingHubActivityLap[] {
  const summary = pickObject(raw, ["summaryInfo", "summary", "activitySummary"]) ?? raw;
  const candidateGroups: Record<string, unknown>[][] = [];
  const seen = new Set<string>();

  for (const source of [raw, summary]) {
    const lapList = pickArray(source, ["lapList", "laps", "lapInfoList"]) ?? [];

    if (lapList.length === 0) {
      continue;
    }

    const usesNestedLaps = lapList.some((entry) => hasNestedLapItems(entry));

    if (!usesNestedLaps) {
      const flatLaps = lapList.map((item, index) => parseActivityLap(item, index));

      if (flatLaps.some(isPopulatedActivityLap)) {
        return flatLaps.map((lap, index) => ({ ...lap, index: index + 1 }));
      }
    }

    for (const entry of lapList) {
      const items = flattenLapItems(entry);
      if (items.length === 0) {
        continue;
      }

      for (const group of splitLapItemsByGranularity(items)) {
        const signature = lapGroupSignature(group);
        if (seen.has(signature)) {
          continue;
        }

        seen.add(signature);
        candidateGroups.push(group);
      }
    }
  }

  let bestLaps: TrainingHubActivityLap[] = [];

  for (const items of candidateGroups) {
    const parsed = items.map((item, index) => parseActivityLap(item, index));
    const populatedCount = parsed.filter(isPopulatedActivityLap).length;
    const bestPopulatedCount = bestLaps.filter(isPopulatedActivityLap).length;

    if (
      populatedCount > bestPopulatedCount ||
      (populatedCount === bestPopulatedCount && parsed.length > bestLaps.length)
    ) {
      bestLaps = parsed;
    }
  }

  return bestLaps.map((lap, index) => ({ ...lap, index: index + 1 }));
}

function normalizeGpsCoordinate(value: number): number | undefined {
  if (!Number.isFinite(value) || value === 0) {
    return undefined;
  }

  const abs = Math.abs(value);
  if (abs <= 180) {
    return value;
  }

  if (abs < 1e10) {
    return value / 1e7;
  }

  return undefined;
}

function normalizeTrackElevation(value?: number): number | undefined {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }

  const abs = Math.abs(value);

  if (abs > 500) {
    return value / 100;
  }

  return value;
}

function pickNumberArray(
  obj: Record<string, unknown>,
  keys: string[]
): number[] | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (!Array.isArray(value) || value.length === 0) {
      continue;
    }

    const numbers = value
      .map((entry) => toOptionalNumber(entry))
      .filter((entry): entry is number => entry !== undefined);

    if (numbers.length > 0) {
      return numbers;
    }
  }

  return undefined;
}

function decimateTrackPoints(
  points: TrainingHubTrackPoint[],
  maxPoints = 400
): TrainingHubTrackPoint[] {
  if (points.length <= maxPoints) {
    return points;
  }

  const step = points.length / maxPoints;
  const result: TrainingHubTrackPoint[] = [];

  for (let index = 0; index < maxPoints; index += 1) {
    result.push(points[Math.floor(index * step)]!);
  }

  const lastPoint = points[points.length - 1]!;
  if (result[result.length - 1] !== lastPoint) {
    result.push(lastPoint);
  }

  return result;
}

function buildTrackFromParallelArrays(
  lats: number[],
  lons: number[],
  altitudes?: number[],
  distances?: number[]
): TrainingHubTrackPoint[] {
  const length = Math.min(lats.length, lons.length);
  const points: TrainingHubTrackPoint[] = [];

  for (let index = 0; index < length; index += 1) {
    const lat = normalizeGpsCoordinate(lats[index]!);
    const lon = normalizeGpsCoordinate(lons[index]!);

    if (lat === undefined || lon === undefined) {
      continue;
    }

    if (Math.abs(lat) < 0.001 && Math.abs(lon) < 0.001) {
      continue;
    }

    const elevation = altitudes?.[index];
    const distance = distances?.[index];

    points.push({
      lat,
      lon,
      elevation:
        elevation !== undefined ? normalizeTrackElevation(elevation) : undefined,
      distance:
        distance !== undefined
          ? normalizeActivityDistanceMeters(distance)
          : undefined
    });
  }

  return points;
}

function normalizeFrequencyDistanceMeters(value?: number): number | undefined {
  return normalizeCorosDetailDistanceMeters(value);
}

function parseTrackPointObject(raw: Record<string, unknown>): TrainingHubTrackPoint | undefined {
  const lat = normalizeGpsCoordinate(
    toOptionalNumber(raw.lat ?? raw.latitude ?? raw.gpsLat ?? raw.y) ?? 0
  );
  const lon = normalizeGpsCoordinate(
    toOptionalNumber(raw.lon ?? raw.longitude ?? raw.gpsLon ?? raw.x) ?? 0
  );
  const elevation = normalizeTrackElevation(
    toOptionalNumber(raw.altitude ?? raw.alt ?? raw.elev ?? raw.elevation)
  );
  const distance = normalizeFrequencyDistanceMeters(
    toOptionalNumber(raw.distance ?? raw.totalDistance ?? raw.dis)
  );

  if (
    lat === undefined &&
    lon === undefined &&
    elevation === undefined &&
    distance === undefined
  ) {
    return undefined;
  }

  const point: TrainingHubTrackPoint = {};

  if (lat !== undefined && lon !== undefined) {
    point.lat = lat;
    point.lon = lon;
  }

  if (elevation !== undefined) {
    point.elevation = elevation;
  }

  if (distance !== undefined) {
    point.distance = distance;
  }

  return point;
}

function parseTrackFromFrequencyList(raw: unknown): TrainingHubTrackPoint[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [];
  }

  const samples = raw.filter(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object"
  );
  // The series' own clock, read the series' way — so a point and a sample of
  // the same list share a second — and still in the unit it was written in:
  // `checkTrackElapsed` settles that as `scaleSeriesElapsed` does.
  const clock = readFrequencyElapsed(samples);
  const points: TrainingHubTrackPoint[] = [];

  samples.forEach((sample, index) => {
    const point = parseTrackPointObject(sample);
    if (point) {
      const elapsed = clock?.[index];
      if (elapsed !== undefined) {
        point.elapsed = elapsed;
      }
      points.push(point);
    }
  });

  return points;
}

function mergeActivityTracks(
  existing: TrainingHubActivityTrack | undefined,
  incoming: TrainingHubActivityTrack
): TrainingHubActivityTrack {
  if (!existing?.points.length) {
    return incoming;
  }

  const existingHasGps = existing.points.some(
    (point) => point.lat !== undefined && point.lon !== undefined
  );
  const incomingHasGps = incoming.points.some(
    (point) => point.lat !== undefined && point.lon !== undefined
  );
  const existingHasElevation = existing.points.some(
    (point) => point.elevation !== undefined
  );
  const incomingHasElevation = incoming.points.some(
    (point) => point.elevation !== undefined
  );

  if (existingHasGps && existingHasElevation) {
    return existing;
  }

  // A track built from both below is left without a `route`: what is borrowed
  // is borrowed point for point onto the 400 shared points, and the map's own
  // points would be the one copy without it. The map draws from `points` then.
  if (incomingHasGps && !existingHasGps) {
    if (existingHasElevation && !incomingHasElevation) {
      return {
        points: incoming.points.map((point, index) => ({
          ...point,
          elevation: point.elevation ?? existing.points[index]?.elevation
        }))
      };
    }

    return incoming;
  }

  if (incomingHasElevation && !existingHasElevation) {
    return {
      points: existing.points.map((point, index) => ({
        ...point,
        elevation: point.elevation ?? incoming.points[index]?.elevation,
        distance: point.distance ?? incoming.points[index]?.distance
      }))
    };
  }

  return existing.points.length >= incoming.points.length ? existing : incoming;
}

/**
 * How long a detail waits on its GPX fallback. The track is a refinement of a
 * page that is otherwise complete, and neither request on the way to it has a
 * timeout of its own — so without this an export COROS was slow to build held
 * the whole detail on its placeholder, however long that took.
 */
const GPX_FALLBACK_TIMEOUT_MS = 10_000;

/** What the fallback answers when COROS had not answered in time — unlike `undefined`, not a "no". */
const GPX_TIMED_OUT = "timed-out";

/**
 * The activity's track out of its GPX export: the track, `undefined` when COROS
 * answered without one (or the request failed), or `GPX_TIMED_OUT`.
 */
async function fetchActivityTrackFromGpx(
  activityId: string,
  sportType: number
): Promise<TrainingHubActivityTrack | undefined | typeof GPX_TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<typeof GPX_TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(GPX_TIMED_OUT), GPX_FALLBACK_TIMEOUT_MS);
  });

  const fetched = (async () => {
    try {
      const fileUrl = await getTrainingHubActivityFileUrl(activityId, sportType, 1);
      const response = await fetch(fileUrl, {
        signal: AbortSignal.timeout(GPX_FALLBACK_TIMEOUT_MS)
      });

      if (!response.ok) {
        return undefined;
      }

      return parseGpxTrack(await response.text());
    } catch {
      return undefined;
    }
  })();

  try {
    return await Promise.race([fetched, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

function parseGpxTrack(gpx: string): TrainingHubActivityTrack | undefined {
  const points: TrainingHubTrackPoint[] = [];
  let firstTime: number | undefined;
  const trackPointPattern =
    /<trkpt[^>]*\blat="([^"]+)"[^>]*\blon="([^"]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi;

  for (const match of gpx.matchAll(trackPointPattern)) {
    const lat = Number(match[1]);
    const lon = Number(match[2]);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      continue;
    }

    const body = match[3] ?? "";
    const elevationMatch = /<ele>([^<]+)<\/ele>/i.exec(body);
    const elevation = elevationMatch ? Number(elevationMatch[1]) : undefined;
    const timeMatch = /<time>([^<]+)<\/time>/i.exec(body);
    const time = timeMatch ? Date.parse(timeMatch[1]!.trim()) : Number.NaN;

    const point: TrainingHubTrackPoint = {
      lat,
      lon,
      elevation:
        elevation !== undefined && Number.isFinite(elevation)
          ? elevation
          : undefined
    };
    if (Number.isFinite(time)) {
      firstTime ??= time;
      point.elapsed = (time - firstTime) / 1000;
    }
    points.push(point);
  }

  if (points.length < 2) {
    return undefined;
  }

  return trackFromPoints(points);
}

/**
 * A parsed track as the detail carries it. `points` is the copy every reader
 * shares — the elevation chart, the coach's tools, the globe — decimated to
 * 400 and without a clock, as it has always been. `route` is the route map's
 * own (`simplifyRoute`): as many located points as its line needs, each with
 * the `elapsed` the replay and the colouring read.
 */
function trackFromPoints(points: TrainingHubTrackPoint[]): TrainingHubActivityTrack {
  const route = simplifyRoute(points);
  return {
    points: decimateTrackPoints(points.map(({ elapsed: _clock, ...point }) => point)),
    ...(route ? { route } : {})
  };
}

function hasRoutePoints(points: TrainingHubTrackPoint[]): boolean {
  return (
    points.filter((point) => point.lat !== undefined && point.lon !== undefined)
      .length >= 2
  );
}

function hasElevationPoints(points: TrainingHubTrackPoint[]): boolean {
  return (
    points.filter((point) => point.elevation !== undefined).length >= 2
  );
}

function parseTrackFromSeriesObject(source: Record<string, unknown>): TrainingHubTrackPoint[] {
  const lats = pickNumberArray(source, [
    "latitude",
    "lat",
    "gpsLat",
    "gpsLatList",
    "latList"
  ]);
  const lons = pickNumberArray(source, [
    "longitude",
    "lon",
    "gpsLon",
    "gpsLonList",
    "lonList"
  ]);

  if (!lats || !lons) {
    return [];
  }

  return buildTrackFromParallelArrays(
    lats,
    lons,
    pickNumberArray(source, [
      "altitude",
      "elev",
      "elevation",
      "altitudeList",
      "altList"
    ]),
    pickNumberArray(source, ["distance", "distanceList", "disList"])
  );
}

function parseTrackFromPointList(source: Record<string, unknown>): TrainingHubTrackPoint[] {
  const pointList =
    pickArray(source, ["pointList", "points", "gpsList", "trackList"]) ?? [];
  const points: TrainingHubTrackPoint[] = [];

  for (const entry of pointList) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const point = entry as Record<string, unknown>;
    const lat = normalizeGpsCoordinate(
      toOptionalNumber(point.latitude ?? point.lat ?? point.gpsLat) ?? 0
    );
    const lon = normalizeGpsCoordinate(
      toOptionalNumber(point.longitude ?? point.lon ?? point.gpsLon) ?? 0
    );

    if (lat === undefined || lon === undefined) {
      continue;
    }

    points.push({
      lat,
      lon,
      elevation: normalizeTrackElevation(
        toOptionalNumber(point.altitude ?? point.elev ?? point.elevation)
      ),
      distance: normalizeActivityDistanceMeters(
        toOptionalNumber(point.distance ?? point.totalDistance)
      )
    });
  }

  return points;
}

function trackCandidateScore(points: TrainingHubTrackPoint[]): number {
  let score = 0;

  for (const point of points) {
    if (point.lat !== undefined && point.lon !== undefined) {
      score += 100;
    }

    if (point.elevation !== undefined) {
      score += 1;
    }
  }

  return score;
}

function combineTrackCandidates(
  candidates: TrainingHubTrackPoint[][]
): TrainingHubTrackPoint[] {
  const ranked = candidates
    .filter((points) => points.length > 0)
    .sort((left, right) => trackCandidateScore(right) - trackCandidateScore(left));

  if (ranked.length === 0) {
    return [];
  }

  const best = ranked[0]!;
  const elevationSource =
    ranked.find((points) =>
      points.some((point) => point.elevation !== undefined)
    ) ?? best;
  const gpsSource =
    ranked.find((points) =>
      points.some((point) => point.lat !== undefined && point.lon !== undefined)
    ) ?? best;

  const length = Math.max(best.length, elevationSource.length, gpsSource.length);
  const combined: TrainingHubTrackPoint[] = [];

  for (let index = 0; index < length; index += 1) {
    const gpsPoint = gpsSource[index];
    const elevationPoint = elevationSource[index];
    const basePoint = best[index] ?? gpsPoint ?? elevationPoint;

    if (!basePoint && !gpsPoint && !elevationPoint) {
      continue;
    }

    // The time of the fix, so it comes from the candidate the fix came from.
    const elapsed = gpsPoint ? gpsPoint.elapsed : basePoint?.elapsed;
    combined.push({
      lat: gpsPoint?.lat ?? basePoint?.lat,
      lon: gpsPoint?.lon ?? basePoint?.lon,
      elevation: elevationPoint?.elevation ?? basePoint?.elevation,
      distance: elevationPoint?.distance ?? basePoint?.distance ?? gpsPoint?.distance,
      ...(elapsed !== undefined ? { elapsed } : {})
    });
  }

  return combined;
}

function collectGraphListCandidates(graphList: unknown): TrainingHubTrackPoint[][] {
  const candidates: TrainingHubTrackPoint[][] = [];

  if (Array.isArray(graphList)) {
    for (const item of graphList) {
      if (!item || typeof item !== "object") {
        continue;
      }

      const series = item as Record<string, unknown>;
      candidates.push(parseTrackFromFrequencyList(series.frequencyList));
      candidates.push(parseTrackFromSeriesObject(series));
      candidates.push(parseTrackFromPointList(series));
    }
  } else if (graphList && typeof graphList === "object") {
    const series = graphList as Record<string, unknown>;
    candidates.push(parseTrackFromFrequencyList(series.frequencyList));
    candidates.push(parseTrackFromSeriesObject(series));
    candidates.push(parseTrackFromPointList(series));
  }

  return candidates;
}

/**
 * Put the track's clock into seconds, or drop it: the unit the series settles
 * on for the same clock (`pickElapsedDivisor`), because nothing in a payload
 * says what unit a stamp was in, and a clock off by a factor of a hundred would
 * replay a run at the wrong pace rather than fail.
 */
function checkTrackElapsed(
  points: TrainingHubTrackPoint[],
  durationSeconds: number | undefined
): TrainingHubTrackPoint[] {
  let last: number | undefined;
  for (let index = points.length - 1; index >= 0 && last === undefined; index -= 1) {
    last = points[index]!.elapsed;
  }
  if (last === undefined) {
    return points;
  }
  const divisor = pickElapsedDivisor(last, durationSeconds);
  return points.map(({ elapsed, ...point }) =>
    elapsed === undefined || divisor === undefined
      ? point
      : { ...point, elapsed: elapsed / divisor }
  );
}

function parseActivityTrack(
  raw: Record<string, unknown>,
  durationSeconds?: number
): TrainingHubActivityTrack | undefined {
  const candidates: TrainingHubTrackPoint[][] = [];

  if (Array.isArray(raw.frequencyList)) {
    candidates.push(parseTrackFromFrequencyList(raw.frequencyList));
  }

  candidates.push(...collectGraphListCandidates(raw.graphList));

  const gpsLightDuration = raw.gpsLightDuration;
  if (Array.isArray(gpsLightDuration)) {
    candidates.push(parseTrackFromFrequencyList(gpsLightDuration));
  } else if (gpsLightDuration && typeof gpsLightDuration === "object") {
    candidates.push(
      parseTrackFromSeriesObject(gpsLightDuration as Record<string, unknown>)
    );
  }

  const points = checkTrackElapsed(
    combineTrackCandidates(candidates),
    durationSeconds
  );

  if (!hasRoutePoints(points) && !hasElevationPoints(points)) {
    return undefined;
  }

  return trackFromPoints(points);
}

function parseNumericSeries(value: unknown): number[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    return undefined;
  }

  const numbers: number[] = [];
  for (const item of value) {
    const parsed = toOptionalNumber(item);
    if (parsed !== undefined) {
      numbers.push(parsed);
    }
  }

  return numbers.length > 0 ? numbers : undefined;
}

function pickNumericSeries(
  source: Record<string, unknown>,
  keys: string[]
): number[] | undefined {
  for (const key of keys) {
    const series = parseNumericSeries(source[key]);
    if (series) {
      return series;
    }
  }
  return undefined;
}

/**
 * Parallel per-sample arrays, one per recorded channel, as COROS lays them out
 * inside a `graphList` entry or at the root of the detail payload. Each is
 * independently present: a wrist-only run carries `hr` and `pace` and nothing
 * from the running-form group.
 */
interface ActivitySeriesChannels {
  elapsed?: number[];
  distance?: number[];
  hr?: number[];
  pace?: number[];
  /** Grade-adjusted pace, sent per sample on runs the watch graded. */
  adjustedPace?: number[];
  power?: number[];
  altitude?: number[];
  cadence?: number[];
  strideLength?: number[];
  groundTime?: number[];
  verticalOscillation?: number[];
  verticalRatio?: number[];
}

const SERIES_CHANNEL_KEYS: Record<keyof ActivitySeriesChannels, string[]> = {
  elapsed: ["timeList", "elapsedList", "secondList", "durationList"],
  distance: ["distanceList", "distance"],
  hr: ["heartRateList", "hrList", "heartRates", "heartRate", "avgHrList"],
  pace: ["paceList", "speedList", "avgPaceList"],
  adjustedPace: ["adjustedPaceList"],
  power: ["powerList", "wattsList", "avgPowerList"],
  altitude: ["altitudeList", "altitude", "elevationList", "elevation"],
  cadence: ["cadenceList", "cadence", "avgCadenceList"],
  strideLength: [
    "cadenceLengthList",
    "strideLengthList",
    "avgStrideLengthList",
    "cadenceLength"
  ],
  groundTime: ["groundTimeList", "groundTime"],
  verticalOscillation: [
    "verticalVibrationList",
    "strideHeightList",
    "verticalVibration"
  ],
  verticalRatio: [
    "verticalStrideRatioList",
    "strideRatioList",
    "verticalStrideRatio"
  ]
};

/**
 * Read every channel a source object carries. The channel-summary form of a
 * `graphList` entry — `{ key: "cadence", graphItem: { avg, max } }` — holds
 * objects rather than arrays under those names, so it drops out here and is
 * picked up by `graphChannelStat` instead.
 */
function pickSeriesChannels(
  source: Record<string, unknown>
): ActivitySeriesChannels {
  const channels: ActivitySeriesChannels = {};
  for (const [channel, keys] of Object.entries(SERIES_CHANNEL_KEYS) as [
    keyof ActivitySeriesChannels,
    string[]
  ][]) {
    const series = pickNumericSeries(source, keys);
    if (series) {
      channels[channel] = series;
    }
  }
  return channels;
}

function mergeSeriesArrays(
  channels: ActivitySeriesChannels
): TrainingHubActivitySeriesPoint[] {
  const length = Math.max(
    0,
    ...Object.values(channels).map((series) => series?.length ?? 0)
  );

  if (length === 0) {
    return [];
  }

  const points: TrainingHubActivitySeriesPoint[] = [];
  for (let index = 0; index < length; index += 1) {
    const point: TrainingHubActivitySeriesPoint = {};
    const { elapsed, distance, hr, pace, adjustedPace, power } = channels;

    // Left in the payload's own units; `scaleSeriesElapsed` converts the whole
    // channel once it can be checked against the activity duration.
    if (elapsed && elapsed[index] !== undefined && elapsed[index]! >= 0) {
      point.elapsed = elapsed[index];
    }
    if (distance && distance[index] !== undefined) {
      point.distance = normalizeActivityDistanceMeters(distance[index]);
    }
    if (hr && hr[index] !== undefined) {
      point.hr = Math.round(hr[index]!);
    }
    if (pace && pace[index] !== undefined) {
      const normalized = normalizeActivityDuration(pace[index]!) ?? pace[index]!;
      if (isPlausiblePaceSecondsPerKm(normalized)) {
        point.pace = normalized;
      }
    }
    if (adjustedPace && adjustedPace[index] !== undefined) {
      const normalized =
        normalizeActivityDuration(adjustedPace[index]!) ?? adjustedPace[index]!;
      if (isPlausiblePaceSecondsPerKm(normalized)) {
        point.adjustedPace = normalized;
      }
    }
    if (power && power[index] !== undefined) {
      point.power = Math.round(power[index]!);
    }

    assignFormSample(point, channels, index);

    if (Object.values(point).some((value) => value !== undefined)) {
      points.push(point);
    }
  }

  return points;
}

/**
 * Altitude and the running-form group, scaled the same way the summary and lap
 * fields are: altitude and stride length arrive x100, vertical oscillation in
 * millimetres, vertical ratio in tenths of a percent. A non-positive sample is
 * COROS's "not recorded" here, exactly as it is at activity level.
 */
function assignFormSample(
  point: TrainingHubActivitySeriesPoint,
  channels: ActivitySeriesChannels,
  index: number
): void {
  const samples: [keyof TrainingHubActivitySeriesPoint, number | undefined][] = [
    ["altitude", roundTo(normalizeTrackElevation(channels.altitude?.[index]), 1)],
    ["cadence", positiveNumber(channels.cadence?.[index])],
    [
      "strideLength",
      roundTo(corosCentimetersToMeters(positiveNumber(channels.strideLength?.[index])), 2)
    ],
    ["groundTime", positiveNumber(channels.groundTime?.[index])],
    [
      "verticalOscillation",
      roundTo(
        millimetresToCentimetres(positiveNumber(channels.verticalOscillation?.[index])),
        1
      )
    ],
    [
      "verticalRatio",
      roundTo(tenthsToUnits(positiveNumber(channels.verticalRatio?.[index])), 1)
    ]
  ];

  for (const [field, value] of samples) {
    if (value !== undefined) {
      point[field] = field === "cadence" || field === "groundTime"
        ? Math.round(value)
        : value;
    }
  }
}

/**
 * Per-point field names inside a `frequencyList`, where COROS sends an array of
 * sample objects rather than one array per channel. Distance keeps its own
 * `normalizeActivityDistanceMeters` treatment in `mergeSeriesArrays`, so the
 * raw value is collected here unscaled, exactly as the parallel-array form is.
 */
const FREQUENCY_POINT_KEYS: Record<keyof ActivitySeriesChannels, string[]> = {
  elapsed: ["time", "elapsed", "second", "duration"],
  distance: ["distance", "totalDistance"],
  // `heart` is what COROS actually calls it here, verified against a live run;
  // the camel-cased spellings below it are other endpoints'. Note that the same
  // sample also carries `heartLevel`, which is a zone index and not a pulse —
  // only an exact key match keeps the two apart.
  hr: ["heart", "heartRate", "hr", "avgHr"],
  // `speed` is seconds per kilometre here despite the name: a live sample reads
  // 433 against a run averaging 421 s/km. `isPlausiblePaceSecondsPerKm` in
  // `mergeSeriesArrays` is what refuses the reading if a payload ever means it.
  pace: ["pace", "speed", "avgPace"],
  adjustedPace: ["adjustedPace"],
  power: ["power", "watts", "avgPower"],
  altitude: ["altitude", "elevation", "elev"],
  cadence: ["cadence", "avgCadence"],
  strideLength: ["cadenceLength", "strideLength", "avgStrideLength"],
  groundTime: ["groundTime"],
  verticalOscillation: ["verticalVibration", "strideHeight"],
  verticalRatio: ["verticalStrideRatio", "strideRatio"]
};

/**
 * Read every channel out of an array of sample objects.
 *
 * A channel is kept when **any** sample carries it, and an absent reading stays
 * as a hole at its own index. Alignment is what matters, and holes preserve it
 * exactly — it is *dropping* absent samples that would shift a sparse channel
 * onto the wrong points. Requiring every sample to carry a channel was the
 * stricter reading of that rule and it threw nearly everything away: a live run
 * carried heart rate, pace, cadence, power and the whole running-form group on
 * 5 135 of 5 149 samples, and each was discarded over its first few readings,
 * leaving a 5 139-point series with distance alone.
 */
function channelsFromFrequencyList(list: unknown[]): ActivitySeriesChannels {
  const points = list.filter(
    (entry): entry is Record<string, unknown> =>
      Boolean(entry) && typeof entry === "object"
  );
  if (points.length === 0) {
    return {};
  }

  const channels: ActivitySeriesChannels = {};
  for (const [channel, keys] of Object.entries(FREQUENCY_POINT_KEYS) as [
    keyof ActivitySeriesChannels,
    string[]
  ][]) {
    if (channel === "elapsed") {
      continue;
    }
    const values = readSampleChannel(points, keys);
    if (values.some((value) => value !== undefined)) {
      channels[channel] = values as number[];
    }
  }

  const elapsed = readFrequencyElapsed(points);
  if (elapsed) {
    channels.elapsed = elapsed as number[];
  }

  return channels;
}

/** Each sample's reading under the first of `keys` it carries, a hole where it carries none. */
function readSampleChannel(
  points: Record<string, unknown>[],
  keys: readonly string[]
): (number | undefined)[] {
  return points.map((point) => {
    for (const key of keys) {
      const value = toOptionalNumber(point[key]);
      if (value !== undefined) {
        return value;
      }
    }
    return undefined;
  });
}

/**
 * The clock of a `frequencyList`, one reading per sample object, in whatever
 * unit it was written in (`pickElapsedDivisor` settles that). An elapsed column
 * under one of its own names wins; failing that the samples' absolute
 * `timestamp` (hundredths of a second on a live run), rebased on the first
 * stamped sample — the rebase is only ever right for an absolute clock.
 *
 * The series and the route map's track both read their clock here, so a sample
 * and a track point from the same list sit at the same second: the map colours
 * the route by joining the two.
 */
function readFrequencyElapsed(
  points: Record<string, unknown>[]
): (number | undefined)[] | undefined {
  const named = readSampleChannel(points, FREQUENCY_POINT_KEYS.elapsed);
  if (named.some((value) => value !== undefined)) {
    return named;
  }

  const stamps = readSampleChannel(points, ["timestamp"]);
  const base = stamps.find((value) => value !== undefined);
  return base === undefined
    ? undefined
    : stamps.map((value) => (value === undefined ? undefined : value - base));
}

/**
 * Which unit a clock was written in: the divisor (1, 100 or 1000) that brings
 * its last reading within 10% of the activity's own length, or undefined when
 * none does — then the clock is a timestamp of some other kind.
 */
function pickElapsedDivisor(
  lastReading: number,
  durationSeconds: number | undefined
): number | undefined {
  return durationSeconds && durationSeconds > 0
    ? [1, 100, 1000].find(
        (candidate) =>
          Math.abs(lastReading / candidate - durationSeconds) <= durationSeconds * 0.1
      )
    : undefined;
}

function collectSeriesCandidates(raw: Record<string, unknown>): TrainingHubActivitySeriesPoint[][] {
  const candidates: TrainingHubActivitySeriesPoint[][] = [];

  const pushMerged = (channels: ActivitySeriesChannels): void => {
    const merged = mergeSeriesArrays(channels);
    if (merged.length > 0) {
      candidates.push(merged);
    }
  };

  pushMerged(pickSeriesChannels(raw));

  const graphList = raw.graphList;
  const graphItems = Array.isArray(graphList)
    ? graphList
    : graphList && typeof graphList === "object"
      ? [graphList]
      : [];

  for (const item of graphItems) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const series = item as Record<string, unknown>;
    const channels = pickSeriesChannels(series);
    if (Array.isArray(series.frequencyList)) {
      pushMerged({ ...channelsFromFrequencyList(series.frequencyList), ...channels });
    } else {
      pushMerged(channels);
    }
  }

  if (Array.isArray(raw.frequencyList)) {
    pushMerged(channelsFromFrequencyList(raw.frequencyList));
  }

  return candidates;
}

/**
 * Put the `elapsed` channel into seconds, or drop it.
 *
 * COROS is inconsistent about time units across its endpoints — detail payloads
 * store durations at 0.01 s precision, the list API sends seconds — and there
 * is no field in the payload that says which one a sample array used. So rather
 * than guess, the last sample is checked against the activity's own duration:
 * whichever divisor lands within 10% of it is the right one, and if neither
 * does the channel is a timestamp of some other kind and is removed. A wrong
 * time column in front of the coach is worse than no time column.
 */
function scaleSeriesElapsed(
  points: TrainingHubActivitySeriesPoint[],
  durationSeconds: number | undefined
): TrainingHubActivitySeriesPoint[] {
  const last = [...points].reverse().find((point) => point.elapsed !== undefined);
  if (last?.elapsed === undefined) {
    return points;
  }

  const divisor = pickElapsedDivisor(last.elapsed, durationSeconds);

  return points.map((point) => {
    if (point.elapsed === undefined) {
      return point;
    }
    if (divisor === undefined) {
      const { elapsed: _dropped, ...rest } = point;
      return rest;
    }
    return { ...point, elapsed: Math.round(point.elapsed / divisor) };
  });
}

export function parseActivitySeries(
  raw: Record<string, unknown>,
  durationSeconds?: number
): TrainingHubActivitySeriesPoint[] {
  const candidates = collectSeriesCandidates(raw);
  if (candidates.length === 0) {
    return [];
  }

  const best = candidates.sort((left, right) => right.length - left.length)[0] ?? [];
  return scaleSeriesElapsed(best, durationSeconds);
}

/**
 * Re-exported so every caller that already reaches for it here keeps working.
 * The implementation moved to `activitySeries` when the Running chart became a
 * second reader — see the header there for why the bucket rules are shared.
 */
export { downsampleActivitySeries } from "./activitySeries";

interface SeriesColumn {
  header: string;
  value: (point: TrainingHubActivitySeriesPoint) => string | undefined;
}

/**
 * Elapsed time as `m:ss` or `h:mm:ss`. Kept local rather than reusing the chat
 * formatter's copy, which lives downstream of this module.
 */
function formatElapsedClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const paddedSeconds = String(secs).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${paddedSeconds}`
    : `${minutes}:${paddedSeconds}`;
}

/**
 * Columns added only when some sample carries them, so a wrist-only run keeps
 * the four-column table it had before and a Pace Pro run with a pod gains the
 * altitude and running-form columns. Distance, HR, pace and power stay
 * unconditional on anything that moves: they are what a coach reads first, and
 * a dash reads better than a table whose shape moves between activities. A gym
 * session has HR alone, and a sport that may or may not cover ground
 * (`effort`) has a distance and a speed only where it did, as its laps do.
 */
function optionalSeriesColumns(unitSystem: UnitSystem): SeriesColumn[] {
  return [
    {
      header: `Alt (${elevationUnit(unitSystem)})`,
      value: (point) =>
        point.altitude !== undefined
          ? `${Math.round(metersToElevation(point.altitude, unitSystem))}`
          : undefined
    },
    { header: "Cad", value: (point) => point.cadence?.toFixed(0) },
    { header: "Stride (m)", value: (point) => point.strideLength?.toFixed(2) },
    { header: "GCT (ms)", value: (point) => point.groundTime?.toFixed(0) },
    { header: "VO (cm)", value: (point) => point.verticalOscillation?.toFixed(1) },
    { header: "Vert ratio (%)", value: (point) => point.verticalRatio?.toFixed(1) }
  ];
}

export function formatActivitySeriesForChat(
  points: TrainingHubActivitySeriesPoint[],
  unitSystem: UnitSystem = "metric",
  /** How the sport is read (`activityReading`), which decides the columns. */
  reading: ActivityReading = "pace"
): string {
  if (points.length === 0) {
    return "Time series: no HR/pace/power samples available.";
  }

  const swim = reading === "swim";
  const speed = readsSpeed(reading);
  const moves = readsMovement(reading);
  const coversGround =
    moves && (reading !== "effort" || points.some((point) => (point.distance ?? 0) > 0));
  const hasElapsed = points.some((point) => point.elapsed !== undefined);
  // A gym session carried Distance, Pace and Power on every row, all dashes,
  // which the model read as figures to talk about.
  const optional = moves
    ? optionalSeriesColumns(unitSystem).filter((column) =>
        points.some((point) => column.value(point) !== undefined)
      )
    : [];

  const header = [
    hasElapsed ? "Time" : undefined,
    coversGround ? "Distance" : undefined,
    "HR",
    coversGround ? (speed ? "Speed" : swim ? "Pace /100" : "Pace") : undefined,
    moves ? "Power" : undefined,
    ...optional.map((column) => column.header)
  ]
    .filter(Boolean)
    .join(" | ");

  const rows = points.map((point) =>
    [
      hasElapsed
        ? point.elapsed !== undefined
          ? formatElapsedClock(point.elapsed)
          : "—"
        : undefined,
      coversGround
        ? point.distance !== undefined
          ? formatDistanceValue(point.distance, unitSystem, { swim })
          : "—"
        : undefined,
      point.hr !== undefined ? `${point.hr}` : "—",
      coversGround
        ? point.pace !== undefined
          ? speed
            ? formatSpeedValue(3600 / point.pace, unitSystem)
            : swim
              ? formatSwimPace(point.pace, unitSystem).replace(" /", "/")
              : formatPaceValue(point.pace, unitSystem).replace(" /", "/")
          : "—"
        : undefined,
      moves ? (point.power !== undefined ? `${point.power} W` : "—") : undefined,
      ...optional.map((column) => column.value(point) ?? "—")
    ]
      .filter((cell) => cell !== undefined)
      .join(" | ")
  );

  return ["Time series (downsampled):", header, ...rows].join("\n");
}

/**
 * `targetType` as COROS numbers it — the table in docs/coros-plan-write-api.md,
 * which `decodeCorosIntensity` and the workout builder have always used. This
 * parser had its own reading of the same field and got two of them wrong: reps
 * were taken from 1 (Open, which carries no value) instead of 3, so a real
 * strength plan showed its sets and no reps at all, and 6 — a training load,
 * a bare 0-999 integer — was read as a weight in kilograms.
 */
const COROS_TARGET_TYPE_REPS = 3;
const COROS_TARGET_TYPE_TIME = 2;
const COROS_TARGET_TYPE_DISTANCE = 5;
const COROS_TARGET_TYPE_LOAD = 6;

/**
 * The prescribed load of a strength exercise, in kilograms.
 *
 * It lives in the step's intensity, not in a field of its own: COROS sends no
 * `weight` or `weightValue` anywhere in a plan payload, so the old reading of
 * those two names never once produced a number, and the training-load fallback
 * behind them produced the wrong one. `decodeCorosIntensity` is the one place
 * that knows the stored figure is grams and that `intensityDisplayUnit` only
 * says how to print it.
 */
function scheduledExerciseWeightKg(
  exercise: Record<string, unknown>
): number | undefined {
  try {
    const { intensity } = decodeCorosIntensity(exercise);
    if (intensity.type !== "weight" || intensity.mode !== "weight") {
      return undefined;
    }
    const kilograms =
      intensity.unit === "lb"
        ? intensity.value / POUNDS_PER_KILOGRAM
        : intensity.value;
    return kilograms > 0 ? kilograms : undefined;
  } catch {
    return undefined;
  }
}

export function parseScheduledExercises(
  program: Record<string, unknown> | undefined
): TrainingHubScheduledExercise[] {
  if (!program) {
    return [];
  }

  const exercises = Array.isArray(program.exercises) ? program.exercises : [];
  const parsed: TrainingHubScheduledExercise[] = [];

  for (const item of exercises) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const exercise = item as Record<string, unknown>;
    const name =
      pickString(exercise, ["name", "exerciseName", "title"]) ?? "Exercise";
    const targetType = toOptionalNumber(exercise.targetType);
    const sets = toOptionalNumber(exercise.sets) ?? 1;
    const reps =
      toOptionalNumber(exercise.reps) ??
      (targetType === COROS_TARGET_TYPE_REPS
        ? toOptionalNumber(exercise.targetValue)
        : undefined);
    const weight = scheduledExerciseWeightKg(exercise);
    const targetLabel = formatScheduledExerciseTarget(exercise, targetType);
    const targetValue = toOptionalNumber(exercise.targetValue);
    // Rest type 1 is a timed rest; the others are none or until pressed.
    const restSec = toOptionalNumber(exercise.restType) === 1 ? toOptionalNumber(exercise.restValue) : undefined;
    const corosExerciseType = toOptionalNumber(exercise.exerciseType);

    parsed.push({
      name,
      sets,
      reps,
      weight,
      targetType,
      targetLabel,
      ...(/^[TS]\d{4}$/i.test(name) ? { key: name.toUpperCase() } : {}),
      ...(corosExerciseType !== undefined ? { corosExerciseType } : {}),
      ...(restSec !== undefined && restSec > 0 ? { restSec } : {}),
      ...(targetType === COROS_TARGET_TYPE_TIME && targetValue
        ? { holdSec: normalizeActivityDuration(targetValue) ?? targetValue }
        : {})
    });
  }

  return parsed;
}

function formatScheduledExerciseTarget(
  exercise: Record<string, unknown>,
  targetType?: number
): string | undefined {
  const targetValue = toOptionalNumber(exercise.targetValue);
  if (targetType === COROS_TARGET_TYPE_DISTANCE && targetValue) {
    return `${(corosWorkoutDistanceToMeters(targetValue) / 1000).toFixed(2)} km`;
  }
  if (targetType === COROS_TARGET_TYPE_TIME && targetValue) {
    const seconds = normalizeActivityDuration(targetValue) ?? targetValue;
    const minutes = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    return `${minutes}:${String(secs).padStart(2, "0")}`;
  }
  if (targetType === COROS_TARGET_TYPE_REPS && targetValue) {
    return `${Math.round(targetValue)} reps`;
  }
  if (targetType === COROS_TARGET_TYPE_LOAD && targetValue) {
    return `${Math.round(targetValue)} load`;
  }
  const intensity = pickString(exercise, ["intensityText", "intensity"]);
  return intensity;
}

export function formatScheduledExercisesForChat(
  exercises: TrainingHubScheduledExercise[],
  unitSystem: UnitSystem = "metric",
  swim = false
): string | undefined {
  if (exercises.length === 0) {
    return undefined;
  }

  return exercises
    .map((exercise) => {
      const parts = [exercise.name];
      if (exercise.sets && exercise.sets > 1) {
        parts.push(`${exercise.sets} sets`);
      }
      if (exercise.reps) {
        parts.push(`${Math.round(exercise.reps)} reps`);
      }
      // A load and a target are two different things — a farmer's carry is 24 kg
      // *for two minutes* — and the weight used to stand in for the target only
      // because it was never populated. Skip the target when the reps above
      // already are it.
      const repsLabel = exercise.reps
        ? `${Math.round(exercise.reps)} reps`
        : undefined;
      if (exercise.targetLabel && exercise.targetLabel !== repsLabel) {
        const distanceMatch = exercise.targetLabel.match(/^([\d.]+)\s*(km|m)$/i);
        if (distanceMatch) {
          const amount = Number(distanceMatch[1]);
          const sourceKm = distanceMatch[2]?.toLowerCase() === "km";
          parts.push(
            Number.isFinite(amount)
              ? formatDistanceValue(amount * (sourceKm ? 1_000 : 1), unitSystem, {
                  swim: swim || !sourceKm
                })
              : exercise.targetLabel
          );
        } else {
          parts.push(exercise.targetLabel);
        }
      }
      if (exercise.weight) {
        parts.push(formatWeightValue(exercise.weight, unitSystem, 1));
      }
      return parts.join(" · ");
    })
    .join("; ");
}

function isImplausibleMetricRatio(
  detailValue?: number,
  listValue?: number
): boolean {
  if (
    detailValue === undefined ||
    listValue === undefined ||
    detailValue <= 0 ||
    listValue <= 0
  ) {
    return false;
  }

  const ratio = detailValue / listValue;
  return ratio > 10 || ratio < 0.1;
}

function coalesceActivityMetric(
  detailValue: number | undefined,
  listValue: number | undefined
): number | undefined {
  if (detailValue === undefined) {
    return listValue;
  }

  if (listValue === undefined) {
    return detailValue;
  }

  if (isImplausibleMetricRatio(detailValue, listValue)) {
    return listValue;
  }

  return detailValue;
}

export function mergeActivityDetailWithList(
  detail: TrainingHubActivityDetail,
  listActivity: TrainingHubActivity
): TrainingHubActivityDetail {
  return {
    ...detail,
    activityId: detail.activityId ?? listActivity.activityId,
    name: detail.name ?? listActivity.name,
    sportType: detail.sportType ?? listActivity.sportType,
    sportName:
      detail.sportName ??
      listActivity.sportName ??
      corosSportName(
        detail.sportType ?? listActivity.sportType,
        undefined
      ),
    startTime: detail.startTime ?? listActivity.startTime,
    duration: coalesceActivityMetric(detail.duration, listActivity.duration),
    elapsedDuration: coalesceActivityMetric(
      detail.elapsedDuration,
      listActivity.elapsedDuration
    ),
    distance: coalesceActivityMetric(detail.distance, listActivity.distance),
    avgHr: coalesceActivityMetric(detail.avgHr, listActivity.avgHr),
    maxHr: coalesceActivityMetric(detail.maxHr, listActivity.maxHr),
    calories: coalesceActivityMetric(detail.calories, listActivity.calories),
    elevationGain: coalesceActivityMetric(
      detail.elevationGain,
      listActivity.elevationGain
    ),
    trainingLoad: coalesceActivityMetric(
      detail.trainingLoad,
      listActivity.trainingLoad
    )
  };
}

// ----- Dynamics, zones, effect and weather from the activity detail payload -----

/** COROS's HR zone channel in `zoneList`. 130 is pace, 134 power. */
const COROS_HR_ZONE_TYPE = 126;
const COROS_PACE_ZONE_TYPE = 130;
/** The same pace zones, scored on grade-adjusted pace. */
const COROS_ADJUSTED_PACE_ZONE_TYPE = 173;

// A weather temperature arrives in tenths of a degree. Anything outside this
// band is a sentinel rather than a reading (`sweatLoss: 65535` in the same
// payload shows COROS does use them).
const MIN_WEATHER_TEMPERATURE_TENTHS = -600;
const MAX_WEATHER_TEMPERATURE_TENTHS = 600;

/**
 * COROS writes 0, not null, for every dynamics and effect field its device did
 * not record: a strength session comes back with `avgCadence: 0`,
 * `avgStrideLength: 0`, `avgPower: 0` and the rest. Reading those as values
 * would put "cadence 0 spm" in front of the coach on every gym session, so a
 * non-positive number means absent throughout this section.
 */
function positiveNumber(value: unknown): number | undefined {
  const numeric = toOptionalNumber(value);
  return numeric !== undefined && numeric > 0 ? numeric : undefined;
}

function roundTo(value: number | undefined, decimals: number): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** `graphList` holds `{ key, type, graphItem: { avg, max, min, sum, … } }`. */
function graphChannelStat(
  raw: Record<string, unknown>,
  key: string,
  stat: "avg" | "max"
): number | undefined {
  for (const entry of pickArray(raw, ["graphList"]) ?? []) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const channel = entry as Record<string, unknown>;
    if (channel.key !== key) {
      continue;
    }
    const item = channel.graphItem;
    if (!item || typeof item !== "object") {
      continue;
    }
    return positiveNumber((item as Record<string, unknown>)[stat]);
  }

  return undefined;
}

/**
 * A maximum is only kept when it actually exceeds its own average. COROS emits
 * pairs that cannot both be true — the `cadenceLength` channel comes back
 * `{ avg: 99, max: 97 }` on a real run — and "stride length 0.99 m (max
 * 0.97 m)" in front of the coach is worse than reporting no maximum at all.
 */
function maxAbove(
  average: number | undefined,
  maximum: number | undefined
): number | undefined {
  if (maximum === undefined) {
    return undefined;
  }

  return average !== undefined && maximum < average ? undefined : maximum;
}

export function parseActivityDynamics(
  raw: Record<string, unknown>,
  summary: Record<string, unknown>
): TrainingHubActivityDynamics | undefined {
  // Summary first, graph channel second: where both are populated they agree,
  // and where the summary is zeroed the channel still carries the number.
  const avgCadence =
    positiveNumber(summary.avgCadence) ?? graphChannelStat(raw, "cadence", "avg");
  const strideLength = roundTo(
    corosCentimetersToMeters(
      positiveNumber(summary.avgStepLen) ??
        graphChannelStat(raw, "cadenceLength", "avg")
    ),
    2
  );
  const groundTime =
    positiveNumber(summary.avgGroundTime) ??
    graphChannelStat(raw, "groundTime", "avg");
  const verticalOscillation = roundTo(
    millimetresToCentimetres(
      positiveNumber(summary.avgVertVibration) ??
        graphChannelStat(raw, "verticalVibration", "avg")
    ),
    1
  );
  const verticalRatio = roundTo(
    tenthsToUnits(
      positiveNumber(summary.avgVertRatio) ??
        graphChannelStat(raw, "verticalStrideRatio", "avg")
    ),
    1
  );
  const avgPower =
    positiveNumber(summary.avgPower) ?? graphChannelStat(raw, "power", "avg");

  const dynamics: TrainingHubActivityDynamics = {
    avgCadence,
    maxCadence: maxAbove(
      avgCadence,
      positiveNumber(summary.maxCadence) ?? graphChannelStat(raw, "cadence", "max")
    ),
    strideLength,
    maxStrideLength: maxAbove(
      strideLength,
      roundTo(
        corosCentimetersToMeters(
          positiveNumber(summary.maxStepLen) ??
            graphChannelStat(raw, "cadenceLength", "max")
        ),
        2
      )
    ),
    groundTime,
    maxGroundTime: maxAbove(
      groundTime,
      positiveNumber(summary.maxGroundTime) ??
        graphChannelStat(raw, "groundTime", "max")
    ),
    verticalOscillation,
    maxVerticalOscillation: maxAbove(
      verticalOscillation,
      roundTo(
        millimetresToCentimetres(
          positiveNumber(summary.maxVertVibration) ??
            graphChannelStat(raw, "verticalVibration", "max")
        ),
        1
      )
    ),
    verticalRatio,
    maxVerticalRatio: maxAbove(
      verticalRatio,
      roundTo(
        tenthsToUnits(
          positiveNumber(summary.maxVertRatio) ??
            graphChannelStat(raw, "verticalStrideRatio", "max")
        ),
        1
      )
    ),
    avgPower,
    maxPower: maxAbove(
      avgPower,
      positiveNumber(summary.maxPower) ?? graphChannelStat(raw, "power", "max")
    )
  };

  return Object.values(dynamics).some((value) => value !== undefined)
    ? dynamics
    : undefined;
}

function millimetresToCentimetres(value?: number): number | undefined {
  return value === undefined ? undefined : value / 10;
}

function tenthsToUnits(value?: number): number | undefined {
  return value === undefined ? undefined : value / 10;
}

/**
 * The activity's own HR zone split. Bucket 0 is COROS's Zone 1, the time under
 * the first bound, and repeats zone 2's bounds instead of carrying its own, so
 * its `low` is dropped and only the ceiling is kept.
 */
export function parseActivityHrZones(
  raw: Record<string, unknown>
): TrainingHubActivityZoneBucket[] {
  for (const entry of pickArray(raw, ["zoneList"]) ?? []) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const group = entry as Record<string, unknown>;
    if (toOptionalNumber(group.type) !== COROS_HR_ZONE_TYPE) {
      continue;
    }

    const buckets = (pickArray(group, ["zoneItemList"]) ?? [])
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === "object"
      )
      .map((item, position) => {
        const index = toOptionalNumber(item.zoneIndex) ?? position;
        return {
          index,
          ...(index > 0 ? { low: positiveNumber(item.leftScope) } : {}),
          high: positiveNumber(
            index > 0 ? item.rightScope : item.leftScope
          ),
          seconds: positiveNumber(item.second),
          percent: toOptionalNumber(item.percent)
        };
      });

    if (buckets.some((bucket) => bucket.seconds !== undefined)) {
      return buckets;
    }
  }

  return [];
}

/**
 * The model the HR zone split was scored on — `zoneType` beside it in
 * `zoneList`, the same numbering as the profile's `hrZoneType`. Some
 * activities carry 0, which names nothing.
 */
export function parseActivityHrZoneType(
  raw: Record<string, unknown>
): number | undefined {
  for (const entry of pickArray(raw, ["zoneList"]) ?? []) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const group = entry as Record<string, unknown>;
    if (toOptionalNumber(group.type) === COROS_HR_ZONE_TYPE) {
      return positiveNumber(group.zoneType);
    }
  }

  return undefined;
}

/**
 * The pace zones of `zoneList` (type 130). Each bucket runs from `leftScope`,
 * its slow edge, to `rightScope`, its fast one, in milliseconds per kilometre
 * — a live run reads zone 1 as 468000 to 397000. Bucket 0 repeats zone 1's
 * scopes the way the heart-rate list does, and only its slow edge means
 * anything: it is everything slower. The top bucket's fast edge is a sentinel
 * (162000, 2:42/km).
 */
export function parseActivityPaceZones(
  raw: Record<string, unknown>,
  type: number = COROS_PACE_ZONE_TYPE
): TrainingHubActivityZoneBucket[] {
  const seconds = (value: unknown) => {
    const scope = positiveNumber(value);
    return scope === undefined ? undefined : scope / 1000;
  };
  for (const entry of pickArray(raw, ["zoneList"]) ?? []) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const group = entry as Record<string, unknown>;
    if (toOptionalNumber(group.type) !== type) {
      continue;
    }

    const buckets = (pickArray(group, ["zoneItemList"]) ?? [])
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === "object"
      )
      .map((item, position): TrainingHubActivityZoneBucket => {
        const index = toOptionalNumber(item.zoneIndex) ?? position;
        return index > 0
          ? {
              index,
              low: seconds(item.rightScope),
              high: seconds(item.leftScope),
              seconds: positiveNumber(item.second),
              percent: toOptionalNumber(item.percent)
            }
          : {
              index,
              low: seconds(item.leftScope),
              seconds: positiveNumber(item.second),
              percent: toOptionalNumber(item.percent)
            };
      });

    if (buckets.some((bucket) => bucket.seconds !== undefined)) {
      return buckets;
    }
  }

  return [];
}

export function parseActivityEffect(
  summary: Record<string, unknown>
): TrainingHubActivityEffect | undefined {
  const effect: TrainingHubActivityEffect = {
    aerobic: positiveNumber(summary.aerobicEffect),
    anaerobic: positiveNumber(summary.anaerobicEffect),
    vo2max: positiveNumber(summary.currentVo2Max) ?? positiveNumber(summary.hrmVo2Max)
  };

  return Object.values(effect).some((value) => value !== undefined)
    ? effect
    : undefined;
}

function parseWeatherTenthsOfDegree(value: unknown): number | undefined {
  const tenths = toOptionalNumber(value);
  if (
    tenths === undefined ||
    tenths < MIN_WEATHER_TEMPERATURE_TENTHS ||
    tenths > MAX_WEATHER_TEMPERATURE_TENTHS
  ) {
    return undefined;
  }

  return Math.round(tenths) / 10;
}

/**
 * Temperature and humidity only. `windSpeed` is in the same object but its unit
 * cannot be pinned down from the payload — `windDirection: 2250` reads as 225.0
 * degrees, which would make `windSpeed: 200` either 20 km/h or 20 m/s, and the
 * two lead to opposite coaching advice. Left out rather than guessed.
 */
export function parseActivityWeather(
  raw: Record<string, unknown>
): TrainingHubActivityWeather | undefined {
  const weather = pickObject(raw, ["weather"]);
  if (!weather) {
    return undefined;
  }

  const humidityTenths = toOptionalNumber(weather.humidity);
  const parsed: TrainingHubActivityWeather = {
    temperatureC: parseWeatherTenthsOfDegree(weather.temperature),
    feelsLikeC: parseWeatherTenthsOfDegree(weather.bodyFeelTemp),
    humidityPct:
      humidityTenths !== undefined && humidityTenths > 0 && humidityTenths <= 1000
        ? Math.round(humidityTenths) / 10
        : undefined
  };

  return Object.values(parsed).some((value) => value !== undefined)
    ? parsed
    : undefined;
}

/**
 * What the detail says beyond the session itself: the heart rate after the
 * stop (`recoveryHr`: `hrList` a reading a second, 0 a gap; `stopTimestamp` in
 * seconds), the gear linked to it (`usedGearList`) and the watch that recorded
 * it (`deviceList`). Probed 2026-12-18 against COROS MCP's
 * `queryActivityDetail`, which states the same three ("164 → 139 bpm; 1 min
 * 146 bpm, 2 min 139 bpm" is `hrList[0]`, `[59]`, `[119]`).
 */
export function activityRecoveryAndGear(raw: Record<string, unknown>): Pick<
  TrainingHubActivityDetail,
  "recoveryHr" | "gear" | "devices"
> {
  const result: Pick<TrainingHubActivityDetail, "recoveryHr" | "gear" | "devices"> = {};

  const recovery = pickObject(raw, ["recoveryHr"]);
  const list = recovery && Array.isArray(recovery.hrList) ? recovery.hrList : [];
  const bpm = list.map((value) => {
    const reading = toOptionalNumber(value);
    return reading !== undefined && reading >= 25 && reading <= 250 ? Math.round(reading) : null;
  });
  if (bpm.some((value) => value !== null)) {
    const stop = toOptionalNumber(recovery?.stopTimestamp);
    result.recoveryHr = {
      ...(stop !== undefined && stop > 0 ? { stoppedAt: stop * 1000 } : {}),
      bpm
    };
  }

  const gear = (Array.isArray(raw.usedGearList) ? raw.usedGearList : []).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const name = [item.gearName, item.brandName].find(
      (value): value is string => typeof value === "string" && value.trim() !== ""
    );
    if (!name) return [];
    const type = toOptionalNumber(item.type);
    return [{ name: name.trim(), ...(type !== undefined ? { type } : {}) }];
  });
  if (gear.length > 0) result.gear = gear;

  const devices = (Array.isArray(raw.deviceList) ? raw.deviceList : []).flatMap((entry) => {
    const name = entry && typeof entry === "object" ? (entry as Record<string, unknown>).name : undefined;
    return typeof name === "string" && name.trim() !== "" ? [name.trim()] : [];
  });
  if (devices.length > 0) result.devices = devices;

  return result;
}

/** Grade-adjusted pace, seconds per kilometre. */
function parseAdjustedPace(summary: Record<string, unknown>): number | undefined {
  const raw = positiveNumber(summary.adjustedPace);
  if (raw === undefined) {
    return undefined;
  }

  const normalized = normalizeActivityDuration(raw) ?? raw;
  return isPlausiblePaceSecondsPerKm(normalized) ? normalized : undefined;
}

/**
 * `pauseList`, moved onto the activity's own clock.
 *
 * Each entry carries absolute `startTimestamp`/`endTimestamp` and a `duration`,
 * all in hundredths of a second like every other time in this payload; the
 * activity's `summary.startTimestamp` is on the same clock, so the offset needs
 * no unit guess. Verified live against a run paused twice: 694 s and 2 218 s,
 * which is exactly the jump in its `frequencyList` timestamps at both points
 * and exactly `totalTime - workoutTime`.
 */
function parseActivityPauses(
  raw: Record<string, unknown>,
  summary: Record<string, unknown>
): TrainingHubActivityPause[] {
  const activityStart =
    toOptionalNumber(summary.startTimestamp) ?? toOptionalNumber(raw.startTimestamp);
  const entries = pickArray(raw, ["pauseList"]) ?? [];
  if (activityStart === undefined || entries.length === 0) {
    return [];
  }

  const pauses: TrainingHubActivityPause[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") {
      continue;
    }
    const pause = entry as Record<string, unknown>;
    const startStamp = toOptionalNumber(pause.startTimestamp);
    const endStamp = toOptionalNumber(pause.endTimestamp);
    if (startStamp === undefined || startStamp < activityStart) {
      continue;
    }
    const duration = normalizeCorosDetailDurationSeconds(
      toOptionalNumber(pause.duration) ??
        (endStamp !== undefined ? endStamp - startStamp : undefined)
    );
    if (duration === undefined) {
      continue;
    }
    pauses.push({ start: Math.round((startStamp - activityStart) / 100), duration });
  }

  return pauses.sort((left, right) => left.start - right.start);
}

/**
 * One COROS detail payload, parsed. `listSportType` is the list row's sport,
 * for a payload that names none: a swim's lengths are read only on a swim.
 */
export function parseActivityDetail(
  raw: Record<string, unknown>,
  listSportType?: number
): TrainingHubActivityDetail {
  const summary = pickObject(raw, ["summaryInfo", "summary", "activitySummary"]) ?? raw;
  const laps = extractActivityLaps(raw);

  const elapsedRaw = pickActivityNumber(raw, summary, ["totalTime", "duration"]);
  const distanceRaw = pickActivityNumber(raw, summary, ["distance", "totalDistance"]);
  const elevationRaw = pickActivityNumber(raw, summary, [
    "ascent",
    "elevationGain",
    "totalAscent",
    "elevGain"
  ]);
  const descentRaw = pickActivityNumber(raw, summary, [
    "descent",
    "elevationLoss",
    "totalDescent",
    "elevLoss"
  ]);
  const elapsedDuration = normalizeCorosDetailDurationSeconds(elapsedRaw);
  const duration =
    normalizeCorosDetailDurationSeconds(pickActivityNumber(raw, summary, ["workoutTime"])) ??
    elapsedDuration;
  const pauses = parseActivityPauses(raw, summary);
  // The samples and the track run on the wall clock, so their unit is found
  // against the span they cover — pauses included. Activity time would miss
  // the 10% band on any run that stopped long enough to matter.
  const wallClock = elapsedDuration ?? duration;
  const track = parseActivityTrack(raw, wallClock);
  const sportType = toOptionalNumber(raw.sportType) ?? toOptionalNumber(summary.sportType);
  const swim = parseSwimDetail(raw, { sportType: sportType ?? listSportType, laps });
  const climb = parseClimbDetail(raw, { sportType: sportType ?? listSportType });

  return {
    activityId:
      pickString(raw, ["labelId", "activityId"]) ??
      pickString(summary, ["labelId", "activityId"]),
    name: pickString(raw, ["name"]) ?? pickString(summary, ["name"]),
    sportType,
    sportName:
      pickString(raw, ["sportName", "sport_name"]) ??
      pickString(summary, ["sportName", "sport_name", "modeName"]),
    startTime: normalizeActivityStartTimeSeconds(
      toOptionalNumber(raw.startTime) ??
        toOptionalNumber(summary.startTime) ??
        toOptionalNumber(summary.startTimestamp)
    ),
    duration,
    ...(elapsedDuration !== undefined ? { elapsedDuration } : {}),
    ...(pauses.length > 0 ? { pauses } : {}),
    distance: normalizeActivityDistanceMeters(distanceRaw),
    avgHr:
      toOptionalNumber(raw.avgHr) ??
      toOptionalNumber(summary.avgHr),
    maxHr:
      toOptionalNumber(raw.maxHr) ??
      toOptionalNumber(summary.maxHr),
    calories: pickActivityCalories(raw, summary),
    elevationGain: normalizeActivityElevationMeters(elevationRaw),
    elevationLoss: normalizeActivityElevationMeters(descentRaw),
    trainingLoad:
      toOptionalNumber(raw.trainingLoad) ??
      toOptionalNumber(summary.trainingLoad),
    adjustedPace: parseAdjustedPace(summary),
    // A pool swim's generic laps are its lengths, rests among them; open water's
    // are the watch's own distance laps, and stay as read.
    laps: swim?.poolLength !== undefined && swim.intervals.length > 0 ? swimLaps(swim) : laps,
    dynamics: parseActivityDynamics(raw, summary),
    hrZones: parseActivityHrZones(raw),
    hrZoneType: parseActivityHrZoneType(raw),
    paceZones: parseActivityPaceZones(raw),
    adjustedPaceZones: parseActivityPaceZones(raw, COROS_ADJUSTED_PACE_ZONE_TYPE),
    effect: parseActivityEffect(summary),
    weather: parseActivityWeather(raw),
    ...activityRecoveryAndGear(raw),
    track,
    series: parseActivitySeries(raw, wallClock),
    strength: parseStrengthDetail(raw),
    exerciseSets: parseSessionSets(raw),
    ...(swim ? { swim } : {}),
    ...(climb ? { climb } : {})
  };
}

function parseActivityLap(raw: unknown, index: number): TrainingHubActivityLap {
  if (!raw || typeof raw !== "object") {
    return { index: index + 1 };
  }

  const lap = raw as Record<string, unknown>;
  const distanceRaw =
    toOptionalNumber(lap.distance) ?? toOptionalNumber(lap.totalDistance);
  // `time` first: it is the lap's activity time, pauses out, and the one field
  // a real COROS lap carries (probed on cached payloads — no lap has `totalTime`).
  const durationRaw =
    toOptionalNumber(lap.time) ??
    toOptionalNumber(lap.totalTime) ??
    toOptionalNumber(lap.duration);

  let duration = normalizeCorosDetailDurationSeconds(durationRaw);

  if (!duration) {
    const startTimestamp = toOptionalNumber(lap.startTimestamp);
    const endTimestamp = toOptionalNumber(lap.endTimestamp);

    if (
      startTimestamp !== undefined &&
      endTimestamp !== undefined &&
      endTimestamp > startTimestamp
    ) {
      duration = normalizeCorosDetailDurationSeconds(
        endTimestamp - startTimestamp
      );
    }
  }

  const avgPace = toOptionalNumber(lap.avgPace);
  const mode = toOptionalNumber(lap.mode);

  return {
    index: index + 1,
    distance: normalizeActivityDistanceMeters(distanceRaw),
    duration,
    avgHr: toOptionalNumber(lap.avgHr),
    maxHr: toOptionalNumber(lap.maxHr),
    mode,
    phase: mode !== undefined ? COROS_LAP_PHASES[mode] : undefined,
    ...(toOptionalNumber(lap.programExerciseIndex) === COROS_PAST_PROGRAM_STEP ? { afterWorkout: true } : {}),
    pace:
      (avgPace !== undefined &&
      isPlausiblePaceSecondsPerKm(normalizeActivityDuration(avgPace) ?? avgPace)
        ? normalizeActivityDuration(avgPace) ?? avgPace
        : undefined) ??
      toOptionalNumber(lap.avgSpeed),
    elevationGain: normalizeActivityElevationMeters(
      toOptionalNumber(lap.ascent) ??
        toOptionalNumber(lap.elevationGain) ??
        toOptionalNumber(lap.elevGain)
    ),
    // Same 0-means-absent convention as the activity-level dynamics.
    avgCadence: positiveNumber(lap.avgCadence),
    maxCadence: positiveNumber(lap.maxCadence),
    strideLength: roundTo(
      corosCentimetersToMeters(positiveNumber(lap.avgStrideLength)),
      2
    ),
    groundTime: positiveNumber(lap.groundTime),
    // COROS names per-lap vertical oscillation `strideHeight`; the graph
    // channel calls the same quantity `verticalVibration`.
    verticalOscillation: roundTo(
      millimetresToCentimetres(positiveNumber(lap.strideHeight)),
      1
    ),
    verticalRatio: roundTo(tenthsToUnits(positiveNumber(lap.strideRatio)), 1),
    avgPower: positiveNumber(lap.avgPower)
  };
}

function extractDayList(raw: Record<string, unknown>): unknown[] {
  return extractArray(raw, [
    "dayList",
    "dayDetailList",
    "dataList",
    "evoLab.dayList",
    "evoLab.dayDetailList"
  ]);
}

function extractSportStatistics(
  raw: Record<string, unknown>
): TrainingHubSportStatistic[] {
  const list = extractArray(raw, [
    "sportStatistic",
    "sportStatistics",
    "evoLab.sportStatistic",
    "evoLab.sportStatistics"
  ]);

  return list
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      sportType: toOptionalNumber(item.sportType),
      sportName: pickString(item, ["sportName", "name"]),
      distance: toOptionalNumber(item.distance),
      duration: toOptionalNumber(item.duration),
      count: toOptionalNumber(item.count),
      trainingLoad: toOptionalNumber(item.trainingLoad)
    }));
}

function extractArray(raw: Record<string, unknown>, paths: string[]): Record<string, unknown>[] {
  for (const path of paths) {
    const value = pickPath(raw, path);
    if (Array.isArray(value)) {
      return value.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === "object"
      );
    }
  }

  return [];
}

function pickPath(raw: Record<string, unknown>, path: string): unknown {
  const segments = path.split(".");
  let current: unknown = raw;

  for (const segment of segments) {
    if (!current || typeof current !== "object") {
      return undefined;
    }

    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

function pickObject(
  raw: Record<string, unknown>,
  keys: string[]
): Record<string, unknown> | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  }

  return undefined;
}

function pickArray(raw: Record<string, unknown>, keys: string[]): unknown[] | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (Array.isArray(value)) {
      return value;
    }
  }

  return undefined;
}

function pickString(raw: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function toOptionalNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return undefined;
}

function formatRaceDistanceLabel(
  distance?: number,
  raceName?: string,
  raceType?: number | string
): string | undefined {
  if (raceName?.trim()) {
    return raceName.trim();
  }

  if (distance) {
    if (distance >= 40_000) {
      return "Marathon";
    }
    if (distance >= 20_000) {
      return "Half Marathon";
    }
    if (distance >= 9_000) {
      return "10K";
    }
    if (distance >= 4_000) {
      return "5K";
    }

    return `${(distance / 1000).toFixed(1)} km`;
  }

  if (raceType !== undefined) {
    return String(raceType);
  }

  return undefined;
}

async function trainingHubGet<T>(
  path: string,
  params?: Record<string, string | number>
): Promise<T> {
  return trainingHubRequest<T>(path, { method: "GET", params });
}

/**
 * Narrow read-only bridge for the native training-plan adapter. Keeping the
 * allowlist here prevents plan discovery from becoming a generic raw API
 * escape hatch or accidentally issuing an unverified write.
 */
export async function readNativeTrainingPlanEndpoint<T>(
  path: "/training/plan/query" | "/training/plan/detail",
  options:
    | { method: "POST"; body: Record<string, unknown> }
    | { method: "GET"; params: Record<string, string | number> }
): Promise<T> {
  if (path === "/training/plan/query" && options.method === "POST") {
    // COROS answers an empty plan list with a successful `data: null` rather
    // than `[]`, so an account with no plans must not read as a refresh
    // failure. Callers funnel the result through `objectArray`, which turns
    // the undefined back into an empty list.
    const result = await trainingHubPost<T>(path, options.body, {
      allowEmptyData: true
    });
    return result as T;
  }
  if (path === "/training/plan/detail" && options.method === "GET") {
    return trainingHubGet<T>(path, options.params);
  }
  throw new Error("Unsupported native training-plan read operation.");
}

/**
 * The native training-plan writes, and nothing else — the read bridge's
 * allowlist carried over to the write side, for the same reason.
 *
 * Every path here was probed live on 2026-09-24 through its whole lifecycle,
 * with payloads taken from the Training Hub web app's own bundle
 * (`docs/coros-plan-write-api.md`). The ones that are a status and nothing
 * else — `update`, `delete`, `executeSubPlan`, `quitSubPlan` — answer
 * `0000` with no `data` at all, so an absent body is success here.
 */
export type NativeTrainingPlanWritePath =
  | "/training/plan/add"
  | "/training/plan/update"
  | "/training/plan/copy"
  | "/training/plan/delete"
  | "/training/schedule/executeSubPlan"
  | "/training/schedule/quitSubPlan";

const NATIVE_TRAINING_PLAN_WRITE_PATHS: ReadonlySet<string> = new Set<NativeTrainingPlanWritePath>([
  "/training/plan/add",
  "/training/plan/update",
  "/training/plan/copy",
  "/training/plan/delete",
  "/training/schedule/executeSubPlan",
  "/training/schedule/quitSubPlan"
]);

export async function writeNativeTrainingPlanEndpoint<T>(
  path: NativeTrainingPlanWritePath,
  options: { params?: Record<string, string | number>; body?: unknown } = {}
): Promise<T | undefined> {
  if (!NATIVE_TRAINING_PLAN_WRITE_PATHS.has(path)) {
    throw new Error("Unsupported native training-plan write operation.");
  }
  return trainingHubRequest<T>(path, {
    method: "POST",
    params: options.params,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    allowEmptyData: true
  });
}

/** The region the session is on — `plan/add` carries it and `plan/copy` asks for it. */
export function currentTrainingHubRegionId(): string | undefined {
  return getStoredAuth()?.regionId;
}

interface TrainingHubRequestOptions extends RequestInit {
  params?: Record<string, string | number>;
  allowEmptyData?: boolean;
}

async function trainingHubFetch<T>(
  path: string,
  options: TrainingHubRequestOptions = {}
): Promise<T> {
  return trainingHubRequest<T>(path, options);
}

async function trainingHubRequest<T>(
  path: string,
  options: TrainingHubRequestOptions = {}
): Promise<T> {
  const auth = getStoredAuth();
  if (!auth) {
    throw new ScreenError("main.coros.signInFirst");
  }

  try {
    return await executeTrainingHubRequest<T>(auth, path, options);
  } catch (error) {
    const retryReason = getTrainingHubRetryReason(error);
    if (!retryReason) {
      throw error;
    }

    const resolvedBaseUrl = await resolveTrainingHubBaseUrl(
      auth.accessToken,
      auth.baseUrl,
      auth.userId
    );
    if (resolvedBaseUrl === auth.baseUrl) {
      if (retryReason === "token") {
        endExpiredTrainingHubSession(auth.accessToken);
      }

      throw error;
    }

    setSetting(SETTINGS.baseUrl, resolvedBaseUrl);

    try {
      return await executeTrainingHubRequest<T>(
        { ...auth, baseUrl: resolvedBaseUrl },
        path,
        options
      );
    } catch (retryError) {
      if (retryReason === "token") {
        endExpiredTrainingHubSession(auth.accessToken);
      }

      throw retryError;
    }
  }
}

/**
 * Drop the session a dead token belongs to, and say so.
 *
 * Deliberately no re-login here. COROS mints one live token per account, so a
 * silent login mid-session takes the session off whichever of the athlete's
 * machines is holding it — and that machine's next request would find its own
 * token dead and log back in, taking it straight back. Two computers left open
 * traded the session between them for as long as both ran.
 *
 * So a dead token ends the session and nothing else. The saved credentials stay
 * where they are, which leaves two ways back: the Reconnect button on Overview,
 * right now and on purpose, or `restoreTrainingHubSessionAtStartup` at the next
 * launch — credentials present, session gone, exactly what it looks for.
 *
 * **Which session, though.** `deadToken` is the token the failed request went
 * out with, and only a session still holding it may be dropped. Requests are
 * in flight across the whole launch and the token underneath them can be
 * replaced while they fly: the renderer starts loading the moment it mounts,
 * with whatever token is on disk, while start-up is discovering that same
 * token is dead and minting a replacement. Those loads then fail — they were
 * always going to — and a version of this that cleared unconditionally wiped
 * the *new* session on the way past, so a launch that had just signed itself
 * back in landed on the sign-in screen anyway. It came down to whether the
 * stale replies beat the login home, which is why closing and reopening two
 * or three times eventually "worked".
 */
function endExpiredTrainingHubSession(deadToken: string): never {
  const expired = new ScreenError("main.coros.sessionExpired");
  const current = getStoredAuth();

  if (!current) {
    // Already gone — start-up cleared it, or an earlier reply from this same
    // batch did. Announcing it a second time would tell the renderer nothing.
    throw expired;
  }

  if (current.accessToken !== deadToken) {
    // A newer session arrived while this request was in the air. The request
    // still failed, and the caller still needs to hear so, but the session it
    // failed against is not the one on disk any more.
    throw new Error(
      "That COROS request was made with a session that has since been " +
        "replaced. Try again."
    );
  }

  clearTrainingHubAuth();
  announceTrainingHubSession();
  throw expired;
}

async function executeTrainingHubRequest<T>(
  auth: TrainingHubAuthState,
  path: string,
  options: TrainingHubRequestOptions = {}
): Promise<T> {
  const { params, allowEmptyData, ...requestOptions } = options;
  const url = new URL(`${auth.baseUrl}${path}`);

  if (params) {
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = {
    ...buildTrainingHubHeaders(auth.accessToken, auth.userId),
    ...(requestOptions.headers as Record<string, string> | undefined)
  };

  // Only JSON callers get the JSON content type. `/account/update` sends a
  // FormData body, and setting the header by hand would clobber the multipart
  // boundary fetch generates for it.
  if (typeof requestOptions.body === "string" && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  return fetchJson<T>(url.toString(), {
    ...requestOptions,
    headers
  }, { allowEmptyData, contextPath: path });
}

async function resolveTrainingHubBaseUrl(
  accessToken: string,
  loginBaseUrl: string,
  userId?: string
): Promise<string> {
  if (await probeTrainingHubBaseUrl(accessToken, loginBaseUrl, userId)) {
    return loginBaseUrl;
  }

  for (const baseUrl of REGION_PROBE_URLS) {
    if (baseUrl === loginBaseUrl) {
      continue;
    }

    if (await probeTrainingHubBaseUrl(accessToken, baseUrl, userId)) {
      return baseUrl;
    }
  }

  // No region answered — COROS or the network being unwell for a moment. The
  // account's own region is still the best answer; falling back to the US one
  // moved an EU or Singapore session to a host that holds none of its data.
  return loginBaseUrl;
}

/**
 * Whether this token can read the athlete's data at this region's base URL.
 *
 * The second candidate exists so one endpoint being unhappy for a reason of
 * its own does not get a perfectly good region ruled out. It needs the
 * account's id to ask anything at all (`corosAccountQueryUrl`), so a caller
 * that has not resolved a `userId` yet gets the activity read alone rather
 * than a request that is certain to come back a failure.
 */
async function probeTrainingHubBaseUrl(
  accessToken: string,
  baseUrl: string,
  userId?: string
): Promise<boolean> {
  const candidates = [`${baseUrl}/activity/query?size=1&pageNumber=1`];
  if (userId) {
    candidates.push(corosAccountQueryUrl(baseUrl, userId));
  }

  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        headers: buildTrainingHubHeaders(accessToken, userId)
      });

      if (!response.ok) {
        continue;
      }

      const payload = (await response.json()) as TrainingHubApiResponse<unknown>;

      if (isTrainingHubSuccess(payload)) {
        return true;
      }
    } catch {
      continue;
    }
  }

  return false;
}

/**
 * A success as COROS reports it, for the probes that must not throw.
 *
 * Same rule as `parseTrainingHubApiResponse`: a stated `0000`, or a status
 * COROS never stated arriving alongside data.
 */
function isTrainingHubSuccess(
  payload: TrainingHubApiResponse<unknown>
): boolean {
  const result = getTrainingHubResultCode(payload);
  if (result === RESULT_SUCCESS) {
    return true;
  }
  return (
    result === "" && payload.data !== undefined && payload.data !== null
  );
}

function getTrainingHubRetryReason(
  error: unknown
): "token" | "not-found" | null {
  if (error instanceof InvalidTrainingHubTokenError) {
    return "token";
  }

  if (
    error instanceof Error &&
    error.message.includes("COROS API request failed: 404")
  ) {
    return "not-found";
  }

  return null;
}

class InvalidTrainingHubTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidTrainingHubTokenError";
  }
}

/** A failure COROS stated, with the code it stated ("" when it stated none). */
class TrainingHubResultError extends Error {
  constructor(message: string, readonly result: string) {
    super(message);
  }
}

function isInvalidTokenMessage(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes("access token is invalid") ||
    normalized.includes("token is invalid")
  );
}

/**
 * The account read, which is only usable with the account's own id.
 *
 * `/account/query` with no `accountid` is not a "current account" endpoint: it
 * answers `1019 "Access token is invalid"` for *every* caller, a live token
 * included, so code that used the bare form could only ever read a failure.
 * Two places did, and both were silently dead — a region probe candidate that
 * never matched, and a `userId` fallback that always returned null.
 */
function corosAccountQueryUrl(baseUrl: string, userId: string): string {
  return `${baseUrl}/account/query?accountid=${encodeURIComponent(userId)}`;
}

/**
 * The status code COROS stated for a response, or `""` when it stated none.
 *
 * `result` is the status field. `apiCode` is not: on some endpoints it carries
 * a status, but on others it is a request trace id — `/account/query` answers a
 * *successful* read with `{apiCode: "420BE2BB", data: {…}}` and no `result` at
 * all. Reading that hex as a status made every success look like an unknown
 * failure, so only a four-digit `apiCode` is taken for one.
 *
 * `""` therefore means "COROS did not say", which is not the same as failure —
 * see `parseTrainingHubApiResponse` for what stands in for it.
 */
function getTrainingHubResultCode(
  payload: TrainingHubApiResponse<unknown>
): string {
  if (payload.result !== undefined && payload.result !== null) {
    return String(payload.result);
  }
  const apiCode = payload.apiCode;
  if (apiCode !== undefined && apiCode !== null) {
    const code = String(apiCode);
    if (/^\d{4}$/.test(code)) {
      return code;
    }
  }
  return "";
}

export function parseTrainingHubApiResponse<T>(
  payload: TrainingHubApiResponse<T>,
  options?: { allowEmptyData?: boolean; contextPath?: string }
): T | undefined {
  const result = getTrainingHubResultCode(payload);
  const hasData = payload.data !== undefined && payload.data !== null;

  if (AUTH_ERROR_CODES.has(result)) {
    throw new InvalidTrainingHubTokenError(
      payload.message || "COROS session expired."
    );
  }

  // Only a stated status can fail. When COROS states none, the payload having
  // data is what stands in for it: a failure always names itself
  // (`{result, tlogId, message}`), so an unstated status arriving with data is
  // a success — and one arriving with nothing is still a failure, exactly as
  // before, which is what keeps `allowEmptyData` from waving through a `{}`.
  const failed = result === "" ? !hasData : result !== RESULT_SUCCESS;
  if (failed) {
    const message = payload.message || "COROS API request failed.";
    if (isInvalidTokenMessage(message)) {
      throw new InvalidTrainingHubTokenError(message);
    }
    throw new TrainingHubResultError(message, result);
  }

  if (!hasData) {
    if (options?.allowEmptyData) {
      return undefined;
    }
    const context = options?.contextPath ?? "API request";
    throw new Error(`COROS ${context} succeeded but returned no data.`);
  }

  return payload.data;
}

async function fetchJson<T>(
  url: string,
  options: RequestInit,
  fetchOptions?: { allowEmptyData?: boolean; contextPath?: string }
): Promise<T> {
  try {
    const response = await fetch(url, options);
    if (!response.ok) {
      throw new Error(
        `COROS API request failed: ${response.status} ${response.statusText}`
      );
    }

    const payload = (await response.json()) as TrainingHubApiResponse<T>;
    const data = parseTrainingHubApiResponse<T>(payload, fetchOptions);
    return data as T;
  } catch (error) {
    // Which endpoint failed, for the error log; its query is cut when written.
    throw annotateDiagnosticRequest(error, options.method ?? "GET", url);
  }
}

/**
 * Which COROS session this machine holds, as a digest of its token, or null
 * when it holds none. COROS keeps one live token per account, so the digest
 * changes exactly when a login here (or a sign-out) changes who may be running
 * — which is what the analyses' sync catch-up keys on.
 */
export function currentTrainingHubSessionId(): string | null {
  const auth = getStoredAuth();
  if (!auth) return null;
  return crypto.createHash("sha256").update(auth.accessToken).digest("hex").slice(0, 16);
}

function getStoredAuth(): TrainingHubAuthState | null {
  const accessToken = getSecretSetting(SETTINGS.accessToken);
  const userId = getSetting(SETTINGS.userId);
  const regionId = getSetting(SETTINGS.regionId);
  const baseUrl = getSetting(SETTINGS.baseUrl);

  if (!accessToken || !userId || !regionId || !baseUrl) {
    return null;
  }

  return {
    accessToken,
    userId,
    regionId,
    baseUrl
  };
}

function buildTrainingHubHeaders(
  accessToken: string,
  userId?: string
): Record<string, string> {
  const headers: Record<string, string> = {
    accesstoken: accessToken,
    Accept: "application/json, text/plain, */*"
  };
  if (userId) {
    headers.yfheader = JSON.stringify({ userId });
  }
  return headers;
}

function clearTrainingHubAuth(): void {
  refreshWorkoutCaches();
  invalidateCorosProfileCache();
  lastReadEditorContext = undefined;
  deleteSettings([
    SETTINGS.accessToken,
    SETTINGS.userId,
    SETTINGS.regionId,
    SETTINGS.baseUrl
  ]);
}

/**
 * Re-establish the COROS session once, at app start, from saved credentials.
 *
 * This is the only automatic login the app performs. COROS invalidates the
 * previous access token whenever a new one is minted, so every re-login takes
 * the session away from the athlete's other computers; doing it on each expired
 * request had two machines pulling the session back and forth for as long as
 * both were open. Once per launch cannot loop — the other machine loses its
 * token while this one is starting, and it has no way to answer until it is
 * itself restarted.
 *
 * Only a session that is *gone* is restored, and "gone" is asked of COROS, not
 * of the settings table: a force-logout happens on their side and leaves this
 * machine's token sitting on disk, so start-up probes it before deciding. A
 * token COROS names invalid is dropped here and re-minted; one it serves, or
 * one it cannot be reached to judge, is left exactly alone.
 *
 * Nothing here can prompt. An account with two-factor enabled needs an emailed
 * code, so it reports `two-factor-required` and leaves the athlete the
 * Reconnect button that already exists on Overview.
 */
export async function restoreTrainingHubSessionAtStartup(): Promise<TrainingHubSessionRestore> {
  // A token on disk is not a session. A sign-in elsewhere kills this one's
  // token on COROS's side and never touches this machine, so the four settings
  // keys survive a force-logout intact — and a start-up that only looked at
  // them would skip the one login it is here to perform, leave the athlete
  // looking at a signed-in screen, and hand the discovery to whichever request
  // failed first. That request is required not to log back in, so the session
  // stayed gone for the whole run and only the *next* launch recovered it.
  //
  // So ask, once, before deciding. The probe is a read: it mints nothing and
  // cannot take the session off the athlete's other machines, which is what
  // makes it safe here where a login would not be.
  // Whether the renderer is owed a status it did not ask for by the time this
  // returns. Two things put us in its debt: dropping a session it may already
  // have read as live, and announcing a restore it now has to see the end of.
  let owesRendererAnUpdate = false;
  const existing = getStoredAuth();
  const credentials = getStoredCorosCredentials();

  if (!existing && !credentials) {
    // Either "remember me" was off or the OS keychain is unavailable. Both are
    // the athlete's own configuration, not a fault worth a log line.
    return { restored: false, reason: "no-credentials" };
  }

  // There is work: a token to check, or a login to make, or both. Raise the
  // flag now rather than once the probe has answered — the probe is a network
  // round trip and the renderer mounts inside it, so waiting would have it read
  // a plain "signed in" and start loading against a token this function is
  // about to find dead. Those loads fail, and their failures are noise the
  // athlete should not be shown.
  //
  // Note it does *not* say "signed out": `authenticated` stays whatever the
  // disk says, so a launch whose token turns out to be fine loads immediately
  // and pays nothing for the check. Only once the token is known dead do the
  // two together mean "signing back in, sit tight".
  restoringSessionAtStartup = true;

  try {
    if (existing) {
      const state = await checkStoredTrainingHubToken(existing);
      if (state !== "dead") {
        // Live, or COROS could not be reached to say otherwise. An unreachable
        // COROS reads as `unknown` on purpose: a launch with no network must
        // leave a working session alone rather than sign the athlete out of it.
        //
        // Nothing to announce: `authenticated` never changed, and the flag
        // coming down changes no screen — the restore panel only ever shows
        // alongside a session that is gone. Announcing here would cost every
        // ordinary launch a second full reload for no visible difference.
        return finishStartupRestore(
          { restored: false, reason: "already-signed-in" },
          false
        );
      }

      // Now it is the state the rest of this function was written for. Drop it
      // before minting, so a login that fails leaves nothing half-valid behind,
      // and say so: this is the moment the sign-in surface has to stop showing
      // a connection and start showing the restore.
      clearTrainingHubAuth();
      announceTrainingHubSession();
      owesRendererAnUpdate = true;
    }

    if (!credentials) {
      return finishStartupRestore(
        { restored: false, reason: "no-credentials" },
        owesRendererAnUpdate
      );
    }

    const session = await establishTrainingHubSession(
      credentials.account,
      credentials.pwdHash
    );
    persistTrainingHubSession(session);
    restoringSessionAtStartup = false;
    announceTrainingHubSession();
    return { restored: true, status: getTrainingHubStatus() };
  } catch (error) {
    if (error instanceof Error && error.message === TWO_FACTOR_REQUIRED_CODE) {
      console.info(
        "[trainingHub] saved COROS credentials cannot sign in on their own: " +
          "the account asks for a two-factor code."
      );
      return finishStartupRestore(
        { restored: false, reason: "two-factor-required" },
        owesRendererAnUpdate
      );
    }
    console.warn(
      "[trainingHub] automatic COROS re-login at startup failed; the athlete " +
        "has to sign in again.",
      error
    );
    return finishStartupRestore(
      { restored: false, reason: "failed" },
      owesRendererAnUpdate
    );
  } finally {
    // Every path above lowers the flag before it announces, so this catches
    // only an escape none of them foresaw. It has to be caught: a flag left
    // standing leaves the sign-in surface waiting on a login that already
    // gave up, and nothing else in the launch will ever lower it.
    if (restoringSessionAtStartup) {
      restoringSessionAtStartup = false;
      announceTrainingHubSession();
    }
  }
}

/**
 * Tell the renderer when start-up ended somewhere it cannot have guessed.
 *
 * Two things earn an announcement: a session dropped that the renderer may
 * already have read as live, and a restore announced that it now has to see
 * the end of — a `restoring` flag left standing would have the sign-in surface
 * waiting on a login that is no longer coming. Everywhere else the session was
 * already missing before start-up ran, so there is nothing to report and this
 * would only push the status the renderer is about to read for itself.
 */
function finishStartupRestore(
  outcome: TrainingHubSessionRestore,
  owesRendererAnUpdate: boolean
): TrainingHubSessionRestore {
  // Before the announcement, never after: the status this pushes has to be the
  // one that is true from here on, and a `restoring` still set in it would tell
  // the renderer to keep waiting on the attempt that just ended.
  restoringSessionAtStartup = false;
  if (owesRendererAnUpdate) {
    announceTrainingHubSession();
  }
  return outcome;
}

/**
 * Ask COROS whether the token on disk is still the account's live one.
 *
 * `/activity/query` is a read — it mints no token, so unlike a login it cannot
 * take the session off another of the athlete's machines. That is the whole
 * reason this can run on every launch.
 *
 * Three answers, and the third carries as much weight as the other two:
 *
 *   * `live`    — COROS served the request.
 *   * `dead`    — COROS named the token invalid. Someone signed in elsewhere.
 *   * `unknown` — no network, an HTTP error, a stale `baseUrl`, any other
 *                 result code. Deliberately not `dead`: reading an unreachable
 *                 COROS as a killed token would sign the athlete out of a
 *                 perfectly good session every time they opened the app
 *                 offline, and would spend the launch's one login doing it.
 */
async function checkStoredTrainingHubToken(
  auth: TrainingHubAuthState
): Promise<"live" | "dead" | "unknown"> {
  let payload: TrainingHubApiResponse<unknown>;
  try {
    const response = await fetch(
      `${auth.baseUrl}/activity/query?size=1&pageNumber=1`,
      { headers: buildTrainingHubHeaders(auth.accessToken, auth.userId) }
    );
    if (!response.ok) {
      return "unknown";
    }
    payload = (await response.json()) as TrainingHubApiResponse<unknown>;
  } catch {
    return "unknown";
  }

  if (isTrainingHubSuccess(payload)) {
    return "live";
  }
  const result = getTrainingHubResultCode(payload);
  if (AUTH_ERROR_CODES.has(result) || isInvalidTokenMessage(payload.message ?? "")) {
    console.info(
      "[trainingHub] the saved COROS token is no longer live — the account " +
        "signed in somewhere else. Restoring the session for this launch."
    );
    return "dead";
  }
  return "unknown";
}
