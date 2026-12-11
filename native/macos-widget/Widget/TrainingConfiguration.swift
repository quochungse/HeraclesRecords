// Training's one setting, the stretch of days it adds up, chosen with "Edit Widget". The system
// reads the setting from App Intents metadata, which only Xcode's appintentsmetadataprocessor
// writes (scripts/build-mac-widget.sh). Its words are the extension's own Localizable.strings
// (scripts/mac-widget-strings.mjs), so they follow the system's language, not the app's.
import AppIntents
import WidgetKit

enum TrainingStretch: Int, AppEnum {
  case month = 30
  case year = 365

  static var typeDisplayRepresentation: TypeDisplayRepresentation = "Period"
  static var caseDisplayRepresentations: [TrainingStretch: DisplayRepresentation] = [
    .month: "Last 30 days",
    .year: "Last 365 days",
  ]
}

struct TrainingStretchIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Training"
  static var description: IntentDescription? = IntentDescription(
    "Your sessions, time, distance and load, added up.")

  @Parameter(title: "Period", default: .month)
  var stretch: TrainingStretch
}

/// A moment of the widget's timeline, and the stretch this placed widget adds up.
struct TrainingEntry: TimelineEntry {
  let base: HeraclesEntry
  let days: Int
  var date: Date { base.date }
}

struct TrainingProvider: AppIntentTimelineProvider {
  func placeholder(in context: Context) -> TrainingEntry {
    TrainingEntry(base: HeraclesEntry(date: Date(), snapshot: nil), days: TrainingStretch.month.rawValue)
  }

  func snapshot(for configuration: TrainingStretchIntent, in context: Context) async -> TrainingEntry {
    TrainingEntry(
      base: HeraclesEntry(date: Date(), snapshot: SnapshotStore.load()), days: configuration.stretch.rawValue)
  }

  func timeline(for configuration: TrainingStretchIntent, in context: Context) async -> Timeline<TrainingEntry> {
    let timeline = HeraclesProvider.timeline(runsRecovery: false)
    return Timeline(
      entries: timeline.entries.map { TrainingEntry(base: $0, days: configuration.stretch.rawValue) },
      policy: timeline.policy)
  }
}
