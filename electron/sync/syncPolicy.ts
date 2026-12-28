// Which data may leave this machine, and which must never.
//
// Every SQLite table and every `app_settings` key is declared here. The
// companion suite (`scripts/test-sync-policy.mjs`) scrapes the schema and the
// key declarations out of the source and fails when anything is missing from
// this file, so a new table or setting cannot reach the cloud unclassified.
//
// The classification is deliberately conservative. Sync is opt-in for the whole
// app, but a misfiled key ships another person's credentials to their Drive, so
// anything ambiguous is filed as `device` (never leaves) rather than guessed
// into `personal`.
//
// **Sync carries user data and nothing else.** No credential, token or sign-in
// leaves this machine down any path — not in a snapshot, not in the oplog.
// Every one of them is filed `device`, which is the tier that never travels.
// There is no opt-in that changes this and no code that unwraps a credential
// for transport; carrying a session between machines is a separate problem, to
// be designed on its own rather than smuggled in behind a checkbox.

/** Parts of a composite primary key are joined with the ASCII unit separator,
 *  which cannot appear in any identifier this schema uses, so a record id
 *  round-trips unambiguously. Declared here because this module imports
 *  nothing: database.ts needs it too, and importing sqliteSyncTarget from
 *  there would close a cycle. */
export const RECORD_ID_SEPARATOR = "\u001f";

/** How a piece of data is treated by the sync engine. */
export type SyncTier =
  /** User-authored, not reproducible from any other source. Synced. */
  | "personal"
  /** Small user choices that should follow the person between machines. */
  | "preference"
  /** Cache that can be rebuilt from COROS, Hevy or the filesystem.
   *  Never synced — it would cost bandwidth and go stale. */
  | "derived"
  /**
   * Never synced. Two kinds of thing land here, and both stay put:
   *
   *   * **Credentials** — tokens, API keys, account sign-ins. See the file
   *     header: sync carries user data only.
   *   * **Machine-bound state** — absolute paths, UI chrome, per-install
   *     identifiers, this device's own sync bookkeeping.
   */
  | "device";

/** `app_settings` is a key/value store; its rows are governed one at a time by
 *  `SETTING_POLICY`, never copied wholesale. Kept distinct from the tiers so
 *  nobody can bulk-sync the table and take every credential with it. */
export type TablePolicy = SyncTier | "perKey";

