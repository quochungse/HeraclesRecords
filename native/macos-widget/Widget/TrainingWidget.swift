// Training: the last 30 or 365 days, today included, added up as Activities adds its sessions,
// chosen with "Edit Widget" (TrainingConfiguration.swift). Every sport — time, sessions, distance,
// elevation, load, days trained, the sports' shares — or one sport, each its own widget: Running,
// Strength, Cycling, Swimming, with its average and its days in columns. Small, medium and large.
import SwiftUI
import WidgetKit

struct TrainingWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily
  let days: Int
  var sport: String = "all"

  var body: some View {
    let title = TrainingWidgetView.title(sport, entry.labels)
    if entry.snapshot?.signedIn == true, let period = entry.training(days: days, sport: sport) {
      let name = TrainingWidgetView.name(days, entry.labels)
      if sport == "all" {
        switch family {
        case .systemLarge: TrainingLargeView(entry: entry, period: period, name: name)
        case .systemMedium: TrainingMediumView(entry: entry, period: period, name: name)
        default: TrainingSmallView(entry: entry, period: period, name: name)
        }
      } else {
        SportTrainingView(entry: entry, family: family, period: period, title: title, name: name)
      }
    } else {
      WidgetMessage(title: title, entry: entry)
    }
  }

  static func name(_ days: Int, _ labels: WidgetSnapshot.Labels) -> String {
    days == 365 ? labels.last365Days : labels.last30Days
  }

  /// "Training" for every sport, else the sport's own name.
  static func title(_ sport: String, _ labels: WidgetSnapshot.Labels) -> String {
    switch sport {
    case "run": return labels.sportRun
    case "strength": return labels.sportStrength
    case "bike": return labels.sportBike
    case "swim": return labels.sportSwim
    default: return labels.training
    }
  }
}

/// The sports' shares of the time, most first, in their colours.
private struct SportMix: View {
  let entry: HeraclesEntry
  let period: WidgetSnapshot.TrainingPeriod
  var height: CGFloat = 6
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    ShareBar(
      parts: period.sports.map { (weight: $0.seconds, color: palette.sport($0.sport, in: entry.snapshot)) },
      height: height)
  }
}

/// "4/30": days with a session of the days added up.
private func daysTrained(_ period: WidgetSnapshot.TrainingPeriod) -> String {
  "\(period.daysTrained)/\(period.days)"
}

/// Nothing in these days: said in the figures' place.
private struct TrainingNone: View {
  let text: String
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 6) {
      Image(systemName: "figure.run").font(.system(size: 12, weight: .semibold))
      Text(text).font(.system(size: 13, weight: .medium)).lineLimit(3)
    }
    .foregroundStyle(Palette.of(scheme).sub)
  }
}

/// The lead figure large, with up to `most` figures beside it in two columns.
private struct TrainingHead: View {
  let lead: (label: String, value: String)
  let figures: [(String, String)]
  let most: Int
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    HStack(alignment: .top, spacing: 14) {
      VStack(alignment: .leading, spacing: 1) {
        Text(lead.value)
          .font(.figure(28))
          .tracking(-0.5)
          .foregroundStyle(palette.ink)
          .lineLimit(1)
          .minimumScaleFactor(0.6)
        Text(lead.label).font(.system(size: 10)).foregroundStyle(palette.sub)
      }
      .frame(width: 104, alignment: .leading)
      Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 6) {
        let shown = Array(figures.prefix(most))
        ForEach(Array(stride(from: 0, to: shown.count, by: 2)), id: \.self) { index in
          GridRow {
            FigureCell(label: shown[index].0, value: shown[index].1)
            if index + 1 < shown.count {
              FigureCell(label: shown[index + 1].0, value: shown[index + 1].1)
            }
          }
        }
      }
    }
  }
}

// MARK: - Every sport

