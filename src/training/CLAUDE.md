# Activities, Overview and the shared session views

## Activities (`ActivitiesView.tsx`)

The all-sport log, and the only home for sports no sport screen covers (Running 100–103,
Cycling 200–205/299, Hiking 104/105, Swimming 300/301, Climbing 800–802/10003, Strength 400/402). Depth per sport belongs on the sport
screens; Activities links out with the session (`SportScreenRequest`).
- The arithmetic is out of the view: `activityFilters.ts` (periods cut at a Monday,
  categories, search, totals), `activityFacts.ts` (a row's facts, capped at three) and
  `activityDetail.ts`. `npm run test:activity-filters`.
- The mix bar's legend is the sport filter, drawn from the period alone (`inPeriod`). A
  selection the filters no longer admit leaves the pane blank.
- **A hike is read in km/h everywhere** (`isSpeedSport` answers yes for 104/105).
- On screen distances and heights group thousands (`setGroupedDecimalFormatter`); the main
  process keeps `toFixed` (Coach reads "1245.6 km") and `formatDecimal` stays ungrouped
  because some callers fill fields read back as numbers.
- `activities.css` is imported by `ActivitiesView`, so a harness mount of one of its pieces
  must import it or it measures unstyled boxes. `test:activities-renderer`.

## The channel chart ("Performance")

`ActivitySeriesChart`, `activityChannels.ts`, `useActivityDetailSummaries.ts` — shared by every
sport (anything two screens need moves here rather than being copied). A screen that must tell
"still reading" from "none" takes `useActivityDetailSummariesState` (`settled`). Its fetches
are charged to a session allowance (`SummaryFetchBudget`): the screens share one (300); a read
that is not a screen's own names its own, as Running's scale year does.
- **The line is drawn from what was recorded**: `smoothActivitySeries` averages noisy channels
  over a few seconds (never heart rate), then `envelopeActivitySeries` cuts to 1 000 rows of
  per-bucket min and max. Every figure the page *states*, the segment line included, comes off
  the recorded samples.
- **Split** (`activity.chart.split`) draws Output above (pace, effort pace, speed, power,
  climbing rate) and Body & form below on one clock; the two-channel cap counts per plot.
  Power is output. Every plot keeps both gutters and round ticks (`activityAxis.ts`) so plots
  line up.
- **Colours are COROS's hues at this app's lightness**, chosen so every pair a chart can draw
  together stays apart under colour-vision deficiency; `test:activity-channel-colors` holds the
  pairs named over `DARK_CHANNEL_COLORS`. Names are COROS's: Effort pace, Ground time, Stride
  height, Stride ratio, Running power (decided by `isRunSportType`, never `motion`).
- `motion` picks the sport's reading: `"speed"` (rides: speed, rpm), `"hike"` (km/h, climbing
  rate), `"trail"` (pace, GAP, climbing rate), `"swim"` (pace per 100 m/yd, cadence named Stroke rate).

## One stretch on the chart, the map and the laps (`activityLink.ts`)

A session's page makes one link and hands it to the chart, the route map and each lap row
(`LinkedLapRow`) **through `useSessionChart`**, which works out the series on activity time, the
link and the pauses together and returns them as props to spread (`chart`, `map`, and `page` for
a sport's page with its docked map) — a screen that built them by hand forgot the pauses. The link is a cursor (a moment) and a selection (a stretch), in seconds
**on the clock the chart's `series` is on** — activity time, pauses out (`withPausesRemoved`), on
a sport's page and in the Activities pane alike: COROS times a lap without its pauses, so on the
wall clock every lap after a pause lit an earlier stretch. Each of the three sets them and draws them (`ActivityLinkParts.tsx`,
`routeLink.ts`). `npm run test:activity-link`.
- **A drag on the plot selects; it does not zoom.** There is no brush: the head's Zoom to
  selection cuts the plot to the stretch (a little either side) and becomes Reset zoom. Pressing
  a lap (its row, or its block on the ruler above the plot)
  selects it, again lets go, with Shift reaches from the lap pressed before.
- **The link's layer stands over the chart library, not in it** (`LinkedPlotStage`): it reads
  the plot's area off Recharts' own clip rectangle and draws the band, its two edges and the
  cursor as elements of its own, so a moving cursor redraws a line, not a thousand-row chart.
  Whatever reads the cursor reads a primitive through `useLinkValue`.
- **The route is stamped by the wall clock**: whoever took the pauses out of its series
  hands them to the map (`pauses`), or every stretch after a pause lights the wrong road. A
  route with no clock (a track merged from two sources) is drawn untied.
- **The plot's area is read again whenever the chart redraws** (a `MutationObserver` on the
  stage, read at once, never on a frame): Recharts moves its edges some time after its box
  changes — the map shown or hidden — and the lap ruler stands on those edges.