export const TABLE_POLICY: Readonly<Record<string, TablePolicy>> = {
  // The key/value store itself — see TablePolicy above.
  app_settings: "perKey",

  // --- Coach: the reason this feature exists -------------------------------
  chat_sessions: "personal",
  chat_plan_drafts: "personal",
  // Digests of coach answers for the condensed layer: made again from the
  // transcript by whichever machine needs one.
  chat_answer_digests: "derived",
  // What one conversation reads and which AI answers it (P2.0): the
  // athlete's choice about that conversation, so it follows it.
  chat_conversation_settings: "personal",
  // A Coach creation's brief and outline (P2): what the athlete asked for,
  // which has no version of its own until the sessions are written.
  chat_plan_artifacts: "personal",
  // Coach's proposals to the calendar (P3.2): personal, so one can be applied
  // from the other machine; each line reads COROS again before it writes.
  chat_schedule_changes: "personal",
  // Turns the athlete hid from Coach (by question mid): their choice about a
  // conversation, so it follows it, as its settings do.
  chat_hidden_turns: "personal",
  // One analysis, in one conversation, carrying its own trigger. Its
  // predecessors (coach_automations, coach_automation_bindings,
  // coach_automation_local_triggers, coach_automation_runs) are dropped by
  // `dropLegacyAutomationTables` and deliberately absent here: a row for one
  // of them arriving from a machine still on the old build has no policy, and
  // an unclassified table syncs nowhere, so the merge skips it.
  coach_analyses: "personal",
  // The trigger of an analysis marked "this device only". `device` is the
  // whole point of the table: the athlete asked for a schedule that belongs to
  // this desk, so it must not reach the vault or a backup file. The analysis
  // still travels and reads as manual on the other machine.
  //
  // It is a table rather than a column because the tier is per table, the
  // oplog carries whole rows (SELECT *) and a merge is an INSERT OR REPLACE —
  // a column held back from a payload arrives as NULL over there, not as
  // "unchanged". There is no honest way to withhold half a row.
  coach_analysis_local_triggers: "device",

  // Which write this machine's copy of each synced record came from, as an HLC.
  // `device` for the same reason the sync clock and device id are: it describes
  // this copy of the data, not the data. Carrying it would be actively wrong —
  // the receiving machine would then believe it already holds writes it has
  // never applied, and skip them for good. See `recordVersions.ts`.
  sync_record_versions: "device",

  // This machine's unconfirmed outbound queue. `device` for the same reason:
  // it describes what this copy still owes the vault. Carrying it would have
  // another machine re-publishing entries it never made.
  sync_outbox: "device",

  // Which files of the vault's log this machine has read. `device` for the
  // same reason again: carried to another machine it would claim reads that
  // machine never made, and it would skip them. See `readIndex.ts`.
  sync_read_files: "device",

  // localStorage writes merged here that the renderer has not applied yet.
  // `device`: it is this machine's delivery queue, and carried elsewhere it
  // would be applied on a machine that already has the value. See
  // `sqliteSyncTarget.ts`.
  sync_local_storage_inbox: "device",

  // Vault format 2: which elements of an itemised list this machine has sent or
  // taken, and how far it has read each device's log. `device`: both describe
  // this copy, and carried elsewhere would make another machine skip what it
  // never had. See `transcriptItems.ts` and `vectorStore.ts`.
  sync_published_items: "device",
  sync_vector: "device",

  // Execution records of analysis runs. Not synced: a run belongs to whichever
  // machine held the lease, and syncing them would fight that lease.
  // What a run *produces* lands in chat_sessions, which is synced.
  coach_analysis_runs: "derived",
  // Metric snapshots sampled from COROS on a schedule.
  coach_daily_samples: "derived",
  // The Sleep screen's night cache. Every row can be fetched again from COROS,
  // and syncing it would carry a large, self-rebuilding blob between machines.
  sleep_nights: "derived",
  // Per-night HRV and stress samples. Rebuildable while COROS still holds them,
  // and far too bulky to carry between machines.
  sleep_night_series: "derived",
  // Each night's stages, interval by interval: COROS's, fetched again.
  sleep_night_stages: "derived",
  // Stress level and Heart rate's days, five-minute stress readings and
  // one-minute heart rate. All are COROS's own figures, fetched again on
  // another machine.
  stress_heart_days: "derived",
  stress_day_series: "derived",
  heart_day_series: "derived",

  // --- Training library: user intent, worth carrying between machines ------
  // A plan is a COROS plan (docs/training-plan-coros-first.md), so what the
  // app keeps is what COROS has no field for: favourite, tags, archived and
  // where the plan came from — and the drafts being edited, which a second
  // machine can pick up. `training_plans` and `training_plan_workout_links`
  // held local plans and are dropped by `dropLocalTrainingPlans`; left
  // unclassified, a row from a machine still on the old build syncs nowhere.
  training_plan_metadata: "personal",
  training_plan_drafts: "personal",
  // `favorite` and `tags_json` are pure user intent and cannot be rebuilt; the
  // `cached_*` columns ride along as dead weight. `training_collections` used
  // to sit here — COROS has no collection endpoint, it was an upstream
  // invention, and `dropRetiredCollectionTable` removes it. Leaving the name
  // classified would let a row from a machine still on the old build recreate
  // the table on the merge path.
  training_workout_metadata: "personal",
  // The Exercises Library's hearts, one row per movement kept: pure user
  // intent, keyed by COROS's own catalog id, which every machine shares.
  exercise_library_favorites: "personal",
  // The Hall of Records' memory: a milestone whose source forgets it — a
  // VO2max reading past COROS's year, a night past what this machine kept, a
  // plan run gone from COROS's list. Not rebuildable once forgotten, which is
  // the whole reason it exists, and it is what lets the other machine show the
  // same labours.
  athlete_milestones: "personal",
  // The body weight on each day COROS's profile stated a new one. COROS keeps
  // only the current weight, so a past one is not rebuildable once read over,
  // and both machines score a past strength session at the same weight.
  body_weight_history: "personal",
  // Server config only. The bearer tokens and OAuth client info live in
  // app_settings under `mcp.<id>.*`, and stay on the machine that authorised
  // them — so a restored machine lists its servers and signs in to them again.
  mcp_servers: "personal",

  // --- Reproducible from an upstream API -----------------------------------
  training_activities: "derived",
  // ~130 bytes an activity, computed from a detail payload COROS still holds,
  // so the other machine recomputes rather than receives — same reading as the
  // activity rows it is computed beside. Nothing about the cached *file* is in
  // this row and nothing may be added: a column saying "cached, 131 KB" would
  // reach another machine as a promise it cannot keep, were this ever
  // reclassified — the trap `coach_analysis_local_triggers` exists to avoid.
  training_activity_summaries: "derived",
  strength_sessions: "derived",
  hevy_workouts: "derived",
  hevy_exercise_templates: "derived",
  // Mostly computed plan/activity matching. The `manual` column marks rows a
  // person confirmed by hand, which *is* user intent and is lost on a new
  // machine — a row-level rule for those belongs in the sync engine, not in a
  // table-level registry. Filed conservatively until then.
  training_activity_matches: "derived",

  // The last COROS answer for each plan, for drawing the library offline.
  // COROS is the source; another machine asks it rather than receiving this.
  coros_plan_cache: "device"
};

