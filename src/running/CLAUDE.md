# Running, Cycling, Hiking, Swimming, Climbing

Five screens built on one shape (kind filter and period, hero, totals, weekly chart,
intensity beside a split by kind, sortable list, full-page detail that keeps the list's
scroll). **Shared, never copied**:
- All five carry `.running-view` and import `running.css`; `src/cycling/cycling.css`,
  `src/hiking/hiking.css`, `src/swimming/swimming.css` and `src/climbing/climbing.css` hold
  only their kinds' colours (`--ride-*`, `--hike-*`, `--swim-*`, `--climb-*`, mirrored as hex
  in `rideTypeColors.ts` / `hikeTypeColors.ts` / `swimColors.ts` / `climbColors.ts` — change
  both).
- `src/running/sportPage.ts`: the period cut (`weeksForPeriod`, `withinPeriod`), the list that
  opens a session on the whole page and restores its scroll (`useSessionPage`), the mouse's
  back button (`useBackGesture`). Fix it there, not in a screen.
- `src/running/sportVolume.ts`: volume measures, the four-week `trailingAverage`,
  `oneYearEarlier`. `VolumeChartHead` is the head of all four weekly volume charts. `formatVerticalRate` (`unitSystem.ts`) writes a height gained per hour.
- `RunIntensityPanel` (`sport="ride"|"hike"`) over `intensityMix`, `LoadRatioCard` over
  `acuteChronicLoad`, `DeltaChip`, the skeletons.
- Renderer suites pin `force-device-scale-factor` to 1 (a scaled display puts every box a few
  thousandths off). `test:running-renderer`, `test:cycling-renderer`, `test:hiking-renderer`,
  `test:swimming-renderer`.

## Running

- **A trail run (102) is a run**, on Running, in its load ratio and totals. Pressing **Trail**
  in the surface filter changes the blocks: `TrailRunningHero` (hours, climb, load ratio over
  all runs, climb per hour), climb per km instead of pace, the volume chart opening on Time, no
  efficiency chart, Climb and Climb/h columns. A 102's page adds Hiking's Terrain and climbs
  panels (`src/hiking/TerrainPanels.tsx`, `reading="trail"`) and drops decoupling. Running's
  word is "Climb", Hiking's "Ascent". `test:run-metrics`.

**Running efficiency** (`electron/runPerformance.ts` reads, `runPerformanceModel.ts` arranges):
speed bought for heart rate, on the VO2max scale — ACSM's running equation on the GAP over
Swain's share of HR reserve. Road and track runs only (100, 103).
- **Not Daniels & Gilbert's cost**: on 545 lab treadmill tests (Málaga, PhysioNet) it read a
  person 15% fitter at 75–88% of the reserve than at 55–70% (ACSM: 3%), so the chart ranked runs
  and runners by how much tempo they ran.
- **The summary keeps a raw curve, not a figure** (`performance` on
  `training_activity_summaries`, `PERFORMANCE_SUMMARY_VERSION`): every 30 s past a 10-minute
  warm-up, 90 s of GAP against 90 s of heart rate **40 s later** (measured lag), kept only with
  pace steady (±7%), heart settled (±8 bpm) and a running cadence (140+). Every step not read
  says why (`runPerformanceSteps`: *no data* dotted, *not steady* hatched; above the profile
  maximum is its own reason, `readingGapReason`). No profile figure is in the curve.
- **Each minute is read against the athlete's usual at that minute** (median of six weeks of
  runs, each levelled over minutes 10–40). Heat is not taken out.
- **The usual, the scale and a run's one figure read steady readings only, 55–80% of the
  reserve** (`STEADY_SHARE_*`): above it the figure still leans up, so a tempo block moved the
  usual and a tempo run read above it for being one. A run with too few steady readings is read
  whole (`runFigure`), and when fewer than three runs have enough the usual takes every run by
  that figure. A run is still drawn whole, minute by minute.