struct TrainingSmallView: View {
  let entry: HeraclesEntry
  let period: WidgetSnapshot.TrainingPeriod
  let name: String
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: labels.training)
      Text(name).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1).padding(.top, 3)
      Spacer(minLength: 4)
      if period.count == 0 {
        TrainingNone(text: labels.trainingNone)
        Spacer(minLength: 4)
      } else {
        Text(period.time)
          .font(.figure(28))
          .tracking(-0.5)
          .foregroundStyle(palette.ink)
          .lineLimit(1)
          .minimumScaleFactor(0.6)
        Text([period.sessions, period.distance].compactMap { $0 }.joined(separator: " · "))
          .font(.system(size: 11))
          .monospacedDigit()
          .foregroundStyle(palette.sub)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
        Spacer(minLength: 6)
        SportMix(entry: entry, period: period)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// Every sport's figures beside the time.
private func everyFigures(_ labels: WidgetSnapshot.Labels, _ period: WidgetSnapshot.TrainingPeriod) -> [(String, String)] {
  [
    (labels.sessions, "\(period.count)"),
    period.distance.map { (labels.distance, $0) },
    period.elevation.map { (labels.ascent, $0) },
    period.load.map { (labels.load, $0) },
    (labels.daysTrained, daysTrained(period)),
  ].compactMap { $0 }
}

struct TrainingMediumView: View {
  let entry: HeraclesEntry
  let period: WidgetSnapshot.TrainingPeriod
  let name: String
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: "\(labels.training) · \(name)") {
        Text(period.dates).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1)
      }
      if period.count == 0 {
        Spacer(minLength: 6)
        TrainingNone(text: labels.trainingNone)
        Spacer(minLength: 6)
      } else {
        TrainingHead(lead: (labels.time, period.time), figures: everyFigures(labels, period), most: 4)
          .padding(.top, 8)
        Spacer(minLength: 6)
        SportMix(entry: entry, period: period)
        HStack(spacing: 10) {
          ForEach(Array(period.sports.prefix(3).enumerated()), id: \.offset) { _, sport in
            HStack(spacing: 4) {
              Circle().fill(palette.sport(sport.sport, in: entry.snapshot)).frame(width: 6, height: 6)
              Text(sport.name).font(.system(size: 10)).foregroundStyle(palette.sub)
              Text(sport.time).font(.figure(10)).foregroundStyle(palette.ink)
            }
            .lineLimit(1)
          }
        }
        .minimumScaleFactor(0.8)
        .padding(.top, 6)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct TrainingLargeView: View {
  let entry: HeraclesEntry
  let period: WidgetSnapshot.TrainingPeriod
  let name: String
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    let most = max(1, period.sports.map(\.seconds).max() ?? 1)
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: labels.training) {
        Text(period.dates).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
      }
      Text(name)
        .font(.system(size: 13, weight: .semibold))
        .foregroundStyle(palette.ink)
        .padding(.top, 6)
      if period.count == 0 {
        Spacer(minLength: 6)
        TrainingNone(text: labels.trainingNone)
        Spacer(minLength: 6)
      } else {
        TrainingHead(lead: (labels.time, period.time), figures: everyFigures(labels, period), most: 6)
          .padding(.top, 10)
        SportMix(entry: entry, period: period, height: 8).padding(.top, 12)
        Rectangle().fill(palette.line).frame(height: 1).padding(.vertical, 10)
        VStack(alignment: .leading, spacing: 9) {
          ForEach(Array(period.sports.prefix(5).enumerated()), id: \.offset) { _, sport in
            sportRow(palette, sport, most)
          }
        }
        Spacer(minLength: 0)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  /// A sport's name, sessions, distance and time, over a bar as long as its time.
  private func sportRow(
    _ palette: Palette, _ sport: WidgetSnapshot.TrainingPeriod.Sport, _ most: Double
  ) -> some View {
    let colour = palette.sport(sport.sport, in: entry.snapshot)
    return VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Circle().fill(colour).frame(width: 7, height: 7)
        Text(sport.name).font(.system(size: 12, weight: .semibold)).foregroundStyle(palette.ink)
        Text(sport.sessions).font(.system(size: 10)).foregroundStyle(palette.sub)
        Spacer(minLength: 6)
        if let distance = sport.distance {
          Text(distance).font(.figure(11)).foregroundStyle(palette.sub)
        }
        Text(sport.time).font(.figure(12)).foregroundStyle(palette.ink)
      }
      .lineLimit(1)
      GeometryReader { geometry in
        Capsule().fill(colour.opacity(0.85)).frame(width: max(3, geometry.size.width * sport.seconds / most))
      }
      .frame(height: 3)
    }
  }
}

// MARK: - One sport