export const SETTING_POLICY: Readonly<Record<string, SyncTier>> = {
  // --- Credentials: every one of these stays on this machine ---------------
  //
  // `device`, not a tier of its own with an opt-in. Signing in again on the
  // second machine is a minute's work; a sign-in that travels is a design
  // problem of its own — see the file header.

  // The COROS session. All four travel together or not at all:
  // getTrainingHubAuth() reads a session as absent unless every one is present,
  // so they share a tier even though userId/regionId/baseUrl are not
  // themselves confidential.
  "trainingHub.accessToken": "device",
  "trainingHub.userId": "device",
  "trainingHub.regionId": "device",
  "trainingHub.baseUrl": "device",
  "coros.credentials": "device",
  "trainingHub.credentials": "device", // legacy key, still migrated from

  // Chat / Coach providers.
  "chat.oauthToken": "device",
  "chat.anthropic.apiKey": "device",
  "chat.openRouter.apiKey": "device",
  "chat.local.apiKey": "device",

  // Third-party accounts.
  "hevy.apiKey": "device",
  "hevy.identity": "device",
  "corosMcp.tokens": "device",
  "corosMcp.clientInfo": "device",
  // Whose authorization this machine holds, and who declined one here.
  "corosMcp.account": "device",
  "corosMcp.signInSkipped": "device",
  // Just the server address, and it mirrors mcp_servers.url.
  "corosMcp.resourceUrl": "personal",

  // --- The one piece of writing the user does in Settings ------------------
  "chat.customInstructions": "personal",

  // --- Preferences ---------------------------------------------------------
  "chat.provider": "preference",
  // Whether strength sessions read in COROS's load or Heracles Training Load.
  "strength.loadSource": "preference",
  "chat.model": "preference",
  "chat.chatgpt.model": "preference",
  "chat.chatgpt.effort": "preference",
  "chat.conversation.lastUsed.chatgpt": "preference",
  "chat.conversation.lastUsed.claude-code": "preference",
  "chat.conversation.lastUsed.claude-api": "preference",
  "chat.conversation.lastUsed.openrouter": "preference",
  "chat.conversation.lastUsed.local": "preference",
  "chat.openRouter.model": "preference",
  "chat.anthropic.model": "preference",
  "chat.anthropic.effort": "preference",
  "chat.claudeCode.model": "preference",
  "chat.claudeCode.effort": "preference",
  "chat.local.model": "preference",
  "chat.local.toolsEnabled": "preference",
  "chat.visualizations.enabled": "preference",
  "chat.coach.inlineSuggestions": "preference",
  "chat.coach.style": "preference",
  "chat.compactContext.enabled": "preference",
  "chat.compactContext.limit": "preference",
  "chat.compactContext.keep": "preference",
  "chat.compactContext.detail": "preference",
  "chat.compactContext.model": "preference",
  "updater.autoCheck": "preference",
  "updater.autoDownload": "preference",
  "hevy.includeWarmups": "preference",
  // Pausing analyses is a decision about the account, not about one laptop.
  "coachAutomation.pause": "preference",
  "coachAutomation.monthlyTokenBudget": "preference",

  // --- Machine-specific ----------------------------------------------------
  // An absolute path to a binary that lives at a different place on each OS.
  "chat.claudeCode.executablePath": "device",
  // Probed from the local Claude Code install; means nothing on another machine.
  "chat.claudeCode.availableModels": "device",
  "chat.claudeCode.availableModelsAt": "device",
  "chat.claudeCode.availableModelsFrom": "device",
  // Each provider's model list, as read with the key or account signed in on
  // this machine (modelCatalog.ts). Another machine reads its own.
  "chat.modelCatalog.claudeApi": "device",
  "chat.modelCatalog.openRouter": "device",
  "chat.modelCatalog.chatgpt": "device",
  "chat.claudeCode.defaultModel": "device",
  "chat.claudeCode.lastConnectionStatus": "device",
  "chat.claudeCode.lastCheckedAt": "device",
  // Usually a localhost URL pointing at a server running on this machine.
  "chat.local.baseUrl": "device",
  // Pure UI state.
  "chat.sidebar.open": "device",
  // Timestamps recording when *this* machine last authenticated or synced.
  "chat.authUpdatedAt": "device",
  "hevy.eventCursor": "device",
  "hevy.coverageSince": "device",
  "hevy.lastSyncedAt": "device",
  "coachAutomation.activityWatcherInitializedAt": "device",
  "coachAutomation.dailySamplesCapturedAt": "device",
  // Names this machine's own oplog directory. Two installs sharing one id would
  // put two writers in the same directory — the one thing the log's
  // conflict-free design depends on never happening.
  "sync.deviceId": "device",
  // Which vault this machine has already published its pre-existing data into.
  // Per-machine by definition: it records what *this* computer has done, and a
  // second machine that adopted the flag would skip the one publish that puts
  // its own history in front of the first.
  "sync.seededVaultId": "device",
  // A copy of the renderer preferences this machine last sent, kept so an
  // unchanged one produces no entry. Per-machine bookkeeping about what *this*
  // computer has published, and syncing it would make another device believe
  // it had already sent values it never had.
  "sync.publishedLocalStorage": "device",
  // The last logical timestamp this device issued. Two machines sharing one
  // would issue colliding timestamps and break the merge order outright.
  "sync.clock": "device",
  // When this machine last caught up, and when it last folded the log down.
  // Both describe one device's own progress, not the account's state — and
  // syncing the compaction stamp in particular would have every device decide
  // it had just compacted because one of them had.
  "sync.lastPulledAt": "device",
  "sync.lastCompactedAt": "device",
  // Format 2's own bookkeeping: which snapshot this machine last read, and
  // which app version last read the vault from one. This copy's, not the data's.
  "sync.v2.lastSnapshot": "device",
  "sync.v2.fullReadBuild": "device",
  // The vault the two above, the vector and the published messages describe.
  "sync.v2.vaultId": "device",
  // The Google connection. Sealed by this machine's keychain and never synced:
  // the destination it unlocks is the destination it would be synced to, and a
  // refresh token that reached another machine would hand over the whole Drive
  // account, not just the vault. Of every credential here this is the one whose
  // front door is also its own destination.
  "sync.google.clientId": "device",
  "sync.google.clientKey": "device",
  "sync.google.refreshToken": "device"
};

