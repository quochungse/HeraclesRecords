# Sleep

Nights from the COROS MCP server (`electron/sleepDataService.ts`, `sleepHistoryService.ts`,
`sleepSeriesService.ts`), cached in `sleep_nights` because COROS keeps only ~9 weeks.

- **`totalMinutes` is the main sleep only** — stage percentages, efficiency and time in bed are
  shares of it. The day's whole sleep is `totalSleepMinutes` (`electron/sleepMetrics.ts`,
  node-free, imported by the renderer); every list, trend, average and greeting reads that.
- **A day with naps and no main sleep is a day** (`kind: "nap-only"`, `complete`, unsettled for
  one extra day so a late sync can make it a night). `Naps Total: 0 min` with no main sleep is
  not a record. `kind` has three values; "a day" is `isSleepDayRecord` (`kind !== "nap"`), and
  `selectWindow` folds a day's components so one date is one record (`sleep_nights` is keyed
  `<day>:<kind>`).
- **Stage minutes are COROS's own where the daily-health line is this night's**
  (`exactStages`: a `main` night whose `windowMinutes` equals that line's `Total`); the
  daily-health "Sleep Summary" is one episode's (`dailyHealthEpisode`), so on a nap day it is
  one nap of several. Older nights keep minutes worked from percentages.
- COROS's overview sends a window per nap; a nap window is a *period* and the total is time
  asleep (`napSummary.ts`). A day with no sleep window asks for no HRV or stress series.
  `querySleepOverview` dates are `yyyyMMdd` by the day of waking.
- **A night's stages are their own cache** (`electron/sleepStagesService.ts`,
  `sleepStagesParser.ts`, `sleep_night_stages`, `derived`): `querySleepStages` (COROS MCP of
  2026-12-17) answers interval by interval and keeps months (2026-08-01 answered on
  2026-12-18), unlike the HRV and stress samples' week, so a night's series row could not carry
  them. A page holds seven wake-up days, so a night asked for brings the six before it; only the nights the page states (stages, or "not available") are kept, since a page may hold fewer and an answer in other words states none (a heading whose night does not parse states nothing; the asked night unstated is an `error`). "Not available" never replaces stages kept: they outlive COROS's own. A night read after its wake-up day is final; one read on it is asked again past `UNSETTLED_STAGES_TTL_MS`. Overview, the widgets and the screen all read last night, so readers asking at once share one request, and a night asked and not answered is not asked again for `UNANSWERED_RETRY_MS` unless refreshed. An
  interval names only its clock: it is placed on its period's first day and moves on past
  midnight. COROS lists stages of no length ("0s"), left out. `npm run test:sleep-stages`.
- **The stages and the HRV and heart-rate curve are two charts on one clock**
  (`SleepNightTimeline`): one frame (`nightFrame.ts`), one window (`nightWindowOf`: the
  samples' and the staged night's together, the record's own window only when neither has
  answered), the curve's clock as the night's only one with every hour label centred on its
  hour (a label pinned inward read as the two clocks disagreeing). **Each gutter is one
  column down both**: the lanes' names end and their totals start on `NIGHT_AXIS_GAP`, the
  line recharts sets its axis numbers on, and each axis's unit sits at its column's foot under
  the clock. The HRV axis takes as many steps as the heart rate's (`hrvScale`), so both
  axes' numbers stand on the same grid lines. A pointer over either draws its moment as a
  line through both, but reads out only the chart it is over (the stage; or the nearest heart
  rate and HRV — never interpolated), and only over the stages does the stretch it is in
  stand out. The curve has no Recharts tooltip; its chart is memoised and the cursor is a rule
  laid over it, so a moving pointer redraws a line. The stages keep their height waiting or
  empty; they draw their own clock only once the curve is known to have nothing.
- **The curve's second line is the heart rate a minute** (`useSleepNightHeart`: the evening
  before and the wake-up day from `getHeartSeries`, asked as soon as a night is picked),
  drawn as read, in `--heart-rate`, broken past `BRIDGED_HEART_MINUTES`, on the left axis
  with HRV on the right. Stress stays in the series for Coach and is not drawn. Its minutes
  are the athlete's clock (a workout's start shows within its minute), and it is **not
  shifted to meet the stages**: measured 2026-12-18 over 17 wake-ups on 4 nights, the heart
  rate peaks about two minutes after COROS marks the wake-up — COROS's timing, not the
  drawing's.
- **The facts under the night are read off its stages** (`electron/sleepStageFacts.ts`,
  node-free, the same reading Coach states): asleep at, time to deep, longest deep, REM periods
  (REM under `REM_PERIOD_GAP_MINUTES` apart is one), then COROS's own wake-ups over five
  minutes and efficiency. A fact the night cannot answer is left out, never a dash.
- **A night-list row draws its night's own stages** (`useSleepListStages`), newest first, one
  night at a time: a settled night is kept in main, so a page of seven costs one request, and
  one opening of the screen fetches at most `LIST_STAGE_PAGES`. A night with none keeps the
  totals' bar.
- **Picking a night costs no round trip and no layout jump**: `useSleepNightSeries` keeps
  every night it was handed, and `SleepNightCurve` holds its last settled height while
  waiting. `npm run test:sleep-renderer`.
- `test:sleep-metrics`, `test:sleep-data-parser` (verbatim live payloads),
  `test:sleep-history-cache`.

## COROS MCP

- Connecting uses the Training Hub account (`connectMcpServerWithCorosAccount`,
  `corosMcpRegions.ts`): the remembered email is filled in on COROS's page and the built-in
  server moves to the account's regional endpoint while it holds no tokens; once authorised it
  stays put. `test:coros-mcp-account`, `test:coros-mcp-regions`.
- **A login with a typed password goes straight on to that page** (`mcp:connectAfterSignIn`,
  `connectCorosMcpAfterSignIn`) unless the server is authorized, turned off or was skipped
  (`corosMcp.signInSkipped`: closing the page or disconnecting the server, until sign-out);
  `asksAfterSignIn` is what the sign-in form's note reads. The password
  just typed is filled in too: held in memory by `corosSignInHandoff.ts` across the 2FA code,
  taken once, never written or logged, and filled only on
  `isCorosSignInPage`, once. Reconnecting a saved account opens no page: only a digest is
  kept, and the screen says no password is needed. Never tick COROS's terms or press its
  button for the athlete.
- **The authorization is one COROS account's** (`corosMcp.account`): `matchCorosMcpToAccount`
  runs at start-up and after every sign-in, before anything reads health data, and drops
  another account's authorization with what was cached from it. Signing out of COROS drops
  both (`releaseCorosMcp`).
- The tool list is read on connect and again only when a caller's tool is missing
  (`corosMcpToolsHaving`) — a `tools/list` is ~185 KB.
- `connected` means the client is open, not that the server answered; a payload served from
  cache states its own `mcpState`, and the UI reads it from the payload.
- A probe outside the app reports Unauthorized unless it runs with the app's name (userData).
