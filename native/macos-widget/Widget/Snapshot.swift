// What the app hands the widget (electron/macWidgetSnapshot.ts, the source of
// this shape), and the timeline that shows it. The extension is sandboxed, so
// it cannot read the app's database: the app writes the snapshot into a folder
// of its own, the one folder outside the sandbox widget.entitlements lets this
// extension read.
import Foundation
import WidgetKit

struct WidgetSnapshot: Decodable {
  let version: Int
  /// Milliseconds since 1970, stamped by the app when it wrote the file.
  let updatedAt: Double
  let locale: String
  let labels: Labels
  let signedIn: Bool
  let sportColors: [String: String]
  let readiness: Readiness?
  let comingUp: [ComingUpDay]?
  let week: [Week]?
  let labours: Labours?
  let lastSession: LastSession?
  /// The newest session of each sport a Latest session widget may be set to: "run", "strength", "bike", "swim".
  let lastSessions: [String: LastSession]?
  let training: [TrainingDay]?
  let runningFitness: RunningFitness?
  let runningEngine: [RunningEngine]?

  /// The app's words by the names electron/macWidgetSnapshot.ts gives them (`labels.sleepNone`),
  /// English for any the file does not carry: before the app has written one, or from an older app.
  @dynamicMemberLookup
  struct Labels: Decodable {
    private let words: [String: String]

    init(from decoder: Decoder) throws {
      words = try decoder.singleValueContainer().decode([String: String].self)
    }

    private init(words: [String: String]) {
      self.words = words
    }

    static let english = Labels(words: englishWords)

    subscript(dynamicMember name: String) -> String {
      words[name] ?? Labels.englishWords[name] ?? ""
    }

    /// One for every `MacWidgetLabels` field; scripts/test-mac-widget-snapshot.mjs holds them equal.
    static let englishWords: [String: String] = [
      "readiness": "Readiness",
      "readinessDescription": "Recovery and last night's sleep.",
      "comingUp": "Coming up",
      "comingUpDescription": "Today's session and the days after it.",
      "recovery": "Recovery",
      "sleep": "Sleep",
      "sleepScore": "Sleep score",
      "hrv": "HRV",
      "today": "Today",
      "restDay": "Rest day",
      "noneToday": "No workout scheduled for today.",
      "nextDays": "Next days",
      "nothingNext": "Nothing else on the calendar in the next two weeks.",
      "done": "Done",
      "distance": "Distance",
      "time": "Time",
      "load": "Load",
      "openApp": "Open Heracles Records to bring this up to date.",
      "connectFirst": "Connect COROS first",
      "sleepNone": "Last night isn't synced yet.",
      "sleepDescription": "Last night's sleep, stage by stage.",
      "sleepHr": "Sleep HR",
      "week": "This week",
      "weekDescription": "This week's training and its intensity trend.",
      "intensityTrend": "Intensity trend",
      "loadImpact": "Load impact",
      "baseFitness": "Base fitness",
      "weekLoad": "This week’s load",
      "sevenDayAverage": "7-day avg",
      "sixWeekAverage": "6-week avg",
      "labours": "The Twelve Labours",
      "laboursDescription": "How far you are through the Twelve Labours.",
      "withinReach": "Within reach",
      "complete": "Complete",
      "lastSession": "Latest session",
      "lastSessionDescription": "Your latest session: its route, figures and heart rate zones.",
      "lastSessionNone": "No activities yet. They appear here once your watch syncs.",
      "lastSessionNoneSport": "No sessions of this sport yet.",
      "timeInZones": "Time in heart rate zones",
      "muscleSplit": "Muscle distribution",
      "exercises": "Exercises",
      "muscles": "Muscles",
      "training": "Training",
      "trainingDescription": "Your sessions, time, distance and load, added up.",
      "last7Days": "Last 7 days",
      "last30Days": "Last 30 days",
      "last365Days": "Last 365 days",
      "trainingNone": "No sessions in this period.",
      "sessions": "Sessions",
      "daysTrained": "Days trained",
      "ascent": "Ascent",
      "sportRun": "Running",
      "sportStrength": "Strength",
      "sportBike": "Cycling",
      "sportSwim": "Swimming",
      "runningFitness": "Running fitness",
      "runningFitnessDescription": "Your running fitness from COROS, and the four abilities behind it.",
      "runningFitnessNone": "COROS has not scored your running fitness yet.",
      "runningEngine": "VO2 max",
      "runningEngineDescription": "Your VO2 max, how it rates for your age, and how it has moved.",
      "runningEngineNone": "COROS has not stated a VO2 max for you yet.",
      "vo2LastStep": "Last step",
      "vo2Updated": "Updated",
    ]
  }