// ---------------------------------------------------------------------------
// Credentials sealed to this machine's keychain
//
// Several services do not store their credential in the clear: they wrap it
// with Electron's `safeStorage`, whose key lives in the OS keychain. Copying
// that ciphertext to another computer produces bytes nothing can open.
//
// Every key here is already `device`, so nothing about sync reaches it. This
// list is the belt to that braces, and it earns its place twice over:
//
//   * `isDeviceEncrypted` is a second gate on both the snapshot path and the
//     oplog path, so a key misfiled as `personal` one day still cannot travel
//     as unusable bytes. A credential that fails to arrive is a prompt to sign
//     in; one that arrives broken is a bug report — every
//     `Boolean(getSetting(...))` in the app then reports a connected account
//     that cannot make a request.
//   * `scripts/test-sync-policy.mjs` asserts every key listed here sits in the
//     `device` tier, which is what turns "we meant to" into a failing test.
// ---------------------------------------------------------------------------

export const DEVICE_ENCRYPTED_SETTINGS: ReadonlySet<string> = new Set([
  "coros.credentials", // corosCredentialStore
  "trainingHub.credentials", // corosCredentialStore, pre-rename key
  "chat.oauthToken", // chatService
  "chat.anthropic.apiKey", // chatService
  "chat.openRouter.apiKey", // chatService
  "chat.local.apiKey", // chatService
  "hevy.apiKey", // hevyService
  "corosMcp.tokens", // mcpClientManager
  "corosMcp.clientInfo", // mcpClientManager
  "sync.google.clientKey", // googleOAuth
  "sync.google.refreshToken" // googleOAuth
]);

