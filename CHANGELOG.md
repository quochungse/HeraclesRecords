# Changelog

All notable changes to Heracles Records are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### What's new
- **Compare two runs** - a run's page has a Compare button. Pick another run, with the ones most like it suggested first, and read the two side by side: their figures and the difference, one reading of both through the run, and time in heart rate zones. When both are repeat sessions of the same rep, each rep is set against its counterpart and the chart lines the two up rep by rep. Mentor can be asked about both at once.
- **Mentor compares runs side by side** - when it sets one run against others, it reads their figures and the differences, every rep beside its counterpart and time in zones in one go. After a repeat session, its debrief looks back at your runs on the same rep instead of any run of about the same length.
- **One sign-in for COROS and its sleep data** - after you sign in to COROS, the page that connects COROS MCP (sleep, HRV, stress and heart rate) opens by itself with your email and password filled in. Accept COROS's terms, press its button and both are connected. Close the page to skip it; the password is never saved.
- The buttons at the top of a session's page are small round icons now, so more of the map shows. Point at one and it opens out into its name.

### Changed
- Signing out of COROS disconnects COROS MCP too, so nothing of the account stays connected.

### Fixed
- Signing in with another COROS account no longer shows the previous account's sleep, stress and heart rate beside the new one's sessions.
- COROS's authorization page opens once it has loaded, tall enough to show its button, and says so when it cannot load.
- A failed sign-in, refresh or export gives its reason without the technical text in front of it.

## [1.6.6] - 2026-12-18

Sleep shows each night's stages, Heart rate draws the whole day a minute at a time, and Stress level and Heart rate load new days again.

### What's new
- **Heart rate through the day** - the Heart rate screen draws the chosen day's heart rate a minute at a time, with the sleep and sessions behind it and your resting heart rate through it, as Stress level draws stress. Pointing at the day draws a line down to the reading, on Stress level too.
- **Sleep stages** - the Sleep screen draws each night's stages as COROS recorded them, awake, REM, light and deep in order, each named beside its lane with its total, over your heart rate a minute at a time and your HRV on one clock. Point at either and a line crosses both at that moment, with the stage you were in, or the heart rate and HRV nearest it. Under the night: when you fell asleep, how long deep sleep took to come and its longest stretch, the REM periods, the wake-ups and efficiency. Each night in the list shows its own stages in order. Older nights have them too.
- **Last night on a clock face** - the Overview's Sleep column draws last night round a watch face, from falling asleep to waking, a tick every two minutes in its stage's colour, longer the deeper you slept. The score, time asleep and bedtime sit in the middle; point at the face to read the stage at that moment. The Mac's Sleep widget draws the same face, and the Readiness widget draws the night as a strip of its stages.
- **Heart rate after the stop** - a run, ride or hike, and any session in Activities, shows where your heart rate stood when you stopped, one and two minutes later, and how far it fell. The gear linked to the session in COROS (your shoes, say) is listed with the conditions.
- Mentor can read a day's heart rate hour by hour, a night's stages, COROS's recovery % day by day, and a session's heart rate after the stop, gear and watch.

### Fixed
- Stress level and Heart rate load new days again. COROS MCP changed on 17 December and dropped the three tools they read, so both screens showed only what was already on the computer.
- Stress level and Heart rate no longer empty the days they already had when COROS answers a read with an error instead of figures.
- Mentor can no longer reach the new tools COROS added that write to your account (logging your weight, uploading an activity, sending COROS feedback). Changes to COROS still go through a draft you apply.
- In Mentor, Alt+Enter (Option+Enter on a Mac) starts a new line, as Shift+Enter does, instead of sending.

## [1.6.5] - 2026-12-16

The Mac's widgets keep up with the app again, and a strength session shows where its sets went.

### Changed
- The Latest session widget shows a strength session's muscle distribution, in shares of upper body, lower body and core, where it showed time in heart rate zones.
- The Readiness widget no longer counts down to full recovery, and its percentage reads without "≈"; the ring still moves on as you recover.
- A workout's description and a step's note can be longer: up to 500 bytes, from 200 (an accented letter takes two or three).

### Fixed
- The Mac's widgets keep up with the app. They stopped changing after the Mac was restarted, and showed what they last had. Updating the app is enough: widgets already on the desktop catch up by themselves.
- Mentor writes a workout's notes with their accents and diacritics, in Vietnamese for one, instead of leaving them out.

## [1.6.4] - 2026-12-13

Heracles Records comes to the Mac desktop, in nine widgets.

### What's new
- **Widgets on the Mac** - nine widgets for the desktop and Notification Centre, on macOS 14 or later: Readiness, Sleep, Coming up, This week, Training, Latest session, Labours, Running fitness and VO2 max. Training adds up the last 7, 30 or 365 days of every sport or of one, and Latest session shows your newest session of any sport or of the one you choose, with its route on a map or, for strength, the muscles it worked; choose with Edit Widget. They show what the app last read from COROS and change when it reads again.

## [1.6.3] - 2026-12-13