  struct Readiness: Decodable {
    /// YYYYMMDD, the day it was read.
    let day: String
    let recovery: Recovery?
    let sleep: Sleep?
  }

  /// COROS's reading, run on by the widget: a straight line from `percent` at
  /// `readAt` to 100% at `fullAt`.
  struct Recovery: Decodable {
    let percent: Double
    let readAt: Double
    let fullAt: Double?
    let bands: [Band]

    struct Band: Decodable {
      let from: Double
      let word: String
    }

    struct Reading {
      let percent: Int
      let word: String
    }

    var readDate: Date { Date(timeIntervalSince1970: readAt / 1000) }
    var fullDate: Date? { fullAt.map { Date(timeIntervalSince1970: $0 / 1000) } }

    func reading(at date: Date) -> Reading {
      var value = percent
      if let fullAt, fullAt > readAt {
        let progress = min(1, max(0, (date.timeIntervalSince1970 * 1000 - readAt) / (fullAt - readAt)))
        value = percent + (100 - percent) * progress
      }
      let rounded = Int(value.rounded())
      let word = bands.last(where: { $0.from <= Double(rounded) })?.word ?? bands.first?.word ?? ""
      return Reading(percent: rounded, word: word)
    }
  }

  struct Sleep: Decodable {
    let dates: String
    let total: String
    let score: Int?
    let scoreWord: String?
    let tone: String
    let hrv: String?
    let stages: [Stage]
    let sleepHr: String?
    /// The main sleep on a twelve-hour face; absent for a day of naps alone.
    let night: Night?

    /// From `start` (a minute of its day), `minutes` long; `ticks` its stages two minutes a
    /// letter (a, r, l, d; "." for none) once read, else the window alone.
    struct Night: Decodable {
      let start: Int
      let minutes: Int
      let ticks: String?

      /// Each tick's stage key ("awake", "rem", "light", "deep"), nil where none was recorded.
      var stages: [String?] {
        (ticks ?? "").map { letter in
          switch letter {
          case "a": return "awake"
          case "r": return "rem"
          case "l": return "light"
          case "d": return "deep"
          default: return nil
          }
        }
      }
    }

    struct Stage: Decodable {
      let key: String
      let weight: Double
      /// "Deep", "1h 31m".
      let name: String?
      let value: String?
    }
  }

  struct ComingUpDay: Decodable {
    let day: String
    let dateLabel: String
    let ahead: String?
    let today: [Session]
    let later: [Session]
    /// This day and the six after it, each with its sessions' marks; absent from an older app's file.
    let days: [AheadDay]?

    /// What today is read for: what is still to do, else what was done.
    var lead: Session? { today.first(where: { !$0.done }) ?? today.first }
    /// The next thing to do: today's, else the days after.
    var next: Session? { today.first(where: { !$0.done }) ?? later.first }
  }

  /// One day of the week ahead: its sessions as marks; none on a rest day.
  struct AheadDay: Decodable {
    let day: String
    let weekday: String
    let dayOfMonth: String
    let sessions: [Mark]

    struct Mark: Decodable {
      let sport: String
      let done: Bool
    }
  }

  struct Session: Decodable {
    let done: Bool
    let day: String
    let when: String
    let weekday: String
    let dayOfMonth: String
    let title: String
    let tag: String?
    let sport: String
    let stats: String?
    let figures: [Figure]?
    let steps: [Step]?
    let legend: [Legend]?
    let stepsLabel: String?

    struct Figure: Decodable {
      let label: String
      let value: String
    }

    struct Step: Decodable {
      let kind: String
      let weight: Double
    }

    struct Legend: Decodable {
      let kind: String
      let name: String
      let target: String?
    }
  }
}

extension WidgetSnapshot {
  /// Overview's This week, in time.
  struct Week: Decodable {
    /// YYYYMMDD, the day it is read as.
    let day: String
    let dates: String
    let total: String?
    let trend: Trend?
    /// The five bands' words, Decreasing first.
    let bands: [String]
    let days: [Day]
    let loadImpact: String?
    let baseFitness: String?
    let weekLoad: String?
    let range: String?

    struct Trend: Decodable {
      let percent: Double
      let word: String
      /// Indexes `bands`.
      let band: Int
      /// 0–1 along the scale.
      let marker: Double
    }

    struct Day: Decodable {
      let day: String
      let label: String
      let doneSeconds: Double
      let plannedSeconds: Double
      let value: String?
    }
  }

  struct Labours: Decodable {
    let stages: Int
    let total: Int
    let countLine: String
    let completeLine: String
    let labours: [Labour]
    let reach: [Reach]

    struct Labour: Decodable {
      let id: String
      let name: String
      /// 0–3 stages.
      let reached: Int
    }