- **One scale onto COROS's VO2max and one fall over a long run per athlete, over the year
  before now** (`athleteScale`, `athleteShape`, `performanceScaleRuns`; `performanceAthlete`
  reads both), the same on the Running screen and every run's page, so a run's figure is one
  figure. The usual is still six weeks of runs, levelled by that shape: levelled by its own six
  weeks, a run past its fortieth minute read a few tenths apart on the screen and its page. A six-week scale
  pinned the usual to COROS's figure (a 5% fall read as none) and re-valued every run as the
  window rolled. Until the year is read, the screen's own six weeks (and a page's run) stand in
  for it, scale and shape alike, never no scale. The year's read sweeps on its own allowance (`SCALE_YEAR_BUDGET`, newest
  run first), so a first sweep of a year cannot spend the one the screens share. An allowance
  is charged for what COROS was asked (`fetched`), never for a summary worked out again from
  the cached file.
- **Read on demand, bounded**: Running sweeps with `requirePerformance` for the runs shown and
  the six weeks before; a run's page for the six weeks before it; never under Trail. **The
  scale's year is a read of its own** (a second `useActivityDetailSummaries`, keyed by the year's
  runs alone, opened the first time in a session once the screen's own read settles, and left
  open), and the scale and shape are memoised on it alone (`performanceAthlete`): keyed with the
  screen's runs, a period switch or a run's page read the whole year out of SQLite again.
  `test:running-renderer` holds it. The line is a rolling seven-day median
  (`performanceRollingMedian`). `npm run test:run-performance`.

**Two runs side by side** (`RunCompareView`, opened by Compare on a run's page; the arithmetic
is `electron/runCompare.ts`, shared with Mentor's `compare_with`; `runCompareModel.ts` words and
places it for the screen, both node-free). `a` is the run that was open, `b` the one beside it, a
difference is a − b. `test:run-compare`, and the end of `test:running-renderer`.
- **Reps come from `sessionBouts` alone**, the reader the "Intervals 6 × 1000 m" label is made
  from: a page finding its own would disagree with the chip above it. None on a trail run,
  where a rep's pace is the hill's.
- Reps are paired in order. The median pair decides whether the sets match (5%, in distance or
  in time); a rep with no partner is shown and counted in no average. Suggestions use the same
  test, so a run offered as the same rep size is always one the page pairs.
- **A difference is taken from the figures as rounded on screen, and written in plain ink**,
  never green or red: a faster pace on an easy day is not a success. `--compare-a`/`--compare-b` follow the run, are
  apart from the accent, and are held by `test:activity-channel-colors`.