/** The same, for keys whose middle segment is a server id. */
const DEVICE_ENCRYPTED_PATTERNS: readonly RegExp[] = [
  /^mcp\.[^.]+\.(?:tokens|clientInfo|bearer)$/
];

/** True when the stored value is `safeStorage` ciphertext, and therefore
 *  meaningless on any other machine. */
export function isDeviceEncrypted(key: string): boolean {
  return (
    DEVICE_ENCRYPTED_SETTINGS.has(key) ||
    DEVICE_ENCRYPTED_PATTERNS.some((pattern) => pattern.test(key))
  );
}

/** Keys whose middle segment is a server id, so they cannot be listed literally.
 *  Built by `mcpSecretKey()` and `keysFor()` in the MCP modules. */
export const DYNAMIC_SETTING_RULES: ReadonlyArray<{
  readonly pattern: RegExp;
  readonly tier: SyncTier;
  readonly description: string;
}> = [
  {
    pattern: /^mcp\.[^.]+\.(?:tokens|clientInfo|bearer)$/,
    tier: "device",
    description: "Per-MCP-server OAuth tokens, client registration and bearer."
  },
  {
    pattern: /^mcp\.[^.]+\.resourceUrl$/,
    tier: "personal",
    description: "Per-MCP-server address; mirrors mcp_servers.url."
  }
];

/** The tier for a settings key, or undefined when it has never been classified.
 *  Callers must treat undefined as "do not sync" and fix the registry. */