    struct Reach: Decodable {
      let id: String
      let labour: String?
      let label: String
      let title: String
      let value: String
      let percent: String
      let ratio: Double
    }
  }

  struct LastSession: Decodable {
    let id: String
    let sport: String
    let when: String
    let title: String
    let stats: [Stat]
    let zones: [Zone]?
    let effect: String?
    /// The route, polyline-encoded (`decodedRoute`).
    let track: String?
    /// A strength session's muscles by the app's id ("chest"), 1–5 on the heat ramp.
    let muscles: [String: Int]?
    /// A strength session's sets by region, upper, lower and core, those worked: in the zones' place.
    let regions: [Region]?
    /// A strength session's movements, in the order logged.
    let exercises: [Exercise]?

    struct Region: Decodable {
      /// "upper", "lower", "core".
      let region: String
      let name: String
      let sets: Double
      /// "58%".
      let share: String
    }

    struct Exercise: Decodable {
      let name: String
      /// The name the step was given, when it says more than the movement's.
      let label: String?
      /// "4 sets · 32 reps", or the time held.
      let sets: String
      /// The heaviest set, "60 kg × 8", or "Bodyweight".
      let top: String
    }

    struct Stat: Decodable {
      let label: String
      let value: String
      /// One of the medium's four.
      let brief: Bool
    }

    struct Zone: Decodable {
      let seconds: Double
      let color: String
    }
  }

  /// Every stretch of days as it reads on one day.
  struct TrainingDay: Decodable {
    let day: String
    let periods: [TrainingPeriod]
  }

  struct TrainingPeriod: Decodable {
    let days: Int
    /// "all", or the one sport added up; none from an app before the sport widgets.
    let sport: String?
    let dates: String
    let count: Int
    let sessions: String
    let time: String
    let distance: String?
    let elevation: String?
    let load: String?
    let daysTrained: Int
    let sports: [Sport]
    /// One sport's average: "Avg pace" "5:12 /km".
    let pace: Pace?
    /// One sport's days in columns over 30 or 365 days, oldest first, by figure ("time",
    /// "distance", "sessions", "load", "ascent"): one base-36 digit a column, its height of the
    /// tallest ("z"); a figure the stretch has none of is absent. None over a week.
    let columns: [String: String]?
    /// Strength's muscles over the stretch by the app's id, 1–5 on the heat ramp.
    let muscles: [String: Int]?
    /// Strength's most worked muscles over the stretch, most sets first.
    let worked: [Worked]?

    struct Worked: Decodable {
      let name: String
      /// "12 sets".
      let sets: String
      /// 1–5 on the heat ramp.
      let level: Int
    }

    /// A figure's columns as heights, 0 to 35.
    func columnHeights(_ figure: String) -> [Double]? {
      columns?[figure].map { text in text.map { Double(Int(String($0), radix: 36) ?? 0) } }
    }

    struct Pace: Decodable {
      let label: String
      let value: String
    }

    struct Sport: Decodable {
      let sport: String
      let name: String
      let seconds: Double
      let sessions: String
      let time: String
      let distance: String?
      let load: String?
      let ascent: String?
      /// Each figure as a number, to weigh the sports by: seconds, metres, sessions, load, metres.
      let amounts: [String: Double]?
    }
  }
}

extension WidgetSnapshot {
  /// Personal's Running fitness: COROS's score and the abilities it scored, on its six levels.
  struct RunningFitness: Decodable {
    let score: Double?
    let scoreText: String?
    /// The six levels' upper bounds, 0–100.
    let levels: [Double]
    let abilities: [Ability]

    struct Ability: Decodable {
      let name: String
      let score: Double
      let text: String
    }
  }

  /// Personal's Running engine as it reads on one day.
  struct RunningEngine: Decodable {
    let day: String
    let value: Int
    /// Where it stands on the dial of five equal ratings, 0–1.
    let position: Double
    /// 1 Poor … 5 Superior.
    let level: Int
    let levelName: String
    let lastStep: String?
    let updated: String
    let trend: Trend?

    struct Trend: Decodable {
      let span: String
      let delta: String
      let direction: Int
      let plateaus: [Plateau]
    }

    struct Plateau: Decodable {
      let value: Double
      let share: Double
      let strength: Double
    }
  }
}

enum SnapshotStore {
  /// In the athlete's home: the app's userData, MAC_WIDGET_SNAPSHOT_DIR (electron/macWidget.ts).
  static let path = "Library/Application Support/heracles-records/widget/heracles-widget.json"

  /// The athlete's home. NSHomeDirectory() is the container in here.
  private static var home: String? {
    getpwuid(getuid()).flatMap { String(validatingUTF8: $0.pointee.pw_dir) }
  }

