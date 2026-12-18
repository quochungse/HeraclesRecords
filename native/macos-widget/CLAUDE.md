# macOS widgets

Nine WidgetKit widgets, each a screen's own reading: **Readiness** (S, M: recovery and last
night), **Sleep** (M), **Coming up** (S, M, L: the large one also the next session's figures
and steps where they fit, and the week ahead as marks), **This week** (M, L: Overview's week in
time, the training status, the load figures), **Training** (S, M, L: Activities' totals over the
last 7, 30 or 365 days, every sport or one; sport, stretch and focus its settings; Strength's
medium and large add a body chart of the muscles worked, the large its most worked muscles beside
it — no other sport draws a picture there), **Latest session** (M, L: its route on a map or a
strength session's body chart, figures, a zone bar with no minutes — a strength session's sets by
upper body, lower body and core instead — training effect; a strength session's large also its
movements; of any sport or the one its setting names), **Labours**
(M, L), and Personal's **Running fitness** and **VO2 max** (S, M; Personal's Running engine card,
named for its figure — `widget.runningEngine.title` — its kind still `HeraclesRunningEngine`, so a
placed one stays). A kind or size taken out disappears from the desktop with it. **Every Mac
build in CI and every release carries it**: `build.yml`, `release.yml` and `mac-widget-probe.yml`
run `npm run build:mac-widget` before packaging, and `scripts/check-mac-widget.sh` fails the job
when an app lacks the widget, its settings or an architecture. `scripts/after-pack.cjs` embeds it
only when `dist-widget/` exists, so a local build without that step carries none. A
self-signed app with no Apple Team ID carries a widget (verified on macOS 15.7); on an older
macOS the system ignores it (macOS 14+) and the app never loads the addon, as no container exists.

## The widget only lays out what the app hands it

The extension is sandboxed and cannot read the database or reach COROS (its one use of the
network is Apple's map tiles, below; the one folder it reads outside is the app's `widget/`).
The renderer builds a snapshot (`src/widget/macWidgetSnapshot.ts`, shape in `electron/macWidgetSnapshot.ts`, decoded
by `Widget/Snapshot.swift` — a field goes in all three) **from what Overview already holds, with
Overview's own models and words**: `todayItems`/`nextDays`/`weekAhead`, the Calendar's step
reading, the chosen load and unit system, a figure's mark, the app's language. The widget does no
sums of its own but these two:
- **Anything read "as of today" is handed a week of days**, each read as that day
  (`MAC_WIDGET_DAYS`): Coming up; This week, whose plans are hatched from that day on (an undone
  plan drops off its day) and which is the next week on a Monday; Training's rolling days,
  which end on the day read (today included) and lose a day at the far end each midnight; and
  VO2 max, whose last step is "N days ago".
  Every timeline has an entry at each midnight, so "Today" turns over without the app.
- **Recovery runs on by the widget's clock.** COROS's dashboard is read afresh on every load, so
  the moment it arrives is the reading's time (`dashboardReadAt`); `fullAt` is that plus COROS's
  `fullRecoveryHours`. The widget draws a straight line from the reading to 100% at `fullAt`,
  takes the band's word from COROS's bands (found from `recoveryTone`, not restated) and has an
  entry every quarter hour while it runs. Neither a countdown to `fullAt` nor a "≈" on the moved
  figure is shown (by decision). **The straight line is an assumption**, not COROS's curve; a
  reading from an earlier day carries its date.

What else the snapshot keeps to:
- **A step bar is drawn in time** (`planSteps`): a distance step at its sport's
  `weighingSpeed` (`workoutFigures.ts`), a step with no length the others' average. Mixed km and
  minutes at equal widths read as one long step.
