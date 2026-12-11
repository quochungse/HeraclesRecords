# macOS widgets

Fourteen WidgetKit widgets, each a screen's own reading: **Readiness** (S, M: recovery and last
night), **Sleep** (M), **Coming up** (S, M, L), **This week** (M, L: Overview's week in time,
the training status, the load figures), **Training** and **Running**, **Strength**,
**Cycling**, **Swimming** (S, M, L: Activities' totals over the last 30 or 365 days, every sport
or one, the stretch its setting), **Latest session** (M, L: route, figures, a zone bar with no
minutes, training effect), **Labours** (M, L), **Latest milestone** (S), and Personal's
**Running fitness** and **Running engine** (S, M, L). Built only by `npm run build:mac-widget`
and the `mac-widget-probe.yml` workflow; ordinary builds and releases carry no widget:
`scripts/after-pack.cjs` embeds it only when `dist-widget/` exists. A self-signed app with no
Apple Team ID carries a widget (verified on macOS 15.7).

## The widget only lays out what the app hands it

The extension is sandboxed and cannot read the database or reach COROS. The renderer builds a
snapshot (`src/widget/macWidgetSnapshot.ts`, shape in `electron/macWidgetSnapshot.ts`, decoded
by `Widget/Snapshot.swift` — a field goes in all three) **from what Overview already holds, with
Overview's own models and words**: `todayItems`/`nextDays`/`weekAhead`, the Calendar's step
reading, the chosen load and unit system, a figure's mark, the app's language. The widget does no
sums of its own but these two:
- **Anything read "as of today" is handed a week of days**, each read as that day
  (`MAC_WIDGET_DAYS`): Coming up; This week, whose plans are hatched from that day on (an undone
  plan drops off its day) and which is the next week on a Monday; Training's rolling days,
  which end on the day read (today included) and lose a day at the far end each midnight; and
  Running engine, whose last step is "N days ago".
  Every timeline has an entry at each midnight, so "Today" turns over without the app.
- **Recovery runs on by the widget's clock.** COROS's dashboard is read afresh on every load, so
  the moment it arrives is the reading's time (`dashboardReadAt`); `fullAt` is that plus COROS's
  `fullRecoveryHours`. The widget draws a straight line from the reading to 100% at `fullAt`,
  marks the figure "≈" once it has moved, takes the band's word from COROS's bands (found from
  `recoveryTone`, not restated), counts down to `fullAt` (`Text(timerInterval:)`) and has an entry
  every quarter hour while it runs. **The straight line is an assumption**, not COROS's curve; a
  reading from an earlier day carries its date.

What else the snapshot keeps to:
- **A step bar is drawn in time** (`planSteps`): a distance step at its sport's
  `weighingSpeed` (`workoutFigures.ts`), a step with no length the others' average. Mixed km and
  minutes at equal widths read as one long step.
- **A Training widget's stretch of days is its setting** ("Edit Widget": 30 or 365 days,
  `TrainingConfiguration.swift`). Every sport and each of the four sports is its own kind
  (`HeraclesTraining`, `…Run`, `…Strength`, `…Bike`, `…Swim`) over the one intent; a `Widget` is
  made with a bare `init()`, so the five are five types over `trainingConfiguration`. The system
  reads the setting from App Intents metadata, which only Xcode's `appintentsmetadataprocessor`
  writes — the Command Line Tools have none, and a widget built without it offers no setting.
  The setting's words are fixed in Swift, as the English messages, and translated by the
  extension's `Localizable.strings` (`scripts/mac-widget-strings.mjs`, from the app's own
  messages): **they follow the system's language, not the app's**. `test:mac-widget-snapshot`
  holds the Swift literals to those messages.
- **One sport is added up as Activities adds it**, filtered by `sportColorCategory` (the same
  sessions as its own screen's); **its average is its screen's own** — Running's pace over all its
  time, Cycling's speed over the time that recorded distance, Swimming's pace over the swimming
  (summaries) — and a swim's distance is in metres or yards. Its days are columns: one a day over
  30 days, one a week over 365. Every sport has the sports' shares instead.
- **Running fitness and Running engine are Personal's cards** (`runningFitness.ts`,
  `vo2Readings`, `VO2_LEVEL_NAMES`, `plateauStrength`), VO2 max rated for the age and sex
  of COROS's profile (`athlete`). Running engine is absent until COROS's days are read, an empty
  list when they hold no VO2 max.
- **The Hall reaches the widget only once it has settled, never its samples** (`hall`). The
  latest session's detail (route ≤ `ROUTE_POINTS`, zones, training effect) is read once per
  activity by the publisher; until then its stored zone seconds stand in.
