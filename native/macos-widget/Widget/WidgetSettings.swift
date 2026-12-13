// The widgets' settings, chosen with "Edit Widget": Training's sport, stretch of days and focus,
// and Latest session's sport. The system reads them from App Intents metadata, which only Xcode's
// appintentsmetadataprocessor writes (scripts/build-mac-widget.sh). Every literal here is an
// English message of the app's, translated by the extension's Localizable.strings
// (scripts/mac-widget-strings.mjs), so they follow the system's language, not the app's; what
// they mean to the snapshot is beside the views (TrainingWidget.swift, LastSessionWidget.swift).
import AppIntents
import WidgetKit

// Each setting is a plain string, a case's name, offered with its words by this extension's own
// options. App Intents decodes an `AppEnum` or an `AppEntity` by asking linkd, which refuses an
// app with no Apple Team ID ("Unable to get teamId"): in a self-signed build every such choice came
// back nil and each widget drew its defaults whatever was chosen. A string is decoded here. A case
// keeps its name for good: it is what a placed widget stored.

/// Every sport, or one of the four a widget may read alone.
enum WidgetSport: String, CaseIterable {
  case all, run, strength, bike, swim

  var name: LocalizedStringResource {
    switch self {
    case .all: return "All sports"
    case .run: return "Running"
    case .strength: return "Strength"
    case .bike: return "Cycling"
    case .swim: return "Swimming"
    }
  }
}

/// The rolling days Training adds up, today included.
enum TrainingStretch: String, CaseIterable {
  case week, month, year

  var name: LocalizedStringResource {
    switch self {
    case .week: return "Last 7 days"
    case .month: return "Last 30 days"
    case .year: return "Last 365 days"
    }
  }

  /// How many days it adds up.
  var days: Int {
    switch self {
    case .week: return 7
    case .month: return 30
    case .year: return 365
    }
  }
}

/// The figure Training leads with, draws its columns in and weighs the sports by.
enum TrainingFocus: String, CaseIterable {
  case automatic, time, distance, sessions, load, ascent

  var name: LocalizedStringResource {
    switch self {
    case .automatic: return "Automatic"
    case .time: return "Time"
    case .distance: return "Distance"
    case .sessions: return "Sessions"
    case .load: return "Load"
    case .ascent: return "Ascent"
    }
  }
}

/// A setting's cases, each offered by its name under its words.
protocol SettingCase: CaseIterable, RawRepresentable where RawValue == String {
  var name: LocalizedStringResource { get }
  static var fallback: Self { get }
}

extension SettingCase {
  /// The case a stored choice names, or the setting's own when none (or an unknown one) is stored.
  static func chosen(_ stored: String?) -> Self { stored.flatMap(Self.init(rawValue:)) ?? fallback }

  static var options: IntentItemCollection<String> {
    IntentItemCollection(sections: [
      IntentItemSection(items: allCases.map { IntentItem($0.rawValue, title: $0.name) })
    ])
  }
}

extension WidgetSport: SettingCase { static var fallback: WidgetSport { .all } }
extension TrainingStretch: SettingCase { static var fallback: TrainingStretch { .month } }
extension TrainingFocus: SettingCase { static var fallback: TrainingFocus { .automatic } }

struct SportOptions: DynamicOptionsProvider {
  func results() async throws -> IntentItemCollection<String> { WidgetSport.options }
  func defaultResult() async -> String? { WidgetSport.fallback.rawValue }
}

struct PeriodOptions: DynamicOptionsProvider {
  func results() async throws -> IntentItemCollection<String> { TrainingStretch.options }
  func defaultResult() async -> String? { TrainingStretch.fallback.rawValue }
}

struct FocusOptions: DynamicOptionsProvider {
  func results() async throws -> IntentItemCollection<String> { TrainingFocus.options }
  func defaultResult() async -> String? { TrainingFocus.fallback.rawValue }
}