- **By keyboard**: the lap ruler is one tab stop with the arrow keys between its blocks
  (`useColumnFocus`, over the blocks the zoom shows), and each edge of the selection is a slider
  the arrow keys pull 5 s at a time, 30 s with Shift. A zoom is let go when `series` changes.
- A selected stretch takes the map's start and finish markers to its own ends, and **keeps the
  colours the route is drawn in**: the rest of the route goes under a veil in the ground's colour
  (`routeLink.ts`), never a dimmed pane or a one-colour line over the stretch. Over the veil the
  stretch is drawn again **by the route's own `LinePainter`** cut to it (`only`), so it has the
  route's halo, body and core in the route's colours; a hand-made line there lost the neon. That
  painter is kept and cut again as a selection is dragged (`paintOnly`), and built anew only for
  another drawing or style. The
  heatmap is a canvas and gets the veil alone.
- **Chart settings** (the head's one button) holds the axis (`activity.chart.axis`), one plot or
  two, and which channels have a chip (`activity.chart.hiddenChannels`) — as switches in a list,
  since a chip there read as the chip beside the plot. A route map offers no Street or Topo base map, and its
  layer menu lists Route, each recorded metric and Heatmap — no second picker under the map.
- Where a route passes one spot twice, the pointer takes the pass nearest the moment already
  under the cursor (`momentAt`). A press on the route selects the lap there; a press that
  lands on the route never starts a pan.
- **The figures block** (`stretchFigures`) reads the recorded samples; a selection that is
  exactly one lap states COROS's own figures for it, so the block and the lap table agree. What
  stands under a figure is how the stretch compares with the whole, in plain ink: faster is not
  better on a recovery.
- The docked map shows on a sport's page only (`track` given), behind the head's map button
  (`activity.chart.map`); the Activities pane ties the map it already has. The lap ruler is
  drawn for 2 to `LAP_RULER_MOST` laps.

## Training label (`electron/sessionIntensity.ts` reads, `trainingBenefit.ts` names)

A coloured chip (Recovery, Aerobic, Tempo, Threshold, VO2 Max, Anaerobic) and a shape chip
(Intervals 3 × 8′, Strides, Long run). Runs and rides only (100–103, 200, 201, 203, 204, 299).
- **Published standards, not tuned to one athlete**: COROS's zones mapped to Daniels' paces; a
  repeat session named by its work bouts (Seiler & Kjerland); Daniels' least work per type.
  A rep is read on pace where there is one, else heart rate. A steady session is read after a
  10-minute warm-up, each second at the lower of its pace and HR zone. Reps come from a
  structured workout's phases or laps pressed by hand (never 1 km / 1 mile auto-laps).
- **What is read is stored**, versioned on its own (`training_activity_summaries.intensity`,
  `INTENSITY_SUMMARY_VERSION`); the label is decided in the renderer because only it knows the
  HR model (`useHeartRateZoneModel`). Only Running and Cycling sweep for it
  (`requireIntensity`). The screenshot demo profile is HR reserve (`hrZoneType: 2`) because its
  sessions are scored that way. `npm run test:training-benefit`.

## Time in zones (`zoneTime.ts`)

One bar at the foot of the Performance chart's figures (`ZoneBar` in `ActivitySeriesChart`), not
a panel of its own: the whole session's is **COROS's own seconds per zone** from `zoneList`; a
selected stretch's is counted off its samples against the same bounds. A zone under the pointer
stands out and says its bounds, time and share. Heart rate only: the pace scale and the training
label's reason went with the panel. `zoneTime.ts` still reads both scales (`paceZoneTime` draws
buckets 3 and 4 as one Threshold row) for whoever needs them. `npm run test:zone-time`.

