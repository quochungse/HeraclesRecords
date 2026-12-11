// Heracles Records' widgets. Each draws only what the app last handed it
// (Snapshot.swift); see CLAUDE.md beside this folder.
import SwiftUI
import WidgetKit

/// The gallery's words come from the snapshot, in the app's language; English
/// until the app has written one.
private let galleryLabels = SnapshotStore.load()?.labels ?? .english

/// The widget's ground, which the system takes away where it draws widgets
/// itself (a desktop that is not in front, StandBy).
struct WidgetGround: ViewModifier {
  @Environment(\.colorScheme) private var scheme

  func body(content: Content) -> some View {
    content.containerBackground(for: .widget) { Palette.of(scheme).background }
  }
}

/// A widget's view for the size it is drawn at, in the app's language, on the widget's ground.
struct FamilyView<Content: View>: View {
  let entry: HeraclesEntry
  @ViewBuilder let content: (HeraclesEntry, WidgetFamily) -> Content
  @Environment(\.widgetFamily) private var family

  var body: some View {
    content(entry, family)
      .environment(\.locale, entry.locale)
      .modifier(WidgetGround())
  }
}

struct ReadinessWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesReadiness", provider: HeraclesProvider(runsRecovery: true)) { entry in
      FamilyView(entry: entry) { ReadinessWidgetView(entry: $0, family: $1) }
    }
    .configurationDisplayName(galleryLabels.readiness)
    .description(galleryLabels.readinessDescription)
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

struct ComingUpWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesComingUp", provider: HeraclesProvider(runsRecovery: false)) { entry in
      FamilyView(entry: entry) { ComingUpWidgetView(entry: $0, family: $1) }
    }
    .configurationDisplayName(galleryLabels.comingUp)
    .description(galleryLabels.comingUpDescription)
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

struct SleepWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesSleep", provider: HeraclesProvider(runsRecovery: false)) { entry in
      FamilyView(entry: entry) { SleepWidgetView(entry: $0, family: $1) }
    }
    .configurationDisplayName(galleryLabels.sleep)
    .description(galleryLabels.sleepDescription)
    .supportedFamilies([.systemMedium])
  }
}

struct WeekWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesWeek", provider: HeraclesProvider(runsRecovery: false)) { entry in
      FamilyView(entry: entry) { WeekWidgetView(entry: $0, family: $1) }
    }
    .configurationDisplayName(galleryLabels.week)
    .description(galleryLabels.weekDescription)
    .supportedFamilies([.systemMedium, .systemLarge])
  }
}

struct LaboursWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesLabours", provider: HeraclesProvider(runsRecovery: false)) { entry in
      FamilyView(entry: entry) { LaboursWidgetView(entry: $0, family: $1) }
    }
    .configurationDisplayName(galleryLabels.labours)
    .description(galleryLabels.laboursDescription)
    .supportedFamilies([.systemMedium, .systemLarge])
  }
}

struct MilestoneWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesMilestone", provider: HeraclesProvider(runsRecovery: false)) { entry in
      FamilyView(entry: entry) { MilestoneWidgetView(entry: $0, family: $1) }
    }
    .configurationDisplayName(galleryLabels.milestone)
    .description(galleryLabels.milestoneDescription)
    .supportedFamilies([.systemSmall])
  }
}

struct LastSessionWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesLastSession", provider: HeraclesProvider(runsRecovery: false)) { entry in
      FamilyView(entry: entry) { LastSessionWidgetView(entry: $0, family: $1) }
    }
    .configurationDisplayName(galleryLabels.lastSession)
    .description(galleryLabels.lastSessionDescription)
    .supportedFamilies([.systemMedium, .systemLarge])
  }
}

/// A Training widget: every sport, or one; its stretch of days chosen with "Edit Widget"
/// (TrainingConfiguration.swift). One type each, because WidgetKit makes each widget with a bare `init()`.
private func trainingConfiguration(
  kind: String, sport: String, name: String, description: String
) -> some WidgetConfiguration {
  AppIntentConfiguration(kind: kind, intent: TrainingStretchIntent.self, provider: TrainingProvider()) { entry in
    FamilyView(entry: entry.base) { TrainingWidgetView(entry: $0, family: $1, days: entry.days, sport: sport) }
  }
  .configurationDisplayName(name)
  .description(description)
  .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
}

struct TrainingWidget: Widget {
  var body: some WidgetConfiguration {
    trainingConfiguration(
      kind: "HeraclesTraining", sport: "all", name: galleryLabels.training,
      description: galleryLabels.trainingDescription)
  }
}

struct RunTrainingWidget: Widget {
  var body: some WidgetConfiguration {
    trainingConfiguration(
      kind: "HeraclesTrainingRun", sport: "run", name: galleryLabels.sportRun,
      description: galleryLabels.sportTrainingDescription)
  }
}

struct StrengthTrainingWidget: Widget {
  var body: some WidgetConfiguration {
    trainingConfiguration(
      kind: "HeraclesTrainingStrength", sport: "strength", name: galleryLabels.sportStrength,
      description: galleryLabels.sportTrainingDescription)
  }
}

struct BikeTrainingWidget: Widget {
  var body: some WidgetConfiguration {
    trainingConfiguration(
      kind: "HeraclesTrainingBike", sport: "bike", name: galleryLabels.sportBike,
      description: galleryLabels.sportTrainingDescription)
  }
}

struct SwimTrainingWidget: Widget {
  var body: some WidgetConfiguration {
    trainingConfiguration(
      kind: "HeraclesTrainingSwim", sport: "swim", name: galleryLabels.sportSwim,
      description: galleryLabels.sportTrainingDescription)
  }
}

/// One bundle for the five, so the main bundle stays within what a result builder takes.
struct TrainingWidgets: WidgetBundle {
  var body: some Widget {
    TrainingWidget()
    RunTrainingWidget()
    StrengthTrainingWidget()
    BikeTrainingWidget()
    SwimTrainingWidget()
  }
}

struct RunningFitnessWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesRunningFitness", provider: HeraclesProvider(runsRecovery: false)) { entry in
      FamilyView(entry: entry) { RunningFitnessWidgetView(entry: $0, family: $1) }
    }
    .configurationDisplayName(galleryLabels.runningFitness)
    .description(galleryLabels.runningFitnessDescription)
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

struct RunningEngineWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesRunningEngine", provider: HeraclesProvider(runsRecovery: false)) { entry in
      FamilyView(entry: entry) { RunningEngineWidgetView(entry: $0, family: $1) }
    }
    .configurationDisplayName(galleryLabels.runningEngine)
    .description(galleryLabels.runningEngineDescription)
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

@main
struct HeraclesWidgets: WidgetBundle {
  var body: some Widget {
    ReadinessWidget()
    ComingUpWidget()
    SleepWidget()
    WeekWidget()
    TrainingWidgets().body
    LastSessionWidget()
    LaboursWidget()
    MilestoneWidget()
    RunningFitnessWidget()
    RunningEngineWidget()
  }
}