- The figures face each other with a bar leaning toward the **better** one (`leanOf`, full at
  10% apart, or 10 °C): faster, lower heart rate, cooler, and more distance, climb and cadence.
  Time and load are what a distance cost, so less is better while the two distances are within
  5% and more is once they are not. Two figures that read the same have no bar, nor have
  climbs under 10 m apart (the altimeter's noise), nor the pace
  (or the time) of a pair with a trail run in it unless they are one course (distance within 5%,
  climb within 10%): the hill decided it.
- The reps are a line per run (`RepPairs`, shapes in `repLines.ts`): a faster pace and a higher
  heart rate are both up, and the area between is the better run's (faster, or the lower heart
  rate, as the figures' bars), cut where the lines cross.
  The curve never passes the reps it joins, breaks at a rep without a value, and the axis holds
  every rep and never less than 12 s/km or 10 bpm. Figures are read one rep at a time (the
  widest apart until one is pointed at) so the block does not repeat the figures above it. The
  chart is `aria-hidden`; its table is `sr-only`.
- The verdict (`CompareVerdict`) sets pace against pace only for paired reps or two runs of one
  kind on the road.
- Lining up by rep moves where run b is drawn and never a reading (`alignByReps`). The pace
  axis leaves the outer 2% of readings off its ends (`paceAxis`): a standing start flattened
  every rep.
- Heart-rate zones are COROS's own seconds while both runs share bounds; else both are counted
  from their samples on a's bounds, and the page says so.
- The second detail lives in `useComparedDetail`, not in the app's one detail. The picker reads
  the summaries already held and asks COROS for nothing.

## Cycling (`src/cycling/`)

Rides split by kind (`rideType.ts`: Road 200/299, Gravel 203, Mountain 204, Indoor 201, E-bike
202/205). A rider reads **speed over the time that recorded distance** (`distanceDuration`), a
week in **hours** first, kind shares by time, FTP and W/kg in the hero, `motion="speed"`.
- The ride page (`rideAnalysis.ts`, node-free, activity time): top speed held 5 s, the Power
  panel (NP, IF, TSS against **today's** FTP — COROS keeps no FTP history), power zones on
  COROS's `cyclePower` ceilings, coasting at 0 W outside the zones, climbs categorised as
  Strava scores them. **COROS's own `np`, `bicycleIf`, `work`, `trackClimbInfo` are not read**
  (always 0 or empty). No efficiency or decoupling (the road and wind decide them).
- The route map colours a ride's speed on the ramp, never COROS's (running) pace zones.
- `npm run test:ride-metrics`.

## Hiking (`src/hiking/`)

Hikes (104) and mountain climbs (105); 106 "Climb" is left out. A walker reads **height and
hours before distance**: the hero is this week's time, ascent, biggest day, ascent per hour; no
VO2max, threshold pace, load ratio, efficiency or pace.
- **The list's time is COROS's activity time, usually the whole day** (hike mode has
  auto-pause off). **The hike page finds the moving time** (`hikeAnalysis.ts`, node-free,
  wall-clock series): a stop is ≥ 20 s with distance held over a ±5 s window; COROS's pauses
  are taken out of gaps; a gap over 30 s with no pause is a dropout counted as one second.
  Rests ≥ 2 min are listed. Terrain by the grade of every 25 m on the moving clock; ascents by
  a 30 m / 60 m zigzag; Vs Naismith.
- `motion="hike"` adds **Climbing rate** (`withVerticalSpeed`, over at least a minute either
  side, never across a large gap). `npm run test:hike-metrics`.
- The sport colour group is **Hiking** (`hiking`, `--sport-hiking`); a colour stored under the
  old `trail` key is read as `hiking` (`LEGACY_CATEGORY_KEYS`). `test:sport-colors`.

## Swimming (`src/swimming/`, `electron/swimDetail.ts`)

Pool (300) and open water (301). A swimmer reads **pace per 100 m (or yd), never per km**, a
week in metres, and in the pool **the length**: strokes, SWOLF, stroke, stroke rate.
- **COROS's swim fields are its web app's** (training.coros.com reads the same payload; no
  account here has swims, so nothing is probed live): `lapList` `type` 1 = lengths, 2 = laps,
  each a `lapItemList` with `swimStyle` (1 free, 2 breast, 3 back, 4 fly, 5/6 drill, 7 IM,
  255 mixed), `strokes`, `avgSwolf`, `avgStrokeRateLen`, `swimRelationIndex` (length → lap); a
  rest is an item with no distance. Summary: `totalCadence` (strokes), `avgSwolfLen`,
  `avgCadence` (stroke rate), `waterTemperature` in hundredths. **The pool length is in no
  field**: `poolFromLengths` takes the median length (25 yd is 22.86 m, said in yards).
- `parseSwimDetail` → `detail.swim` (lengths with `restBefore`, intervals with `restAfter`);
  `swimSummaryOf` → `training_activity_summaries.swim` (`SWIM_SUMMARY_VERSION`, swept by the
  Swimming screen alone with `requireSwim`). **A pool swim's `detail.laps` are its
  intervals** (`swimLaps`) for every reader — Activities, Coach, the chart — never COROS's
  generic list, which is the lengths with the rests among them; open water keeps its watch laps.
- **One figure, one definition**: SWOLF is `sessionSwolf` (counted lengths, drills out) on the
  row and the page; pace is over the swimming (`swimmingPace`, rests out once read), the
  lengths chart's pace line too. Until the summaries are read (`settled` from
  `useActivityDetailSummariesState`) the hero and panels say they are reading, never "none".
- **Read honestly**: SWOLF only within one pool length and on freestyle (a 50 m length has a
  turn fewer); the stroke mix across pools shows distance per stroke and stroke rate, a swim's
  page adds SWOLF and strokes a length. Best efforts are freestyle lengths in a row inside one
  interval with no rest; CSS = (400 − 200) / (T400 − T200) over 12 weeks, and nothing when
  the 400 was no slower a metre than the 200. No HR intensity panel or load ratio (heart rate
  runs lower in water and a wrist reads it roughly).
- Swims (300, 301) have their own sport colour group, **Swim** (`swim`, `--sport-swim`); open
  water is mixed off it and the strokes are `--swim-*`.
- Sets are intervals in a row of one distance, one stroke and about one pace (6% rep to rep:
  a descending set stays one, an easy warm-up hundred does not join the hard set after it).
- `npm run test:swim-metrics`, `test:swimming-renderer`.

## Climbing (`src/climbing/`, `electron/climbDetail.ts`, `electron/climbGrades.ts`)

Indoor climb (800), bouldering (801), outdoor climb (802), multi-pitch (10003). A climber reads
**grades and how a climb went**, not distance: climbs (a route or a problem, sent or not), the
hardest send, the share sent, a grade pyramid, the grade week by week. No HR intensity panel or
load ratio.
- **COROS's climbing fields and tables are its web app's** (training.coros.com, read
  2026-11-26; no account here has a climb, nothing is probed live). A climb is a lap; `mode` 3
  is a rest. 802 and 10003 come in stages (`sportStage` / `mutliPitchStage`: 0 approach, 1
  climb, 2 descent) and their laps are pitches gathered by `routeIndex`. `style`: 0 redpoint,
  1 onsight, 2 flash, 3 attempt, 5 repeat, 255 not marked; every one but the last two is a send.
- **A grade is `gradingSystem` + `hardestGrade`, an index into COROS's list for that scale**
  (`climbGrades.ts`, copied from the web app). **One sport, one ladder**: an indoor route reads
  the rope scales, a boulder V and Font, outdoor and multi-pitch the outdoor list, whose rope
  ladder is two steps higher (`OUTDOOR_LADDER_OFFSET`); a grade from the other family's scale is
  ungraded. **Aid, ice and mixed are named, never ranked** (`recordedGradeName`): on COROS's
  ladder an A3 pitch would read 5.12b. Each grade's `commonGrade` is COROS's own
  conversion: **every grade is converted onto the scale chosen in COROS's climb settings**
  (`climbConfig`, read as `WorkoutEditorContext.climbSettings`), else the scale most climbs used,
  else YDS / V; Personal Records names its marks the same way once the page has read the settings.
  **A route and a boulder are never on one figure**: every grade figure is said per family
  (`ClimbFamily`). "N weeks" are calendar weeks from a Monday (`recordsWithin`), as everywhere.
- `parseClimbDetail` → `detail.climb`; `climbSummaryOf` → `training_activity_summaries.climb`
  (`CLIMB_SUMMARY_VERSION`), swept by the Climbing screen (`requireClimb`) and the Hall's
  backfill. A climb session with no climbing laps still gets a summary (no climbs), so it is
  not read again and again. Climbs and climbing time wait for summaries (`settled`); sessions
  and their time come off the list. **A week not read is left out of an average, never a
  zero**, and the screen reads the weeks its four-week average reaches back past the first
  column (Overview its chart's five weeks).
- The list sorted by Hardest keeps routes and boulders apart (routes first). A session's page
  shares as an image (`ShareSport` `climb`, the HR chart). Climbing is a Timeline sport
  (`recordsSportOf`: a first climb is a milestone).
- `npm run test:climb-metrics`, `test:climbing-renderer` (the screen, a session, Overview's
  section).

## Sample sessions for screenshots

`dev:sample-rides`, `dev:sample-hikes`, `dev:sample-trail-runs`, `dev:sample-swims`,
`dev:sample-climbs` (`electron/sampleRides.ts`, `sampleHikes.ts`, `sampleTrailRuns.ts`,
`sampleSwims.ts`, `sampleClimbs.ts`, shared `sampleActivityKit.ts`) simulate sessions — the
first three on real routes (committed, regenerated by `*:fetch`), the swims as COROS-shaped pool
payloads read back through `parseSwimDetail` plus Hồ Tây loops, the climbs as COROS-shaped lap
payloads read back through `parseClimbDetail` (every kind, a trip graded in YDS, multi-pitch
routes, unmarked warm-ups) — seeded and dated back from today. Each is also a switch
in the development bar's Sample menu. **They are added at the window's door only** — the
list, detail, raw and summaries handlers in `main.ts` — and reach no store, sweep, Coach tool
or watcher. Rides scale to the account's FTP (`setSampleRiderFtp`). `test:sample-rides`,
`test:sample-hikes`, `test:sample-trail-runs`, `test:sample-swims`, `test:sample-climbs`.