- **The labels are keyed by name** (`Labels`, `@dynamicMemberLookup`) with an English
  fallback for each, so a file from an older app still decodes; `test:mac-widget-snapshot` holds
  the fallback's names to `MacWidgetLabels`'.

`MacWidgetPublisher` sends a snapshot only once COROS has been read (`macWidgetReadSettled`: an
empty list while loading, or after a failed read, is not an empty account), when anything it
reads changes, the day turns over, or the window comes to the front; main writes it only when it
changed. Signed out, the widget says to connect COROS. **Signed in, a reading that is absent is
none** (no session, the Hall settled with no milestone, no score, no VO2 max): the widget says so
in the app's words (`NoneYet`), never "open the app". The gallery's names and descriptions come
from the snapshot, in the app's language (English until one is written).

## Building and looking

- **Built with `swiftc`, no Xcode project.** `Widget/*.swift` becomes
  `Contents/PlugIns/HeraclesWidget.appex` (bundle id `app.heraclesrecords.widget`, prefixed by
  the app's, macOS 14+); its Resources hold the pictures it draws as PNG
  (`scripts/mac-widget-assets.sh`): the laurel of `src/assets/share/wreath.webp` — the icon's
  black tile is a black square on a light widget — and each labour's emblem, lit per stage as
  `recordsNotices.css` lights it; and a `.lproj` per language for Training's setting.
  `WidgetCenterBridge.swift` and `widget_center_addon.c` become
  `Contents/Resources/heracles-widget.node`, a Node-API addon built against Node's own headers.
  A long SwiftUI expression fails to type-check in time: keep views small.
- **`npm run mac-widget:preview -- [snapshot.json] [folder] [ISO date]`** draws every widget, dark
  and light, into PNG pages with the widget's own views (`Preview/RenderPreviews.swift`) — no
  packaging or signing. Pages 1–5 are every widget at every size at the date given (a Training
  widget at each stretch its setting offers); page 6 is some of them moved on by their own
  timeline (recovery four hours on, the next morning at 8:00).
  The harness skips `HeraclesWidgets.swift`, so only `build:mac-widget` checks the
  registrations. It defaults to the newer of the snapshot the app last wrote and the one a
  development build writes on every publish to `<userData>/widget-preview.json` (it carries no
  widget, so it keeps publishing for that file) — `npm run dev` on your own profile, then this, is
  the real data drawn. The countdown in a sheet runs from the real clock, not the date given.
- **The extension enters at `_NSExtensionMain`** (`-e _NSExtensionMain`, as Xcode links one and
  as Apple's widgets are). Entered at the Swift `main`, it exits 0 the moment chronod launches it.
- **The extension and the addon are signed in `afterPack`**, the extension sandboxed
  (`widget.entitlements`). electron-builder skips everything under `Contents/PlugIns`, and
  `@electron/osx-sign` never signs an `.appex` bundle. The addon is signed so the bundle holds
  no unsigned code (`lipo` leaves its x86_64 slice unsigned) when osx-sign reaches the app's main
  executable, which it may do first: an unsigned helper in `Contents/MacOS` made codesign refuse it.
- **chronod never caches this widget's descriptors** ("purging instead because we shouldn't cache
  it" on registration is not a refusal): it launches the extension for them when the gallery
  opens. An app LaunchServices marks `launch-disabled` (a copy in a build folder or on a disk
  image, one never opened) offers none — open the app once.

## The app's side (`electron/macWidget.ts`)

- **Data goes into the extension's own container.** Without a team there is no App Group, so the
  app writes `~/Library/Containers/app.heraclesrecords.widget/Data/heracles-widget.json`, the
  widget's home inside its sandbox. The app never creates that container; the system does when
  the widget is first added (until then a publish is `no-container`, and the next one writes).
- **A redraw is asked from the main process** (`macWidget:publish`). `WidgetCenter` is
  Swift-only, so the addon is loaded with `process.dlopen` (the app's
  `disable-library-validation` lets it load). Only the bundle's own executable may ask: from a
  helper binary in `Contents/MacOS` chronod logs "Resolved bundle path does not match
  executable" and answers `ChronoCoreErrorDomain` 10 (reload) and 27 (configurations). Without
  a redraw WidgetKit reads the file again every six hours.
- `<userData>/widget.log` holds what each write did and what WidgetKit said of the app's widgets
  (`reload ok: widgets=…`, `refused`, `failed`); EPERM on the write is macOS's
  data-from-other-apps protection. `npm run test:mac-widget`, `npm run test:mac-widget-snapshot`.