## Heart rate after the stop, and gear (`HeartRateRecovery.tsx`)

The detail payload carries `recoveryHr` (`hrList` a reading a second for 120 s from the stop, 0
a gap; `stopTimestamp` in seconds), `usedGearList` (`type` 1 shoes) and `deviceList`, read by
`activityRecoveryAndGear` into `detail.recoveryHr`, `gear`, `devices` — the same figures COROS
MCP's `queryActivityDetail` states, so no MCP call is made for them. `recoveryFigures`
(`electron/heartRateRecovery.ts`, node-free) is the stop, 1 min (`[59]`) and 2 min (`[119]`),
a reading within 3 s standing in for a gap. Drawn on the Run, Ride and Hike pages and the
Activities pane, the gear among the conditions; Coach states it in `get_activity_detail`, and
only Coach reads `devices` (no screen shows the watch).

## Signed out (`TrainingSignIn.tsx`, `signIn.css`)

Overview before COROS is connected is the sign-in alone, with no greeting: one card, the
artwork with the app's introduction on the left, the sheet on the right (the artwork goes
under 1080px). The sheet has four states: restoring (nothing to press, it resolves on its
own), the emailed code, a saved account (one Sign in; the form is behind "Use a different
account"), the form.
- **The artwork is our own**: `src/assets/signin/contours.webp`, white ink on transparent
  drawn by `npm run signin-art:generate` (seeded, so it redraws the same file), painted in the
  accent through a CSS `mask`, so it follows the accent and the theme, which a photograph
  cannot. Upstream's mountain picture was dropped on purpose.

## Overview

The Readiness panel, Coming up, Training load heatmap, Training load distribution, one
section per sport, Strength. Arithmetic in `overview/*Model.ts` (`test:overview-model`); the renderer
suite mounts four states (`test:overview-renderer`). **Every "today" turns over at midnight**
(`useTodayKey`).

**Readiness** is one grid, not three cards: Recovery, Sleep and This week are columns whose
cells share rows; the Recovery column is a subgrid. It stays one row until a figure's name
would wrap (under 840px the week moves below; under 620px all stack).
- **Sleep** is last night (`pickLastNightSleep`): score in the Sleep screen's band colour,
  overnight HRV, and **Sleep HR from the sleep record's `avgHr`**, never COROS's resting HR.
  The night is a twelve-hour watch face (`SleepClock`) through the rows of the week's status
  and chart: a tick every two minutes, reaching further in the deeper the stage, from the
  night's stages (`useSleepNightStages`, the Sleep screen's source and cache), the record's
  window in plain ticks without them. Score, time asleep and clock in the middle; a pointer
  reads the stage at its angle. The face never goes under 160px and the figures stay beside
  it; a column too narrow for both figures in a row puts the heart rate under the HRV.