The sidebar marks what is new since you last looked, and a step's note is shown in full wherever the workout is.

### What's new
- **Dots for what is new** - a new session puts a dot on its sport's screen in the sidebar (on Activities when its sport has no screen there), a new personal record on Personal Records, and a new place on Where you've been. Opening the screen clears it, and opening Activities clears every session's.
- **A step's note, in full** - the Calendar, the plan reader, the Training Library and the workout view show each step's note under its figures. A strength exercise or HYROX station with a note of its own shows it in the COROS app too.

### Changed
- Every language reads as its own sports apps write it, not word for word from the English: shorter labels, plainer sentences, one word for one thing throughout.
- The sign-in screen names the app Heracles Records for COROS, with its new line: "From labour to legend."
- The watch shows only a step's name, so Mentor puts the one cue that matters during a step into the name, and adds a note to a movement it names in its own words.

### Fixed
- A COROS strength movement is named as COROS's own app names it: Decline Weighted Crunch no longer reads "Lower Oblique Load Roll" in the exercise picker, and a search for it finds it. The lying glute bridge counts in Heracles Training Load like a bridge instead of being left out as a stretch.
- What you have seen on the Timeline or the Twelve Labours on one computer is no longer still new on the other: the other computer clears it as soon as sync brings it, rather than at its next start, and closing the app right after looking no longer keeps it from going out.

## [1.6.2] - 2026-12-04

Each week on the Calendar opens its statistics, and an answer you gave Mentor can be changed.

### What's new
- **A week's statistics on the Calendar** - point at a week with a session and Ask Mentor and Statistics appear beside it. Statistics opens over the screen: load, time and distance against last week (a week under way against the same days of last week), the load against COROS's target, load by day and by sport, the plan session by session, the longest and biggest sessions, and Load Impact, Base Fitness, Load Ratio, resting heart rate and sleep HRV at the week's end. The week column beside the days is gone, and the days take its width.
- **Change an answer you gave Mentor** - a question Mentor asked has Change answer beside your answer while nothing has been asked after it. The card comes back with your answer marked; answer it again and Mentor's reply after it is replaced by one to the new answer.
- Mentor reads how long a strength session takes, set by set: each set at your own seconds a rep on that movement, from the sessions you recorded, with the rest after it. A strength draft now says how long it is, and a rest can be set against the set before it.

### Changed
- An auto analysis has no Role any more: what it should do goes in its playbook, and Mentor's tone is the Coach style you chose. A role you wrote before is kept, at the start of the playbook.
- The four starting points say in one sentence what the analysis is for. An analysis is already handed the session, the days before it and the conversation, and the longer checklists made a debrief stay quiet about a session that needed a word.
- A labour stage you reach no longer comes as a notice that closes itself: the Twelve Labours in the sidebar carries a dot until you open them, and the stage is marked New there. A labour completed is celebrated as the Labours open, and its emblem or name brings the celebration back.
- Ask Mentor on the Calendar asks which conversation to use before it leaves the Calendar, and Cancel keeps you there.

### Fixed
- An analysis that asks you something no longer tells you, in the same answer, that you have not replied.
- What Mentor writes after reading your data starts a new paragraph instead of running on from the sentence before.
- A long analysis headline in the run log ends at a word, with "…", instead of mid-word.
- A rest between two strength exercises is drawn as a rest, not as one more exercise with a bodyweight chip, and a session's exercises and sets count its lifts only.
- With Heracles Training Load chosen, Overview shows a strength session recorded since the app last ran in Heracles Training Load from the start, instead of COROS's figure for a moment.
- Mentor reads a step's length to the second: a 25 s hold no longer reads "0 min", nor a 45 s rest "1 min".

## [1.6.1] - 2026-11-27

Climbing gets a screen of its own, and the sidebar shows the sports you train.

### What's new
- **Climbing** - a new screen for indoor climbs, bouldering, outdoor climbs and multi-pitch, after Swimming in the sidebar. It shows this week in climbs, your hardest send and how much you sent over the last weeks, the onsight grade set in the COROS app, weekly volume by kind, a grade pyramid of what you sent first go, sent after working it or only tried, your grade over time, your time on the wall, and every session with a strip of its climbs. A session's page draws each climb where it fell in the session, by grade, time on the wall or height, with the heart rate below and the climbs one by one. Every grade is shown in the scale chosen in the COROS app's climb settings, converted through COROS's own table, and a route's grade is never set against a boulder's.
- **Climbing on Overview** - a section like the other sports' when you climbed in the last four weeks: climbs this week and over four weeks, the hardest send, the share sent and the grades you climbed most.
- Personal Records adds the hardest route and the hardest boulder you sent, the Timeline marks your first climb, and a climbing session has Create image like every other sport.

### Changed
- The sidebar shows a sport's screen once you have a session of that sport, rather than all six from the start. Strength stays while Hevy is connected. What you turn on or off under Settings → Navigation → Sport screens stays as you set it.
- The sidebar's History heading reads Logbook.