- **Settings are chosen with "Edit Widget"** (`WidgetSettings.swift`, App Intents):
  **Training** (`HeraclesTraining`, `TrainingIntent`) — Sport (every sport or Running, Strength,
  Cycling, Swimming), Period (7, 30, 365 days), Focus (Automatic, Time, Distance, Sessions, Load,
  Ascent); **Latest session** (`HeraclesLastSession`, `LastSessionIntent`) — Sport. The snapshot
  carries every reading a setting may ask for (every stretch of every sport; `lastSessions`, the
  newest of each sport), so a setting changes only what the widget picks. The other widgets read
  one thing each and have none.
  - **The system reads the settings from App Intents metadata** (`Metadata.appintents` in the
    extension's Resources), **of the copy of the app LaunchServices prefers**: chronod looks the
    intents up under the app's bundle id (`app.heraclesrecords:TrainingIntent`), so a test build
    run beside an installed copy without a widget (`/Applications` wins) gets "Empty result",
    `hasDefaultIntent: NO` — the configurable widgets draw nothing and offer no "Edit Widget".
    Test a widget build as the only copy (`lsregister -u` the other, or install it).
    `build-mac-widget.sh` writes the metadata as Xcode does: `swiftc -wmo` emits the module's
    const values (`-emit-const-values-path`, Xcode's protocol list in
    `-const-gather-protocols-file`), then `appintentsmetadataprocessor` reads them. The Command
    Line Tools have no such tool: the build warns, and the widgets offer no setting (each reads
    its defaults). The build fails if an intent is missing from the metadata.
  - **Each setting is a plain `String?` parameter with a `DynamicOptionsProvider`**, never an
    `AppEnum` or `AppEntity`. Those are decoded by asking linkd, which refuses an app with no
    Team ID ("Unable to get teamId from app.heraclesrecords.widget"): every choice then arrives
    nil and the widget never changes after "Edit Widget". A string decodes in the extension. The
    stored value is a case's raw value (`SettingCase.chosen`, its fallback for anything else),
    so a case keeps its raw value for good. Its snapshot name (`WidgetSport.key`) lives beside the
    views, because the settings file holds nothing but the words.
  - **Testing a build: unregister every other copy first, every time** (`lsregister -u
    "/Applications/Heracles Records.app"`, then `lsregister -f -R -trusted` the test build):
    macOS registers the installed copy again on its own, and the settings then come from it.
  - The words are fixed in Swift, as English messages, and translated by the extension's
    `Localizable.strings` (`scripts/mac-widget-strings.mjs`, from the app's own messages, a
    sport's or a figure's name being its screen's): **they follow the system's language, not the
    app's**. `test:mac-widget-snapshot` holds the Swift literals to those messages, each text one
    message, said in every language.
- **Training's focus** is the figure it leads with, draws one sport's columns in and weighs the
  sports' shares and rows by (`amounts`). Automatic is the time, or the distance for a sport that
  covers ground and recorded some; a figure the sport cannot have (distance in strength, ascent
  in strength or swimming) falls back to Automatic; one it has none of in the stretch is "–".
- **One sport is added up as Activities adds it**, filtered by `sportColorCategory` (the same
  sessions as its own screen's); **its average is its screen's own** — Running's pace over all its
  time, Cycling's speed over the time that recorded distance, Swimming's pace over the swimming
  (summaries) — and a swim's distance is in metres or yards. Its days are columns in every figure
  it holds: one a day over 30 days, one a week over 365; **a week has none** (seven columns say
  less than its figures, which take their room — two more on the medium, larger on the large). **A column is a height, not an
  amount**: one base-36 digit of its figure's tallest (`COLUMN_TOP`), since a year of columns, on
  each of a week of days, in five figures for four sports, is most of a snapshot. Every sport has
  the sports' shares instead.
- **Coming up's large widget fits what it can** (`ViewThatFits`): today's card, the next sessions
  — the first with its figures and steps (`later[0]` carries them, as today's lead does) while
  there is room — and the week ahead (`days`: this day and the six after, each session a mark)
  always at its foot. `later` holds up to five rows for it.
- **Running fitness and Running engine are Personal's cards** (`runningFitness.ts`,
  `vo2Readings`, `VO2_LEVEL_NAMES`, `plateauStrength`), VO2 max rated for the age and sex
  of COROS's profile (`athlete`). `runningEngine` (VO2 max) is absent until COROS's days are read, an empty
  list when they hold no VO2 max.
- **The Hall reaches the widget only once it has settled, never its samples** (`hall`). The
  latest sessions' details (`track`: ≤ `ROUTE_POINTS` of the route, polyline-encoded; zones,
  training effect) — the newest of any sport and of each of the four,
  `macWidgetLatestActivities` — are read once per activity by the publisher; until then their
  stored zone seconds stand in.
- **Last night is drawn as Overview draws it** (`night`): its stages two minutes a letter, the
  shallower of each two (`src/sleep/nightTicks.ts`, the rule Overview's `SleepClock` uses), read
  by the publisher from the Sleep screen's cache once a widget is placed, and again with every
  new reading and on focus (a night read half-synced must not stay). Sleep's face
  (`SleepFace`) and Readiness's row (`SleepSkyline`) draw them; until they are read the face
  draws the record's window in plain ticks and Readiness the stages' shares.
- **Only one session is drawn on a map**: Latest session's route (`track`, `src/widget/polyline.ts`).
  A stretch of Training has no map: a year of routes would mean reading every session's detail.
- **The body chart is the Strength screen's heat** (`macWidgetStrength.ts`, imported only when
  there is strength, and read only once a widget is placed — `placed` — since it reads COROS):
  sets per muscle over the stretch or the session, through `heatLevel`, from the source the
  Strength screen chose (read when a widget is first placed and when a strength session is added,
  so a changed source shows from the next of those). The figure is the app's own art (`bodyShapes.ts`), written to `Body.json`
  by `scripts/mac-widget-body.mjs` (arcs made curves, so Swift reads M/L/C/Q/Z only). **Every
  muscle is drawn, on each side the art draws it** (`SLUG_MUSCLE`, unlike a Strength row's one side
  per muscle): grey until worked, then `strength.css`'s ramp. The figure's well is as wide as its
  two sides stand (`BodyFigure`'s aspect), so a frame never leaves it empty beside them.
- **A strength session has no time in zones**, as its pane has none (by decision): `regions` stands
  there, the sets credited to the body chart's muscles added up by `MuscleRegion` (upper, lower,
  core), in whole percents that add up to 100. A session COROS kept only as Full Body has none,
  though its chart is lit faintly all over.
- **The large Strength widgets say what the chart cannot**, worded in the app by the same reader
  (`exercises`, `worked`): a session's movements in the session table's own words
  (`formatExerciseFacts`, `formatTopSet` — one wording for both, so they cannot drift) and a
  stretch's most worked muscles by sets, rounded as the muscle panel rounds them (`roundSets`),
  each its colour on the ramp. A list shows as many rows as its room holds (`FittedList`).
- **The map under Latest session's route is Apple Maps' muted streets** (`MapBackdrop.swift`): `MKMapSnapshotter`
  draws it while a timeline is made — the extension's `network.client` entitlement — dark and
  light, sized for the family, kept in the extension's caches (`heracles-widget-maps`, the newest
  48), with ten seconds before the route is drawn on the plain well instead. Routes are placed in
  MapKit's own projection (`MKMapPoint`, `MapFrame`), so a line lies on its street. The app's own
  base maps (OpenFreeMap through MapLibre) need a window; the extension has none.
- **A snapshot is capped at `MAC_WIDGET_MAX_BYTES` (384 KB)**; the heavy account in
  `test:mac-widget-snapshot` (about 140 KB) must stay under half.
- **The labels are keyed by name** (`Labels`, `@dynamicMemberLookup`) with an English
  fallback for each, so a file from an older app still decodes; `test:mac-widget-snapshot` holds
  the fallback's names to `MacWidgetLabels`'.

`MacWidgetPublisher` sends a snapshot only once COROS has been read (`macWidgetReadSettled`: an
empty list while loading, or after a failed read, is not an empty account), when anything it
reads changes, the day turns over, or the window comes to the front; main writes it only when it
changed. Signed out, the widget says to connect COROS. **Signed in, a reading that is absent is
none** (no session, no score, no VO2 max): the widget says so
in the app's words (`NoneYet`), never "open the app". The gallery's names and descriptions come
from the snapshot, in the app's language (English until one is written).

## Building and looking

- **Built with `swiftc`, no Xcode project.** `Widget/*.swift` becomes
  `Contents/PlugIns/HeraclesWidget.appex` (bundle id `app.heraclesrecords.widget`, prefixed by
  the app's, macOS 14+); its Resources hold the pictures it draws as PNG
  (`scripts/mac-widget-assets.sh`, which also writes `Body.json`): the laurel of `src/assets/share/wreath.webp` — the icon's
  black tile is a black square on a light widget — and each labour's emblem, lit per stage as
  `recordsNotices.css` lights it; `Metadata.appintents`, the settings; and a `.lproj` per
  language for the settings' words.
  `WidgetCenterBridge.swift` and `widget_center_addon.c` become
  `Contents/Resources/heracles-widget.node`, a Node-API addon built against Node's own headers.
  A long SwiftUI expression fails to type-check in time: keep views small.
- **`npm run mac-widget:preview -- [snapshot.json] [folder] [ISO date]`** draws every widget, dark
  and light, into PNG pages with the widget's own views (`Preview/RenderPreviews.swift`) — no
  packaging or signing. Pages 1–6 are every widget at every size at the date given (Training and
  Latest session at a spread of their settings, Latest session's maps drawn as its timeline draws
  them — so it needs the network); page 7 is some of them moved on by their own timeline (recovery four
  hours on, the next morning at 8:00).
  The harness skips `HeraclesWidgets.swift`, so only `build:mac-widget` checks the
  registrations. It defaults to the newer of the snapshot the app last wrote and the one a
  development build writes on every publish to `<userData>/widget-preview.json` (it carries no
  widget, so it keeps publishing for that file) — `npm run dev` on your own profile, then this, is
  the real data drawn.
- **The extension enters at `_NSExtensionMain`** (`-e _NSExtensionMain`, as Xcode links one and
  as Apple's widgets are). Entered at the Swift `main`, it exits 0 the moment chronod launches it.
- **The extension and the addon are signed in `afterPack`**, the extension sandboxed
  (`widget.entitlements`), with the identity the app is signed with (`HERACLES_MAC_SIGN_IDENTITY`,
  which `release.yml` sets for the self-signed and Developer ID builds; ad-hoc without it). electron-builder skips everything under `Contents/PlugIns`, and
  `@electron/osx-sign` never signs an `.appex` bundle. The addon is signed so the bundle holds
  no unsigned code (`lipo` leaves its x86_64 slice unsigned) when osx-sign reaches the app's main
  executable, which it may do first: an unsigned helper in `Contents/MacOS` made codesign refuse it.
- **chronod never caches this widget's descriptors** ("purging instead because we shouldn't cache
  it" on registration is not a refusal): it launches the extension for them when the gallery
  opens. An app LaunchServices marks `launch-disabled` (a copy in a build folder or on a disk
  image, one never opened) offers none — open the app once.

## The app's side (`electron/macWidget.ts`)

- **The snapshot is written in the app's own folder, `<userData>/widget/heracles-widget.json`**,
  which the sandboxed widget reads through a read-only `temporary-exception` in
  `widget.entitlements` (no Team ID, so no App Group). The folder is spelled in three places —
  `MAC_WIDGET_SNAPSHOT_DIR`, the entitlement, `SnapshotStore.path` — and a widget that may not
  read it shows no data without a word; `test:mac-widget` holds them together, and
  `check-mac-widget.sh` looks for the entitlement in a packaged app. `NSHomeDirectory()` is the
  container in the extension, so the athlete's home comes from `getpwuid`. Until that file exists
  the widget draws the one 1.6.4 left in its container, and deletes it once it has read the new
  one: an update needs nothing of the athlete but the app's own restart.
- **Never write into the widget's container** (`~/Library/Containers/app.heraclesrecords.widget`).
  macOS lets the app write only until the widget's process next starts, a restart of the Mac at
  the latest: secinitd then records the container's owner as the widget alone (`signer:none`
  without a Team ID, which ties no app to it) and every later write is EPERM, with no prompt,
  while the widget keeps its last snapshot. A test that writes once and passes proves nothing.
  The app only asks whether the container exists: the system makes it when a widget is first
  added (until then a publish is `no-container`), and it stays once the widget is gone.
- **A redraw is asked from the main process** (`macWidget:publish`). `WidgetCenter` is
  Swift-only, so the addon is loaded with `process.dlopen` (the app's
  `disable-library-validation` lets it load). Only the bundle's own executable may ask: from a
  helper binary in `Contents/MacOS` chronod logs "Resolved bundle path does not match
  executable" and answers `ChronoCoreErrorDomain` 10 (reload) and 27 (configurations). Without
  a redraw WidgetKit reads the file again every six hours.
- `<userData>/widget.log` holds what each write did and what WidgetKit said of the app's widgets
  (`reload ok: widgets=…`, `refused`, `failed`). `npm run test:mac-widget`, `npm run test:mac-widget-snapshot`.