  /// In this extension's container, where 1.6.4 wrote: what a widget updated from it draws until
  /// the app has written to `path`, rather than nothing.
  private static let earlier = URL(fileURLWithPath: NSHomeDirectory())
    .appendingPathComponent("heracles-widget.json")

  static func load() -> WidgetSnapshot? {
    if let home, let snapshot = read(URL(fileURLWithPath: home).appendingPathComponent(path)) {
      try? FileManager.default.removeItem(at: earlier)
      return snapshot
    }
    return read(earlier)
  }

  private static func read(_ file: URL) -> WidgetSnapshot? {
    guard let data = try? Data(contentsOf: file),
      let snapshot = try? JSONDecoder().decode(WidgetSnapshot.self, from: data),
      snapshot.version == 1
    else { return nil }
    return snapshot
  }
}

/// A day as the app keys it: YYYYMMDD, local time.
func dayKey(_ date: Date) -> String {
  let parts = Calendar.current.dateComponents([.year, .month, .day], from: date)
  return String(format: "%04d%02d%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
}

struct HeraclesEntry: TimelineEntry {
  let date: Date
  let snapshot: WidgetSnapshot?
  /// The map under this placed widget's route, drawn while its timeline was made (MapBackdrop.swift).
  var backdrop: MapBackdrop? = nil

  var labels: WidgetSnapshot.Labels { snapshot?.labels ?? .english }
  var locale: Locale { Locale(identifier: snapshot?.locale ?? "en-US") }

  /// Coming up as it reads on this entry's day; none past the week handed over.
  var comingUpDay: WidgetSnapshot.ComingUpDay? {
    let key = dayKey(date)
    return snapshot?.comingUp?.first(where: { $0.day == key })
  }

  /// This week as it reads on this entry's day; none past the week of days handed over.
  var week: WidgetSnapshot.Week? {
    let key = dayKey(date)
    return snapshot?.week?.first(where: { $0.day == key })
  }

  /// The last `days` days of `sport` ("all" for every sport) as they read on this entry's day.
  func training(days: Int, sport: String = "all") -> WidgetSnapshot.TrainingPeriod? {
    let key = dayKey(date)
    return snapshot?.training?.first(where: { $0.day == key })?.periods.first(where: {
      $0.days == days && ($0.sport ?? "all") == sport
    })
  }

  /// The newest session of `sport` ("all" for any).
  func lastSession(sport: String) -> WidgetSnapshot.LastSession? {
    sport == "all" ? snapshot?.lastSession : snapshot?.lastSessions?[sport]
  }

  /// Running engine as it reads on this entry's day; none past the week of days handed over.
  var runningEngine: WidgetSnapshot.RunningEngine? {
    let key = dayKey(date)
    return snapshot?.runningEngine?.first(where: { $0.day == key })
  }

  /// The readiness reading is from an earlier day than this entry's.
  var readinessIsOld: Bool {
    guard let day = snapshot?.readiness?.day else { return false }
    return day < dayKey(date)
  }
}

/// Entries at each midnight, so "Today" turns over without the app; for
/// Readiness also every quarter hour while recovery is running on.
struct HeraclesProvider: TimelineProvider {
  let runsRecovery: Bool

  func placeholder(in context: Context) -> HeraclesEntry {
    HeraclesEntry(date: Date(), snapshot: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (HeraclesEntry) -> Void) {
    completion(HeraclesEntry(date: Date(), snapshot: SnapshotStore.load()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<HeraclesEntry>) -> Void) {
    completion(Self.timeline(runsRecovery: runsRecovery))
  }

  /// The file as it stands, at each moment the widget changes by its own clock.
  static func timeline(runsRecovery: Bool) -> Timeline<HeraclesEntry> {
    let now = Date()
    let snapshot = SnapshotStore.load()
    // WidgetKit asks again after this, and the file is read anew.
    let refresh = now.addingTimeInterval(6 * 3600)
    var dates: Set<Date> = [now]
    let calendar = Calendar.current
    var midnight = calendar.startOfDay(for: now)
    for _ in 0..<8 {
      guard let next = calendar.date(byAdding: .day, value: 1, to: midnight) else { break }
      midnight = next
      dates.insert(midnight)
    }
    if runsRecovery, let full = snapshot?.readiness?.recovery?.fullDate, full > now {
      let end = min(full, refresh.addingTimeInterval(3600))
      var moment = now.addingTimeInterval(15 * 60)
      while moment < end {
        dates.insert(moment)
        moment = moment.addingTimeInterval(15 * 60)
      }
      if full <= end { dates.insert(full) }
    }
    let entries = dates.sorted().map { HeraclesEntry(date: $0, snapshot: snapshot) }
    return Timeline(entries: entries, policy: .after(refresh))
  }
}