### Fixed
- Heart rate, Sleep and Stress level stay on screen while the app signs back in to COROS at start-up (after a sign-in on another computer), instead of showing the connect panel for a few seconds, and a day that is still loading says so instead of showing the figures from before.

## [1.6.0] - 2026-11-23

Heart rate and Stress level join Sleep under Health, and Overview stands on its own at the top of the sidebar.

### What's new
- **Heart rate** - a new screen under Health, the sidebar's new group with Sleep. A day shows its resting heart rate against the week before, its range, and where it sat - daily, during sleep and in each session - on one scale. Below: your daily heart rate over 4 weeks, 3 months or all of your history, and your exercise time in each of your own heart-rate zones. Both screens read COROS MCP, like Sleep.
- **Stress level** - a new screen under Health, after Sleep. A day opens on COROS's stress reading every five minutes over a line of the sleep and sessions it held, with its peak, its time at High and Relaxed, and one bar of the four levels that names each part when you point at it. Below: stress by day over 4 weeks, 3 months or all of your history. Today leads with its latest reading and states no average until it is over.

### Changed
- The sidebar opens with Overview on its own, then Health (Heart rate, Sleep and Stress level) where Today was. Plan, History and Your journey are unchanged.
- A figure a screen works out across your history, such as time in zones, a record or a session's highest heart rate, is read from the sessions already on this computer without a pause between them, so it fills in within seconds rather than a minute.

## [1.5.2] - 2026-11-23

Running Fitness and VO2 Max draw COROS's dial, Personal Records adds 3K and 15K, and a plan session you trained is counted as trained.

### What's new
- **Running Fitness and VO2 Max draw COROS's dial** - on the Personal screen, Running Fitness shows COROS's total on the half-circle dial its Training Hub draws, with the four abilities on bars cut at the same levels and the pace range COROS prints under each. VO2 Max takes the same dial and rates your value for your age and sex on The Cooper Institute's five ratings, Poor to Superior, instead of fixed bands that called 47 "Peak" for everyone. LTHR, max heart rate and threshold pace stay on the Thresholds card above.
- **Personal Records adds 3K and 15K** - the two metric records COROS keeps besides 1K, 5K, 10K, half and marathon, each with its history. Your runs are read again for them while the Hall of Records is open.
- **Update a Mentor plan and your calendar together** - a Mentor plan on your calendar offers Update plan & calendar, or Update plan only, as the Training Library's save asks. The sessions still ahead on your calendar follow from today; if the calendar cannot be updated, the plan stays saved and Mentor says so.

### Changed
- Mentor puts the recovery chart above an answer only when the answer is about recovery, not whenever it read your trends, and decides on every read of your zones whether the HR zones chart belongs with the answer.
- Long Mentor conversations roll their summary less often, so fewer turns wait for it.
- The VO2 Max dial tells a screen reader its value.

### Fixed
- Personal Records: the 12 weeks and the half year were the wrong way round.
- Training Library: a session trained on its day counts as done even when it went much harder than planned or its name was typed with a different space, and the activity COROS linked to a session is the one counted.
- Training Library: a plan whose run is over is listed under Done, once, with Mentor's mark, including a run COROS still calls running past its last day. Such a run no longer carries the calendar mark or reads On calendar, saving its plan no longer asks to update the calendar, and Mentor offers a plain Update.

## [1.5.1] - 2026-11-16

Mentor's Calendar changes say what they change, and its conversations cost fewer tokens.

### What's new
- **Mentor's Calendar changes card says what a proposal changes** - a line that updates or replaces a session states what it changes, and its dialog opens on Changes: the workout as it stood and the one Mentor would write, side by side, step against step. A revised proposal marks each line as new, changed or as before, and says what it left out.

### Changed
- Mentor's conversations cost fewer tokens: what Mentor has made no longer makes a provider re-read the whole conversation on every turn, and its workout drafts take about 1,200 tokens less a round.
- The 80/20 mark on Overview's intensity bars says what it is when you hover it.

### Fixed
- Mentor: a review of one session comes back with its chart.
- Overview: the week chart counts a strength session at Heracles Training Load once its sets are read, as the Strength block under it already did.

## [1.5.0] - 2026-11-13

Coach is now Mentor, and the Hall of Records is three screens of its own: Timeline, Personal Records and The Twelve Labours.

### What's new
- **Coach is now Mentor** - named for the counsellor of the Odyssey, with its own portrait on the rail, the Ask Mentor buttons and its answers. Your conversations and settings carry over.
- **The Hall of Records is three screens on the rail** - Timeline, Personal Records and The Twelve Labours, each under Your journey, instead of one screen with a switch. Personal Records left the Personal screen for a screen of its own.
- **The Twelve Labours read better on paper** - a labour's emblem stands on an ivory plate, its stages read apart, and the Apotheosis is a medal whose ring fills with the stages reached.
- **Lactate threshold heart rate can be edited** - with Lactate threshold chosen as the zone model, the Personal screen's Training card shows and edits LTHR in place of max and resting heart rate, and COROS rebuilds the zones on it.