- **This week** is COROS's training status — the Intensity Trend (`trainingLoadRatio` × 100)
  on the COROS app's five bands (Decreasing < 50, Resuming 50–79, Maintaining 80–99, Optimized
  100–149, Excessive ≥ 150) — over a column a day, a block a session; from today on the
  calendar's sessions are hatched, and today's plan is dropped once a session of its sport
  family pairs with it (`pairTodayPlan`, shared with Coming up and the sport sections). The
  columns measure **time, distance or load** (`overview.weekMeasure`); in load a strength
  block stands at the chosen load (COROS's day split by session, plus what Heracles adds). A
  planned session's time is COROS's `estimatedTime` (`durationSeconds`), its distance
  `distanceMeters`. Load the day's sessions do not claim is a block of its own, drawn in load
  only.
- The footer: **Load Impact is `ati`, Base Fitness `cti`** (EWMA of daily load, 7 and 42
  days; `ati / cti` is the trend). Never `tiredRateNew` (= `ati − cti`) or `staminaLevel`
  (present only on run days). This week's load is read **Monday to today** against the
  recommended range (`recommendedLoadMin`/`Max`), which COROS sets per calendar week — never
  against the rolling `t7d`. With Heracles chosen the footer, the Intensity Trend and the range
  are all in Heracles (`fitnessInLoadSource`), each hover naming COROS's own figure.
- Chart tooltips follow the pointer (`followTip.ts`, written onto style, no render); a chart is
  one tab stop with arrow keys between columns (`useColumnFocus`, `chartFocus.ts`).

**Coming up** (`comingUpModel.ts`) pairs today's plan with today's sessions by sport family
(`pairTodayPlan`); a row is pressed as a whole (done opens the session, to-do opens
`UpcomingWorkoutDetailPanel`).

**Training load heatmap** (`TrainingHeatmapPanel`) reads training load alone, in the chosen
load; there is no duration switch, and a month card names each session's load.

**Training load distribution** (`distributionModel.ts`): four weeks' load by sport, every
sport, in the chosen load (`sportLoadShares`). Then time per HR zone over the sports heart rate
measures only (`isHeartRateSport`: running, hiking, cycling, swimming, XC skiing, rowing,
flatwater paddling, walking, stairs, elliptical — not strength, gym cardio, climbing, ball
sports), summed from each session's own `zoneSeconds` (`zoneTimeEntries`, through
`useActivityDetailSummaries`), never COROS's all-sport zone totals; time only, since no session
carries load per zone. Read as the easy share against 80/20 with `intensityForZone`.

**Sport sections** (`sportModel.ts`): Running, Cycling, Hiking, Swimming, Climbing, each only when trained in the
last four calendar weeks and shown on the rail, built from the screens' own builders, never a
copy. "A week" figures divide by the weeks the window has run (`sportWindowWeeks`). **Strength**
(`OverviewStrength`, lazy) is the Strength screen's own `StrengthHero` over four weeks
(`useStrengthData`'s `windowDays: 28`), inside a `.strength-view` so its tokens resolve.

## Body figure (`src/training/body/`)

The Recovery column draws a low-poly wireframe of the athlete, lit from the feet to COROS's
recovery %, coloured by `figureColourFor` (the stop colours are declared on
`.training-recovery-panel`, where `--recovery-tone` can reach them).
- **The physique is height and weight only**, on Trefethen's height-adjusted BMI
  (1.3 kg/m^2.5), **continuous**: four baked bodies per sex at 18 · 22.5 · 27 · 31.5
  (`BODY_ANCHORS`) blended vertex by vertex (`shapeBlend`, `blendFigure`), drawn once per
  tenth (`drawingFor`). Missing height or weight draws Medium.
- **VO2max tones, never softens**: each body has a toned twin baked at 95% of its volume (a
  woman's at half the toning, `TONE_REACH`); firmness (`vo2Firmness`) runs from Good to
  Superior on The Cooper Institute's table for age and sex (`fitnessStandards.ts`), read as the
  median of the four weeks to the latest reading (`recentVo2max`), none if older than 90 days.
- **It is SVG** (`BodyFigure.tsx`, `bodyFigureDrawing.ts`): projected once, hidden lines culled
  by facing and a depth buffer, lines grouped by brightness. The far side's faint lines are
  drawn over the opaque skin; the glow is a tight line blur plus a wide outline halo under the
  skin. Colours are `--figure-*` on the stage, stepped at 2x.
- Paper stands it on a slate stage with its own ramp (darkened via `oklch(from …)`). Frames:
  `NARROW_FRAME`, or `WIDE_FRAME` from `WIDE_STAGE_MIN_PX` (the same width as the container
  query; `test:body-figure` holds them together and the order of the bodies by volume).
- `npm run body-figures:bake` (MakeHuman CC0, pinned) regenerates `bodyFigures.json`.

**The buttons at the head of a session's page** (Back, Ask Mentor, Compare, Create image) sit in
`SessionActions` on every sport's page and the comparison: round icons that open into their names
(`.session-actions` in `src/styles.css`). A label is a `<span>` that stays in the page, so a shut
button keeps its accessible name. An opened one closes only when the pointer leaves the row, or
the buttons after it slide back under the pointer. Activities' pane keeps its worded pills.