/// One sport's days in columns, oldest first, each as tall as its distance (its time for
/// strength); an empty day a dash on the line.
private struct PeriodColumns: View {
  let bars: [Double]
  let colour: Color
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let top = max(1, bars.max() ?? 1)
    let spacing: CGFloat = bars.count > 40 ? 1 : 2
    GeometryReader { geometry in
      let width = max(1, (geometry.size.width - spacing * CGFloat(max(0, bars.count - 1))) / CGFloat(max(1, bars.count)))
      HStack(alignment: .bottom, spacing: spacing) {
        ForEach(Array(bars.enumerated()), id: \.offset) { _, value in
          if value > 0 {
            UnevenRoundedRectangle(topLeadingRadius: min(2, width / 2), topTrailingRadius: min(2, width / 2))
              .fill(colour)
              .frame(width: width, height: max(2, geometry.size.height * value / top))
          } else {
            Rectangle().fill(palette.track).frame(width: width, height: 1.5)
          }
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
    }
  }
}

/// Running, Strength, Cycling or Swimming over the stretch: the distance large where the sport
/// covers ground (the time for strength), its average, and its days in columns.
private struct SportTrainingView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily
  let period: WidgetSnapshot.TrainingPeriod
  let title: String
  let name: String
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let colour = palette.sport(period.sport ?? "other", in: entry.snapshot)
    switch family {
    case .systemSmall: small(palette, colour)
    case .systemLarge: large(palette, colour)
    default: medium(palette, colour)
    }
  }

  /// The distance leads where the sport covers ground and some was recorded; else the time.
  private var leadsWithDistance: Bool { period.sport != "strength" && period.distance != nil }

  private var lead: (label: String, value: String) {
    let labels = entry.labels
    if leadsWithDistance, let distance = period.distance { return (labels.distance, distance) }
    return (labels.time, period.time)
  }

  private var figures: [(String, String)] {
    let labels = entry.labels
    return [
      (labels.sessions, "\(period.count)"),
      leadsWithDistance ? (labels.time, period.time) : nil,
      period.pace.map { ($0.label, $0.value) },
      period.elevation.map { (labels.ascent, $0) },
      period.load.map { (labels.load, $0) },
      (labels.daysTrained, daysTrained(period)),
    ].compactMap { $0 }
  }

  private func columns(_ colour: Color) -> some View {
    PeriodColumns(bars: period.bars ?? [], colour: colour)
  }

  private func small(_ palette: Palette, _ colour: Color) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: title)
      Text(name).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1).padding(.top, 3)
      Spacer(minLength: 4)
      if period.count == 0 {
        TrainingNone(text: entry.labels.trainingNone)
        Spacer(minLength: 4)
      } else {
        Text(lead.value)
          .font(.figure(28))
          .tracking(-0.5)
          .foregroundStyle(palette.ink)
          .lineLimit(1)
          .minimumScaleFactor(0.6)
        Text([period.sessions, period.pace?.value].compactMap { $0 }.joined(separator: " · "))
          .font(.system(size: 11))
          .monospacedDigit()
          .foregroundStyle(palette.sub)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
        Spacer(minLength: 6)
        columns(colour).frame(height: 22)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func medium(_ palette: Palette, _ colour: Color) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: "\(title) · \(name)") {
        Text(period.dates).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1)
      }
      if period.count == 0 {
        Spacer(minLength: 6)
        TrainingNone(text: entry.labels.trainingNone)
        Spacer(minLength: 6)
      } else {
        TrainingHead(lead: lead, figures: figures, most: 4).padding(.top, 8)
        Spacer(minLength: 6)
        columns(colour).frame(height: 24)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func large(_ palette: Palette, _ colour: Color) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: title) {
        Text(period.dates).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
      }
      Text(name)
        .font(.system(size: 13, weight: .semibold))
        .foregroundStyle(palette.ink)
        .padding(.top, 6)
      if period.count == 0 {
        Spacer(minLength: 6)
        TrainingNone(text: entry.labels.trainingNone)
        Spacer(minLength: 6)
      } else {
        TrainingHead(lead: lead, figures: figures, most: 6).padding(.top, 10)
        // The columns take what the figures leave.
        columns(colour).frame(minHeight: 72, maxHeight: .infinity).padding(.top, 14)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}