### Changed
- **Mentor shows a chart only when the answer is about it** - a session read to set a pace, or your zones read to write a workout, no longer puts a chart above an answer about something else.
- Mentor reads how you rated a session on the watch, a training block by its weeks, and what it read for its last answer, so a follow-up question does not start from scratch.
- Mentor's answers lead with the verdict and its figures, and change your training only as far as your load and recovery allow.
- An activity analysis is handed the earlier sessions like it and what the calendar held that day.
- An analysis whose playbook asks for something every run (a review, a briefing, a plan) answers every run; it stays silent only when the playbook asks for what stands out and nothing does.

### Fixed
- Mentor: a turn that spent all its reads on data ends with an answer instead of nothing.
- Mentor: a table in an answer stays inside its bubble.
- An activity COROS briefly refuses to serve ("Service exceptions") is asked for again, instead of showing an error on the activity screens and in Mentor.
- Personal Records waits for COROS's records before saying a distance has none, and promises a history only while runs are still being read.

## [1.4.8] - 2026-11-11

A session's chart, route and laps point at one stretch, figures move when you change what they show, and running efficiency reads steadier.

### What's new
- **The chart, the map and the laps point at one stretch** - on a run, ride, hike or swim the route now stands beside the Performance chart (the map button in its corner shows or hides it). Move over the chart and a dot follows the route; move over the route and the chart follows. Drag on the chart, press a lap, or drag along the route to select a stretch: it lights up on all three, and the figures under the chart read that stretch alone, each against the whole session, with its own time in heart rate zones. A strip of laps above the chart selects one lap, or several with Shift. Zoom to selection is a button at the chart's head, and Escape lets the selection go.
- **A tidier Performance chart** - time in heart rate zones is one bar under the chart (hover a zone for its bounds, time and share) instead of a panel of its own; a settings button chooses which channel chips are shown; the distance axis is marked every kilometre or mile where that fits, and the choice of time or distance is remembered.
- **Route map** - the layer menu lists Route, Pace, Heart rate, Elevation and Heatmap directly, and no longer offers the Street and Topo base maps.
- **Figures move when you change what they show** - choose another period or filter and the figures roll up or down to their new values while a weekly chart zooms along its weeks; choose another measure (time, distance, load, sets) and the figures slide across while the bars change height in place. On Overview, Running, Cycling, Hiking, Swimming, Strength and Activities, and a session's time in zones. A change you did not make here, such as new data or units changed in Personal, just appears.
- **Running efficiency reads steadier** - the oxygen cost of your speed is now ACSM's running equation, the usual is read from steady running alone (55-80% of your heart rate reserve), and one scale onto your COROS VO₂max holds for the whole year, so a block of tempo or easy running no longer moves your usual and a run is not re-valued as the weeks roll. A run's own figure is read from its steady running too, so a tempo run is no longer above your usual for being a tempo run. The verdict (above, in line with or below your usual) is said in the chart's head, and hovering a run on the Running screen shows the run, the usual it is read against and the 7-day median. The Durability figure is gone: it depended too much on how long your usual runs were.
- **Strength supersets in the workout builder** - a repeat can now hold strength movements, one set of each a round, with the rest after each set.
- **Exercises Library** - a movement shows COROS's own description under its clip: starting position, action and tips.
- **Route replay has a speed** - the full map's Replay gets 0.25×, 0.5×, 1× and 2×, remembered like the map's other choices. The route behind a session's heading is drawn whole instead of replaying as the page opens.
- **Coach** - a plan card shows a strip for every week (the first four, then Show all), and a plan brief you no longer want can be discarded from its card.

### Changed
- **Calendar is month only** - the Week view showed nothing the month did not, and is gone.
- A strength step Coach named for its set ("Bench 60 kg 4x6-10") is shown as its movement with that name under it, and sets done under such a name count toward the movement's records and history again.

