# Stress level and Heart rate

Two screens under Health (`StressLevelView`, `HeartRateView`) over one data layer: COROS's stress
and the day's heart rate from the COROS MCP server (`electron/stressHeartService.ts`, parsers in
`electron/stressHeartParser.ts`), cached by day in `stress_heart_days`, `stress_day_series` and
`heart_day_series` (all `derived`). Messages: `stress.*` (Stress level, and the day list both
share), `heart.*`.

- **A day's figures are one tool, `queryDailyHealthData`** (COROS MCP of 2026-12-17, which
  dropped `queryStressLevel`, `queryAvgHeartRate` and `queryRestingHeartRate`), asked twice per
  fill — `metrics: "stress"` and `metrics: "heartRate"`, dates `yyyyMMdd` — and read block by
  block (`--- yyyyMMdd ---`) by `parseDailyHealthFigures`. "Test RHR" is the resting rate (the
  web's `testRhr`); "Sleep HR" in the `all` answer is not the day's range. A tool COROS stops
  offering is said by name ("not offered by the COROS MCP server") and the cache is shown.
  **Only a day an answer states is written** (`dailyHealthDaysStated`: a block with a line the
  parser reads, "No data" included); an answer that states none is a failure, and a day only
  one metric stated keeps its old read time, so it stays due. One error in words once
  emptied a year of days and marked them read.
- **Today states no average.** Both screens open on today. Stress level leads with the latest
  reading; Heart rate with the resting rate (set by the night) and no Avg HR. Averages leave
  today out of every row, detail and period figure, and a trend's average stops at yesterday
  (`stressHeartModel.ts`).
- **A day may change until it is two days old**: it is settled once read a whole day after it
  ended; until then a read is good for `UNSETTLED_TTL_MS`. The first fill asks 365 days of the
  day's figures; later fills start at the oldest unsettled day. A metric that fails keeps the
  figures it gave before.
- **Both lists are the Sleep screen's month** (`DAY_LIST_DAYS`); one series read covers Stress
  level's, so picking a day asks for nothing. `queryStressTimeSeries` takes at most 7 days a request; a day with no block is
  stored empty so a settled one is not asked again — in an answer that is a stress series
  (`isStressSeriesAnswer`); one in other words keeps nothing.
- **The day's line** (`components/dayLane.tsx`, shared by `StressDayTimeline` and
  `HeartDayTimeline` on one frame, so a session sits in the same place on both screens) runs
  between the plot and the clock: asleep, in a session (outranks sleep), read, or dotted where
  nothing was read, with a badge on each sleep and session. The day's levels are one bar with no
  legend; a part names itself when pointed at, and a line runs down the plot at the reading
  pointed at (`.stress-timeline-cursor`).
- **Heart rate's curve is a reading a minute** (`queryHeartRateTimeSeries`, a day a page: rows
  of sixty slots, `-` none, `/` several readings — their mean — and `+seconds` an offset within
  the minute; a session's minutes are its average workout heart rate). Read for the chosen day
  only (`useHeartSeries`, `getHeartSeries`, a request a day, at most `MAX_HEART_SPAN_DAYS`), on
  `HEART_DAY_SCALE` with the resting rate through it; a gap over `BRIDGED_HEART_MINUTES` breaks it.
  Its "resting N" label stands beside the line where no reading crosses it, under it first
  (`restingLabel.ts`): the evening sits a few beats over resting and buried a label pinned
  over the right end.
  COROS keeps months of it (2026-07-10 answered on 2026-12-18).
- **Under the curve, a ladder** of ranges on the same scale — whole day, asleep (the night's
  `avgHr`/`minHr`/`maxHr`, from the sleep records), each session's avg to max — with the
  resting rate drawn through it. The period's exercise zones are each session's `zoneSeconds`
  on the account's zone model, heart-rate sports only, as on Overview (`distributionModel.ts`).
- **A day's lowest–highest is COROS's, as sent** (`dayHeartRange`), pending review: it is not
  the extreme of every reading — 2026-11-23 came back 48–73 while COROS's own sleep summary for
  that night (00:00–06:58) said 48–85, and 2026-12-17 said 44–162 while its minute curve
  reached 168 in a run. The minimum matched the night's on every day probed.
- The ladder has no footnote; each row's hover card (`DayTip`) says what it holds. A session's
  zones are folded under its row until it is pressed.
- **A Heart rate list row's strip is its ladder in small**: both are drawn on `HEART_DAY_SCALE`
  (30–210 bpm, fixed), so a range sits in the same place in both and days compare. The day's
  range, the night's in lavender, each session from its average to its highest. The highest is
  the session summary's `heartRate` (`HEART_RATE_SUMMARY_VERSION`, swept with
  `requireHeartRate` for the listed days' sessions: from the detail file on disk, COROS only
  for a session with none), so every row is right on open; a mark at the average until it
  answers. Washed at the ladder's strength; no average tick.
- **Washes are mixed into `--heart-wash-ground`**: transparent on dark, the card's white on
  paper — two translucent washes overlapping on paper went muddy (lavender on pink). Heart rate's
  chosen day is in its own hue (`.heart-rate-view`), not Stress level's blue.
- **A session's highest heart rate and its own zones are its detail's**: COROS's activity list
  carries `avgHr` and never `maxHr` (29 of 29 rows, probed 2026-11-23). The day's sessions are
  read through `getTrainingHubActivityDetail` (the disk copy, else COROS), once each for the
  life of the screen (`useSessionDetails`); their zones are `heartRateZoneTime(hrZones)` with
  COROS's own bounds.
- **A period change moves the charts through CSS, not Recharts** (`useChartGrowth`,
  `data-grow`): Recharts animates by drawing every bar again each frame and stuttered at three
  months of stacked bars, so its animation is off and the bars rise from the plot's floor in the
  stylesheet. The floor (`transform-origin`) is the chart's height less its margin and axis;
  change them together. The hover card reads the day's row (`DayTip`), not Recharts' payload,
  which names a strokeless line in no colour.
- Sleep comes from `getSleepHistory({ cacheOnly: true })`, sessions from the activity list App
  holds — neither costs a request.

COROS facts: `stressHrv` and `stressHr` in the stress series are always 0 (2026-11-23); the
day's figures include today, and a day not synced yet says "No data" on every line
(2026-12-18); a reading's level is COROS's band (Relaxed ≤ 25, Low ≤ 50, Medium ≤ 75, High).
`npm run test:stress-heart`, `npm run test:stress-heart-renderer`.