struct TrainingIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Training"
  static var description: IntentDescription? = IntentDescription(
    "Your sessions, time, distance and load, added up.")

  @Parameter(title: "Sport", optionsProvider: SportOptions())
  var sport: String?

  @Parameter(title: "Period", optionsProvider: PeriodOptions())
  var stretch: String?

  @Parameter(title: "Focus", optionsProvider: FocusOptions())
  var focus: String?
}

struct LastSessionIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Latest session"
  static var description: IntentDescription? = IntentDescription(
    "Your latest session: its route, figures and heart rate zones.")

  @Parameter(title: "Sport", optionsProvider: SportOptions())
  var sport: String?
}

/// What one placed Training widget reads.
struct TrainingSettings {
  let sport: WidgetSport
  let stretch: TrainingStretch
  let focus: TrainingFocus

  init(sport: WidgetSport = .all, stretch: TrainingStretch = .month, focus: TrainingFocus = .automatic) {
    self.sport = sport
    self.stretch = stretch
    self.focus = focus
  }

  init(_ intent: TrainingIntent) {
    self.init(
      sport: .chosen(intent.sport), stretch: .chosen(intent.stretch), focus: .chosen(intent.focus))
  }
}

/// A moment of the widget's timeline, and what this placed widget reads.
struct SettingsEntry<Settings>: TimelineEntry {
  let base: HeraclesEntry
  let settings: Settings
  var date: Date { base.date }
}

struct TrainingProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> SettingsEntry<TrainingSettings> {
    SettingsEntry(base: HeraclesEntry(date: Date(), snapshot: nil), settings: TrainingSettings())
  }

  func snapshot(for configuration: TrainingIntent, in context: Context) async -> SettingsEntry<TrainingSettings> {
    SettingsEntry(
      base: HeraclesEntry(date: Date(), snapshot: SnapshotStore.load()), settings: TrainingSettings(configuration))
  }

  func timeline(for configuration: TrainingIntent, in context: Context) async -> Timeline<SettingsEntry<TrainingSettings>> {
    HeraclesProvider.timeline(runsRecovery: false, settings: TrainingSettings(configuration))
  }
}

struct LastSessionProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> SettingsEntry<WidgetSport> {
    SettingsEntry(base: HeraclesEntry(date: Date(), snapshot: nil), settings: .all)
  }

  func snapshot(for configuration: LastSessionIntent, in context: Context) async -> SettingsEntry<WidgetSport> {
    SettingsEntry(
      base: HeraclesEntry(date: Date(), snapshot: SnapshotStore.load()), settings: .chosen(configuration.sport))
  }

  func timeline(for configuration: LastSessionIntent, in context: Context) async -> Timeline<SettingsEntry<WidgetSport>> {
    let sport = WidgetSport.chosen(configuration.sport)
    let track = HeraclesEntry(date: Date(), snapshot: SnapshotStore.load()).lastSession(sport: sport.key)?.track
    let wide = context.family == .systemLarge
    let backdrop = await track.flatMap { MapArea(points: decodedRoute($0)) }.asyncMap {
      await MapBackdrop.make(for: $0, wide: wide)
    }
    return HeraclesProvider.timeline(runsRecovery: false, settings: sport, backdrop: backdrop)
  }
}

extension HeraclesProvider {
  /// The timeline every widget has, each entry carrying one placed widget's settings.
  static func timeline<Settings>(
    runsRecovery: Bool, settings: Settings, backdrop: MapBackdrop? = nil
  ) -> Timeline<SettingsEntry<Settings>> {
    let timeline = timeline(runsRecovery: runsRecovery)
    return Timeline(
      entries: timeline.entries.map {
        SettingsEntry(base: HeraclesEntry(date: $0.date, snapshot: $0.snapshot, backdrop: backdrop), settings: settings)
      },
      policy: timeline.policy)
  }
}

extension Optional {
  /// The value, worked on by an async function; none stays none.
  func asyncMap<Result>(_ transform: (Wrapped) async -> Result?) async -> Result? {
    switch self {
    case .some(let value): return await transform(value)
    case .none: return nil
    }
  }
}