export function policyForSetting(key: string): SyncTier | undefined {
  const literal = SETTING_POLICY[key];
  if (literal) {
    return literal;
  }
  for (const rule of DYNAMIC_SETTING_RULES) {
    if (rule.pattern.test(key)) {
      return rule.tier;
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Renderer localStorage
//
// The third place this app keeps state, after the SQLite tables and
// app_settings. It lives in the renderer, so the sync engine reaches it over
// IPC rather than by reading it directly — but what may leave the machine is
// still decided here, in one registry.
// ---------------------------------------------------------------------------

export const LOCAL_STORAGE_POLICY: Readonly<Record<string, SyncTier>> = {
  // Appearance and units — the settings people expect to follow them.
  "coros-theme": "preference",
  "heraclesrecords.accentPalette": "preference",
  // The language the app is written in. A preference, so it follows the
  // athlete; another machine reads it at its next launch.
  "heraclesrecords.language": "preference",
  // Not a preference any more: the switch is the COROS account's own
  // Measurement field, and this is the last answer it gave, cached so the next
  // launch's first paint is already in the right unit. Every machine of one
  // account recomputes the same value from the account itself.
  "heraclesrecords.unitSystem": "derived",
  // The first paint's copy of `strength.loadSource`, which travels as a setting.
  "heraclesrecords.loadSource": "derived",
  // COROS's other display setting, cached for the same reason and on the same
  // terms as the one above.
  "heraclesrecords.temperatureUnit": "derived",
  "heraclesrecords.sportColors": "preference",
  "heraclesrecords.startupView": "preference",
  // The sport screens the athlete turned off, and the ones turned on with no
  // session yet — which sports they read, so it follows them to the next machine.
  "heraclesrecords.hiddenSportScreens": "preference",
  "heraclesrecords.shownSportScreens": "preference",
  // The sport screens the COROS account has sessions for, which put them on
  // the rail. Every machine works it out from the account's own history.
  "heraclesrecords.sportScreensWithSessions": "derived",
  // Which muscle layers the strength body map draws: a view arrangement on
  // this machine, not something to carry to the next.
  "heraclesrecords-strength-muscle-layers-v2": "device",
  // Whether the strength body map is left turning, on this machine.
  "heraclesrecords.strength.bodyRotate": "device",

  // What the Hall of Records has told the athlete: the milestones they have
  // seen and the labour stages already announced. It follows them, so a stage
  // celebrated on one machine is not celebrated again on the other.
  "heraclesrecords.records.notices.v1": "personal",
  // This machine's own copy of it, never synced: what it reads is the union of
  // the two, so the other machine's copy cannot wipe what this one was told.
  "heraclesrecords.records.notices.local.v1": "device",
  // The sessions, personal records and places the athlete has seen, which
  // clear the rail's dots: seen on one machine is not new on the other.
  "heraclesrecords.rail.news.v1": "personal",
  // This machine's own copy of it, read in union for the same reason.
  "heraclesrecords.rail.news.local.v1": "device",

  // Window chrome, sized to whatever display this machine has.
  "heraclesrecords.sidebarCollapsed": "device",
  // "I dismissed the prompt for version X" — about this install, not the person.
  "heraclesrecords.updatePrompt.dismissedVersion": "device",
  // What was being written in each Coach conversation, and what it pointed at:
  // an unsent question on this machine, not the athlete's record.
  "heraclesrecords.coach.composerDrafts.v1": "device",

  // Where each activity started and its route, for the activity globe, read
  // back out of the activity details; refetched on demand.
  "heraclesrecords.activity-globe.geo-cache.v1": "derived",
  // Place names for the globe's visit clusters, as a public geocoder answered
  // them. Refetched on demand, and about the map rather than the athlete.
  "heraclesrecords.activity-globe.place-labels.v1": "derived"
};

export const DYNAMIC_LOCAL_STORAGE_RULES: ReadonlyArray<{
  readonly pattern: RegExp;
  readonly tier: SyncTier;
  readonly description: string;
}> = [
  {
    // Every defineSelectionPreference() entry lands under this prefix: the
    // active tab, sort order, filter and layout choices across the app. No
    // credentials, and carrying them to a new machine is the friendlier
    // default.
    pattern: /^heraclesrecords\.selection\.v1\..+$/,
    tier: "preference",
    description: "Per-view tab, sort, filter and layout selections."
  }
];

/** The tier for a localStorage key, or undefined when never classified. */
export function policyForLocalStorage(key: string): SyncTier | undefined {
  const literal = LOCAL_STORAGE_POLICY[key];
  if (literal) {
    return literal;
  }
  for (const rule of DYNAMIC_LOCAL_STORAGE_RULES) {
    if (rule.pattern.test(key)) {
      return rule.tier;
    }
  }
  return undefined;
}

/** Whether one localStorage entry leaves the machine. */
export function shouldSyncLocalStorage(key: string): boolean {
  return shouldSyncTier(policyForLocalStorage(key));
}

/** The policy for a table, or undefined when it has never been classified. */
export function policyForTable(table: string): TablePolicy | undefined {
  return TABLE_POLICY[table];
}

/** Whether a tier leaves the machine. Two do, and there is no setting, opt-in
 *  or flag that can add a third: `device` covers every credential, and it is
 *  the answer for anything nobody has classified yet. */
export function shouldSyncTier(tier: SyncTier | undefined): boolean {
  switch (tier) {
    case "personal":
    case "preference":
      return true;
    case "derived":
    case "device":
    case undefined:
      return false;
  }
}