### Fixed
- Coach: a conversation continued on two computers no longer shows a question twice, or as "answering on another device" when it was asked here.
- Coach: a turn that stopped at a usage limit after drawing its charts or plan says so, with when the limit resets, instead of ending without a word.
- Coach: a tool error that a later read of the same thing made up for no longer stays under the answer.
- Coach: jumping to a question, a waiting entry or a plan's place in the conversation lands on it, however far up it is.
- Coach: a brief cannot be discarded while Coach is still writing in its conversation, and a conversation left with nothing but a discarded brief reads as empty.
- Coach: pressing a week on a plan card's overview brings that week into view at the end of a conversation too.
- Coach: a question copied into another editor keeps its line breaks, and a change card's view switch keeps its width beside a long workout name.
- Coach plans rest between strength exercises as the watch does (the rest after a step's last set), and reads the rest you took in a session.
- A strength movement written inside a repeat keeps its movement when saved to COROS.
- A strength workout with a repeat counts every round in its sets and its weight lifted, and the builder's time counts the rest after each set of a superset.
- Workout builder: a step turned into a repeat is saved as a new repeat instead of over the step it was.
- Performance chart: the laps above it are one stop for the Tab key, with the arrow keys between them, and a selection's two edges can be moved with the arrow keys (Shift for bigger steps). A zoom no longer carries over to the next session opened in Activities.
- Activities: on a session with a pause, a lap marks its own stretch of the chart instead of an earlier one.
- Running efficiency: better minutes are no longer drawn in the worse colour.
- Linux (.deb): an update waits for the system's package manager instead of failing while it is busy, and no longer asks for the password again and again on a desktop that cannot ask for it. An update the app cannot install itself now sends you to the download page on heraclesrecords.com, and one whose file could not be downloaded says so in your language with a button to that page.
- Overview: a training load heatmap card's date no longer runs over its first title.

## [1.4.7] - 2026-11-05

Make an image of any session to post, and planned figures that say how they are known.

### What's new
- **Create and Share image** - Create image on a run, ride, hike, swim or strength session, makes a picture of it to post.
- **Planned figures say how they are known** - a planned distance or time written in the steps is stated as it is, one worked out from a pace or a heart rate reads "≈7.80 km", and one short of a step COROS counts as nothing (a warm-up with no target, an open step, the time of a swim's lengths) reads "7.80+ km". A figure that would be mostly a guess is not stated at all, so a 200 m warm-up before two hours with no target no longer reads as 200 m. Overview, the Calendar, the Training Library, the workout builder and Coach mark them alike, and a week's or a plan's total is as certain as its least certain part.

### Fixed
- A workout not yet saved to COROS states what COROS will once it is: a step with no target, power or cadence counts as COROS counts it, so a Coach proposal no longer reads shorter than the same workout on the Calendar. A ride, a swim and a workout with an open step have their figures before they are saved too.
- A library workout counts each of its repeats.
- Reps and climbing cover no ground, so a HYROX session's stations no longer hide its distance of running.
- A Calendar card with no figure to show is blank instead of "--".
- Training load heatmap: today's card stays empty until you train, instead of reading Rest.

## [1.4.6] - 2026-11-03

Improve coach response and optimize token costs.

### What's new
- **Coach asks** - when how a session felt, what you ate or drank, pain or why a session was cut would change its answer, Coach asks instead of noting it as missing. Up to three questions come as one card: pick a choice or type your own answer under each, and send them together.
- **Coach costs less** - Claude Code and ChatGPT now read a conversation back from the prompt cache, so a follow-up no longer pays for the whole conversation again.

### Fixed
- A planned workout's distance and time are the whole session's on every screen - the workout view, the builder, the Training Library, the plan reader and Coach's cards - the same figures as the Calendar, so a long run with timed steps no longer reads shorter than it is. A sum of only some steps is named as one.
- Applying a revised Coach proposal dismisses the earlier cards it replaces.

## [1.4.5] - 2026-11-02

Improve app performance and stability.

### Fixed
- Strength no longer crashes when a muscle's details are opened with the body map showing Load.

## [1.4.4] - 2026-10-31

Swimming gets a screen of its own.

### What's new
- **Swimming** - pool swims and open water, read the way a swimmer reads them: pace per 100 m (or yd), the week in metres, and in the pool every length. Critical Swim Speed from your fastest freestyle 200 and 400, freestyle SWOLF in your usual pool against the four weeks before, and your best 100. Technique follows SWOLF, distance per stroke, pace and stroke rate swim by swim. A swim's page draws every length in its stroke's colour with the rests as gaps, and groups the intervals into the sets they make (8 x 100 m Freestyle). Open water keeps its route and the watch's laps. Explained at heraclesrecords.com/activities/swimming.
- **Calendar** - a scheduled session shows its description. A done session's panel opens with the plan it answered and how much of it was done, COROS's own figure where it has one, in place of the badge on the card.

### Fixed
- A planned session's distance and time are COROS's estimate of the whole session, so a 17 km long run with a timed float no longer reads 14.5 km, and the session panel gives the same time as its card.
- A done session's planned load and distance are the plan's again, not the activity's, so completion no longer reads 100% for every session.
- A strength session's volume is its sets, not the time of its holds, and the session panel leaves out boxes with nothing to show.
- Overview's coming sessions give a run's distance and a strength session's sets, not a count of steps.
- Activities and Coach read a pool swim by its intervals, not as a list of every length and rest.
- Improve app performance and stability.

## [1.4.3] - 2026-10-30

A smoother way to sign in to COROS.

### What's new
- **Sign-in** - a streamlined sign-in flow.

## [1.4.1] - 2026-10-30

Heracles Training Load: strength scored from the sets themselves, on the same scale as a run, so a week of running and lifting finally adds up.

### What's new
- **Heracles Training Load** - COROS reads a gym session from heart rate, so an hour of heavy squats can count for less than a short jog. Heracles Training Load scores it set by set instead: the weight, the reps, your body weight and the most you have lifted on each exercise say how close to failure every set went, and each minute of lifting weighs what a steady minute at the same effort weighs on COROS's own curve. One formula for everyone, built on published research and a public dataset, with nothing tuned on you. Every step is explained at heraclesrecords.com/activities/strength/training-load.
- **One load across the app** - choose Heracles TL under Strength, Settings, Training load formula, and Overview, the Calendar, the Training Library, Activities and Coach count strength that way. Load Impact, Base Fitness, Intensity Trend and the recommended weekly range follow, by COROS's own formulas, and where a figure differs from the COROS app its hover gives COROS's. Other sports, recovery and training effect stay COROS's. COROS TL stays the default.
- **Every set scored** - with Heracles TL chosen, each set of a session carries its load, and its hover the predicted RPE and the reps it had left. The muscle map can be lit by load beside sets and volume.
- **Coach and plans in the same load** - Coach weighs a strength session at what it cost, and Coach and AI Plan set and progress the weekly load in the load you chose, the gym included.
- **Strength settings** - one dialog for the data source (Combined, COROS or Hevy) and the training load formula. The header keeps the window, Refresh and Settings.
- **Hevy** - Hevy clocks no rest, so the time its sets leave of a session now counts as rest between them, as COROS's laps do, and a session reads the same from either app. An assisted movement has its assistance taken off your body weight, and the RPE you log outranks any prediction.
- **Body weight by day** - the app keeps each day your weight changed, so a session is scored at what you weighed that day, not today.
- **Overview** - Training activity becomes the Training load heatmap, each session on a month card named by its load. Training load distribution reads its heart-rate zones over the sports heart rate measures, so a lifting session no longer counts in them.

### Fixed
- Improve app performance and stability.

## [1.4.0] - 2026-10-29

Overview, rebuilt around one question: how ready you are, and what the week holds. And Coach can now change one step of a saved workout without rewriting the whole of it.

### What's new
- **Overview** - redrawn from top to bottom. Readiness sets your recovery, last night's sleep and this week side by side: the body figure lit to your recovery, the night's score, overnight HRV and the heart rate you slept at, and COROS's training status over a column a day, in time, distance or load. Coming up puts today beside the days after it, and every sport you trained in the last four weeks gets a section of its own, Strength with its body map.
- **Training load** - Load Impact and Base Fitness read the way COROS reads them, on Overview, in the Calendar and in Coach, and this week's load is set against the range COROS recommends for the week.
- **Coach edits a workout in place** - ask for a change to one step of a session on your calendar or a workout in your library, and Coach proposes just that change. Before applying it, the app checks the workout has not changed since Coach read it.
- **Session notes** - Coach reads and writes a session's notes, and every name and note sent to COROS stays within what the COROS app can show.
- **AI Model Providers** - a clearer place to connect Claude, ChatGPT, OpenRouter and a local model. ChatGPT offers the reasoning efforts each model supports, and a new conversation starts on the AI you used last.
- **What Coach may read** - set in each conversation, the same way for every AI. Claude Code no longer has switches of its own.
- **Updates** - once an update has downloaded, Restart takes the place of Check for updates.
- **Workout view** - each strength exercise states its rest after a set.

### Fixed
- Strength reads each exercise by what it is rather than by its name, so a renamed movement is no longer counted on the wrong muscles.
- The reasoning effort menu no longer flickers at fractional zoom.
- Improve app performance and stability.

## [1.3.0] - 2026-10-24

A redesign, and the biggest refinement pass the app has had. Every screen was taken back to three ideas: **refined**, so nothing is drawn that does not need to be; **intuitive**, so a screen shows what you picked and nothing else; and **convenient**, so the thing you want is one press away.

### What's new
- **Strength** - one thing at a time: a session, or the weeks around it, never both on top of each other. Records sit in the exercises they were set in, each session shows the muscles it worked, and the body figure turns slowly until you pick a side.
- **Activities** - fewer boxes and lighter rows. The sport filter is the bar that shows your mix, and a session opens on what matters first.
- **Calendar** - sessions are small cards you read at a glance, and a press anywhere in a day opens it.
- **Light theme** - redrawn across the app: white cards on a cool grey page, gold where something is filled, and the accent kept for words.
- **Sleep and recovery** - Coach reads your recovery from the heart rate you slept at, which says far more about a night than COROS's resting heart rate, and the Sleep screen shows it beside HRV and the score.

### Fixed
- One quiet scrollbar across the app.
- Improve app performance and stability.

## [1.2.2] - 2026-10-22

### What's new
- **Exercises Library** - a third tab in the Training Library: COROS's whole movement catalogue to read. Pick a body part on the figure, then a muscle inside it, or an equipment; each movement shows its clip, the muscles it works and how hard. HYROX's eight stations are one toggle away, in race order, and a heart keeps your favourites.
- **Exercises described properly** - COROS files a squat as hamstring work, battle ropes as biceps and every twist and side plank with no obliques. The app now describes each movement again, its muscles and equipment one by one, so your strength totals and Coach read the right muscles. It may disagree with COROS here and there, on purpose; if you think it got one wrong, say so in Discussions or Issues.
- **Abductors** - a muscle of their own, on the body filter and on the Strength screen's 3D figure, no longer counted with the glutes.
- **Exercise picker** - the heart narrows the search to your favourite movements.
- **Plan in progress** - a tile among your plans rather than a banner over them, filled as far as the plan has got, with the next session beside it. "Done" counts the sessions trained out of those the plan put on the calendar.
- **Plan usage** - for Claude and ChatGPT subscriptions, "AI for this conversation" shows how much of your plan's limits is spent.
- **Coach cards open what they name** - a proposed change opens the session it acts on and what it would write, a session on a plan card opens it in the Workbench, and a question's chips open what they point at.

### Fixed
- Applying or dismissing a proposed change updates the conversation's "to decide" count straight away.
- Improve app performance and stability.

## [1.2.1] - 2026-10-21

The biggest Coach update since 1.0. A conversation is now something you work in rather than scroll through: take a question back, rewrite it, keep a turn out of Coach's reading or branch off to try another idea, and every session Coach shows you reads the way its own page does. Fewer clicks between asking, reading and deciding.

### Coach: a conversation you can shape
- **Take it back** - delete a question together with Coach's answer, and what Coach made in it if you choose. When the conversation's summary still mentions it, the summary can be rewritten on the spot.
- **Ask it again** - edit your last question and send it; Coach answers afresh. A question that got no answer says why right under it and offers Retry, and every message can be copied.
- **Keep it off the record** - hide a turn and it stays on screen while Coach no longer reads it. Show it again whenever you like.
- **Branch off** - start a new conversation from any answer, carrying everything up to that point with the same AI and sources, while what Coach made stays where it was made.
- **Find your way back** - in a long conversation a column of marks at the edge lists your questions. Press one, or use Alt with the up and down arrows, to jump straight to it.

### Coach: sessions read in depth
- **Every channel on one chart** - a session's card draws its Performance chart as the session's own page does, two channels at a time with a chip each.
- **Time in zones** - a card shows the time in each heart-rate zone, as COROS scored it and named in your zone model. A lap table of five laps or more starts folded, one click from open.
- **Strength and Hybrid Fitness** - heart rate is drawn under the sets, numbered by exercise, and a set scheme reads "4 × 11–14" or "3 × 0:45".
- **Recovery trends** - the trend card now follows HRV and resting heart rate.
- **AI Model Providers** - Coach Models has a clearer name. "AI for this conversation" lists the providers that can answer, and Manage providers opens the rest.

### Across the app
- **Lap tables** - a structured workout's laps are headed by its parts (Warm Up, Training, Cool Down) and a recovery between repeats is marked Rest, on the run, ride and hike pages and on Activities.
- **Performance chart** - each channel but stride ratio wears the colour it has in the COROS app, toned so lines drawn together stay apart for colour-blind eyes too, and the form figures take COROS's names: Ground time, Stride height, Stride ratio. Power on a run is Running power.
- **Calendar** - a scheduled session is edited in the same workout builder as Create workout.
- **Notices** - a quiet card centred over the screen: at the bottom for what you just did, at the top when the app speaks unasked. It waits while the pointer is on it, and the same notice again restarts it instead of stacking a copy.

### Fixed
- **Strength** - a plank or any set held for a time is no longer dropped, a Hybrid Fitness rest is no longer counted as a set, and two exercises COROS numbered alike stay apart. Sessions are read again once after the update.
- Improve app performance and stability.

## [1.2.0] - 2026-10-20

### What's new
- **Running efficiency** - how much speed a road or track run bought for the heart rate it cost, on your COROS VO₂max scale and against your usual from the six weeks before, with how well you held it to the end. It is on the Running screen and on each run's page, and replaces Aerobic efficiency.
- **Time in zones** - the run, ride and hike pages and an opened Strength session show the time in every zone, as COROS scored it. A run switches between heart rate and pace.
- **Performance chart** - every surge and stop is drawn rather than averaged away, and the chart can split into two plots on one clock: what you produced above, what it cost below. Grade-adjusted pace is called Effort pace, as COROS calls it.
- **Training labels** - every run and ride is named by what it trained: Recovery, Aerobic, Tempo, Threshold, VO2 Max or Anaerobic, beside its shape, such as Intervals 6 × 1000 m, strides or a long run. The label is on Activities, on each Running and Cycling row and on the session's page, which says why it was given.


### Fixed
- **Workouts and plans on COROS** - written the way COROS's own web app writes them: a strength session shows its muscle map in COROS, steps are named on the watch in your language, and moving a plan's session on the calendar keeps it in its plan.
- The weekly volume charts no longer write the same number twice on their axis.
- Improve app performance and stability.

## [1.1.2] - 2026-10-19

### What's new

- **Strength** - the muscle figure follows the sex on your COROS profile: a gym-trained man, or a fit woman with her own proportions, each with a face of their own. The heat map runs in amber, from sand to ember, and a muscle you point at stands out on the light theme too.
- **Workout builder** - pick a muscle in the exercise picker and the movements that work it hardest come first, read from COROS's own catalogue.
- **Where you've been** - every place on the globe is named, not only the six newest, and names that would overlap make room for each other.
- **Activities** - a swim reads its pace per 100 m, and every sport reads the same on its screen as it does in Coach.

### Fixed

- Improve app performance and stability.

## [1.1.1] - 2026-10-12

### What's new

- **Updates** - an update downloads in the background and no longer closes the app the moment it lands. The Settings button on the rail shows its progress, and once it is ready you choose Restart now or Later. On Windows it installs without the setup wizard; on Linux the window no longer freezes while the update installs.
- **Overview** - the panels sit side by side on narrower windows, and a full 100% recovery draws your physique in sky blue.

### Fixed

- Coach's analysis presets fill the role and playbook in the language on screen.
- Improve app performance and stability.

## [1.1.0] - 2026-10-10

### What's new

- **Multi languages supported**  In your language, on every screen. Heracles Records now speaks 13 languages, pick one under Settings: English, Vietnamese, Japanese, Korean, Simplified Chinese, Spanish, Brazilian Portuguese, French, German, Italian, Russian, Indonesian and Thai.
- **Coach** - can search the web for things your data does not hold, such as a race's course and cut-offs, and names the pages it used. It is off until you switch on Web for a conversation. What a conversation may read now sits under Permissions in its AI sheet.
- **Overview** - the Sleep card shows the past seven days, and upcoming workouts list today and tomorrow in full.

### Fixed

- Coach's plan outline lists every session of a week, and a library workout goes into a plan or the calendar correctly.
- Improve app performance and stability.

## [1.0.3] - 2026-10-09

### What's new

- **Cycling** — your cycling VO₂max from COROS, on the Cycling screen and for Coach.
- **Sync** — faster and lighter: only what changed is sent and fetched. Update every computer you sync: older versions stop syncing once one machine runs 1.0.3.

### Fixed

- Improve app performance and stability.

## [1.0.2] - 2026-10-08

### What's new

- **Overview** — "Your physique" replaces the recovery ring: a wireframe of your body, shaped by your personal data and lit up to today's recovery in a colour that runs from red to green with it. Weekly Activity shows the week's totals beside its chart.

### Fixed

- Improve app performance and stability.

## [1.0.1] - 2026-10-06

### What's new

- **Where you've been, redesigned** — the globe sits beside a list of places. Point at one in the list or on the globe and both follow; open it to see its figures, the sports trained there, visits by month and its activities. A place is now one province or state, no more than 25 km across, named by its region until the town is found. Country borders and coasts are drawn on the globe, and zooming in opens a street map of your routes.
- **Hall of Records** — each month has a clear heading and a long month folds behind "N more". The Cattle of Geryon counts the same places Where you've been draws.
- **Linux** — a `.deb` for Debian and Ubuntu beside the AppImage. The AppImage still updates itself.
- **Coach** — tokens read from the prompt cache count as a tenth, so a turn's total and the monthly budget match what was spent. Settings tell you when a newer Claude Code is available.

### Fixed

- Sleep shows up as soon as COROS MCP is connected, without pressing Refresh.
- Improve app performance and stability.

## [1.0.0] - 2026-10-03

The first release of Heracles Records: a desktop companion for COROS athletes,
for reading your training in depth, planning it with an AI coach, and keeping a
record of everything you have achieved. It reads your watch through your COROS
account; it is not made or endorsed by COROS.

### Training

- **Overview** — today's readiness, the week's load and what is planned next, in one screen.
- **Activities** — every session COROS has, in one list with a detail pane, across all sports.
- **Running, Cycling and Hiking** — a screen per sport, each reading what that sport is about: pace, efficiency and drift for runs (and climb for trail runs), power, IF, TSS and climbs for rides, ascent, moving time, rests and terrain for hikes.
- **Strength** — COROS strength sessions merged with Hevy workouts, with a muscle heat map.
- **Sleep** — nights, naps, stages, heart rate and HRV, kept beyond the nine weeks COROS holds.

### Planning

- **Calendar** — scheduled workouts and completed activities by week or month; drag a session to move it.
- **Training Library** — your COROS workouts and plans: read, build, edit, duplicate and put plans on the calendar, saved straight to your COROS account.
- **Coach** — an AI coach that reads your COROS data and answers in charts, drafts workouts and multi-week plans, and proposes calendar changes you apply one line at a time. Runs on your ChatGPT account, your Claude subscription, a Claude or OpenRouter API key, or a local model. Scheduled analyses can debrief new activities on their own, read-only.

### Your journey

- **Hall of Records** — every milestone you have reached, month by month, and the Twelve Labours: twelve kinds of achievement in three stages each, with speed and VO₂max graded for your age and sex.
- **Where you've been** — every place you trained, on a globe.

### Your data

- **Sync through Google Drive** — conversations, plans and preferences stay the same on every computer signed in to the same COROS account. Sign-ins never leave the machine they were made on.
- **Backup and restore** — one file you keep, restorable into the COROS account that made it.
- Light and dark themes, a choice of accent colours, per-sport colours, metric and imperial units.
- **Report an issue** from Settings → About, with a redacted log of recent errors to copy.
