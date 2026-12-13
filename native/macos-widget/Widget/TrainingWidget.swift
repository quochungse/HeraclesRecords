// Training: the last 7, 30 or 365 days, today included, added up as Activities adds its sessions.
// "Edit Widget" (WidgetSettings.swift) sets the sport — every sport (time, sessions, distance,
// elevation, load, days trained, the sports' shares) or one (Running, Strength, Cycling,
// Swimming: its average and, over 30 or 365 days, its days in columns; a week's figures take their
// room) — the stretch, and the figure it focuses on: the one it leads with, draws its columns in
// and weighs the sports by. Small, medium and large.
import SwiftUI
import WidgetKit

extension WidgetSport {
  /// The snapshot's name for it.
  var key: String {
    switch self {
    case .all: return "all"
    case .run: return "run"
    case .strength: return "strength"
    case .bike: return "bike"
    case .swim: return "swim"
    }
  }
}

/// A figure Training may focus on, by the snapshot's name for it.
enum TrainingMetric: String {
  case time, distance, sessions, load, ascent
}

/// A figure as it stands: "6h 12m" over "Time". A count with no unit is `bare`, and says its name beside it.
struct TrainingFigure {
  let label: String
  let value: String
  var bare = false
}

extension TrainingSettings {
  /// The figure focused on over `period`: the one chosen where the sport has it at all (no
  /// distance in strength, no ascent in strength or swimming); else, as "Automatic", the distance
  /// where the sport covers ground and some was recorded, else the time.
  func metric(for period: WidgetSnapshot.TrainingPeriod) -> TrainingMetric {
    let automatic: TrainingMetric =
      sport == .all || sport == .strength || period.distance == nil ? .time : .distance
    switch focus {
    case .automatic: return automatic
    case .time: return .time
    case .sessions: return .sessions
    case .load: return .load
    case .distance: return sport == .strength ? automatic : .distance
    case .ascent: return sport == .strength || sport == .swim ? automatic : .ascent
    }
  }

  /// Whether this sport has the figure at all.
  func has(_ metric: TrainingMetric) -> Bool {
    switch metric {
    case .distance: return sport != .strength
    case .ascent: return sport != .strength && sport != .swim
    default: return true
    }
  }
}

extension WidgetSnapshot.TrainingPeriod {
  /// The figure as it stands, a dash where the stretch has none of it.
  func figure(_ metric: TrainingMetric, _ labels: WidgetSnapshot.Labels) -> TrainingFigure {
    switch metric {
    case .time: return TrainingFigure(label: labels.time, value: time)
    case .distance: return TrainingFigure(label: labels.distance, value: distance ?? "–")
    case .sessions: return TrainingFigure(label: labels.sessions, value: "\(count)", bare: true)
    case .load: return TrainingFigure(label: labels.load, value: load ?? "–", bare: true)
    case .ascent: return TrainingFigure(label: labels.ascent, value: elevation ?? "–")
    }
  }

  /// Whether the stretch has any of the figure.
  func holds(_ metric: TrainingMetric) -> Bool {
    switch metric {
    case .time, .sessions: return true
    case .distance: return distance != nil
    case .load: return load != nil
    case .ascent: return elevation != nil
    }
  }
}

extension WidgetSnapshot.TrainingPeriod.Sport {
  /// The sport's share of the figure; its time from an app that sent no amounts.
  func amount(_ metric: TrainingMetric) -> Double {
    amounts?[metric.rawValue] ?? (metric == .time ? seconds : 0)
  }

  /// The sport's figure as it stands, a dash where it has none of it.
  func figure(_ metric: TrainingMetric) -> String {
    switch metric {
    case .time: return time
    case .distance: return distance ?? "–"
    case .sessions: return sessions
    case .load: return load ?? "–"
    case .ascent: return ascent ?? "–"
    }
  }
}

struct TrainingWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily
  var settings = TrainingSettings()

  var body: some View {
    let title = TrainingWidgetView.title(settings.sport, entry.labels)
    if entry.snapshot?.signedIn == true,
      let period = entry.training(days: settings.stretch.days, sport: settings.sport.key)
    {
      let reading = TrainingReading(
        entry: entry, period: period, settings: settings, title: title,
        name: TrainingWidgetView.name(settings.stretch, entry.labels))
      if settings.sport == .all {
        switch family {
        case .systemLarge: TrainingLargeView(reading: reading)
        case .systemMedium: TrainingMediumView(reading: reading)
        default: TrainingSmallView(reading: reading)
        }
      } else {
        SportTrainingView(reading: reading, family: family)
      }
    } else {
      WidgetMessage(title: title, entry: entry)
    }
  }

  static func name(_ stretch: TrainingStretch, _ labels: WidgetSnapshot.Labels) -> String {
    switch stretch {
    case .week: return labels.last7Days
    case .month: return labels.last30Days
    case .year: return labels.last365Days
    }
  }

  /// "Training" for every sport, else the sport's own name.
  static func title(_ sport: WidgetSport, _ labels: WidgetSnapshot.Labels) -> String {
    switch sport {
    case .all: return labels.training
    case .run: return labels.sportRun
    case .strength: return labels.sportStrength
    case .bike: return labels.sportBike
    case .swim: return labels.sportSwim
    }
  }
}

/// One placed widget's stretch, read for its settings: what it leads with and what follows.
struct TrainingReading {
  let entry: HeraclesEntry
  let period: WidgetSnapshot.TrainingPeriod
  let settings: TrainingSettings
  let title: String
  let name: String

  var labels: WidgetSnapshot.Labels { entry.labels }
  var metric: TrainingMetric { settings.metric(for: period) }
  var lead: TrainingFigure { period.figure(metric, labels) }

  /// The figures beside the lead, in this order, each where the stretch has some.
  var figures: [(label: String, value: String)] {
    let others: [TrainingMetric] =
      settings.sport == .all
      ? [.time, .sessions, .distance, .ascent, .load] : [.sessions, .time, .distance, .ascent, .load]
    var shown = others
      .filter { $0 != metric && settings.has($0) && period.holds($0) }
      .map { period.figure($0, labels) }
      .map { (label: $0.label, value: $0.value) }
    // One sport's average follows its time.
    if let pace = period.pace {
      let at = (shown.firstIndex { $0.label == labels.time }).map { $0 + 1 } ?? min(1, shown.count)
      shown.insert((label: pace.label, value: pace.value), at: at)
    }
    shown.append((label: labels.daysTrained, value: "\(period.daysTrained)/\(period.days)"))
    return shown
  }

  /// Whether the stretch has a picture to draw: Strength's muscles on the figure.
  var hasPicture: Bool {
    guard let muscles = period.muscles, !muscles.isEmpty else { return false }
    return BodyArt.shared != nil
  }

  /// The small widget's line under the lead: the sessions, then the average or the next figures.
  var line: String {
    var parts: [String] = []
    if metric != .sessions { parts.append(period.sessions) }
    if let pace = period.pace { parts.append(pace.value) }
    for other in [TrainingMetric.distance, .time] where other != metric && settings.has(other) && period.holds(other) {
      parts.append(period.figure(other, labels).value)
    }
    return parts.prefix(2).joined(separator: " · ")
  }

  /// The sports weighed by the figure focused on, most first; by their time where none has any of it.
  var sports: [(sport: WidgetSnapshot.TrainingPeriod.Sport, weight: Double)] {
    let weighed = period.sports.map { (sport: $0, weight: $0.amount(metric)) }.filter { $0.weight > 0 }
    let shown = weighed.isEmpty ? period.sports.map { (sport: $0, weight: $0.seconds) } : weighed
    return shown.enumerated()
      .sorted { $0.element.weight != $1.element.weight ? $0.element.weight > $1.element.weight : $0.offset < $1.offset }
      .map(\.element)
  }

  /// Whether the stretch has columns to draw: a sport's over 30 or 365 days, never a week.
  var hasColumns: Bool { period.columns != nil }

  /// One sport's days in columns, in the figure focused on; empty ones where it has none.
  var columns: [Double] {
    if let heights = period.columnHeights(metric.rawValue) { return heights }
    let count = period.columns?.values.first?.count ?? (period.days == 365 ? 52 : period.days)
    return Array(repeating: 0, count: count)
  }
}

/// The lead figure large; a count with no unit says its name beside it.
private struct LeadFigure: View {
  let figure: TrainingFigure
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    HStack(alignment: .firstTextBaseline, spacing: 5) {
      Text(figure.value)
        .font(.figure(28))
        .tracking(-0.5)
        .foregroundStyle(palette.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
      if figure.bare {
        Text(figure.label).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
      }
    }
  }
}

/// The sports' shares of the figure focused on, most first, in their colours.
private struct SportMix: View {
  let reading: TrainingReading
  var height: CGFloat = 6
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    ShareBar(
      parts: reading.sports.map { (weight: $0.weight, color: palette.sport($0.sport.sport, in: reading.entry.snapshot)) },
      height: height)
  }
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

/// The lead figure large over its name, with up to `most` figures beside it in two columns.
private struct TrainingHead: View {
  let lead: TrainingFigure
  let figures: [(label: String, value: String)]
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
      FigureRows(figures: Array(figures.prefix(most)))
    }
  }
}

/// A week's figures over a large widget: the lead larger still, every other figure under it in
/// two columns, a hairline between the rows.
private struct TrainingSpread: View {
  let lead: TrainingFigure
  let figures: [(label: String, value: String)]
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Text(lead.value)
          .font(.figure(40))
          .tracking(-0.8)
          .foregroundStyle(palette.ink)
          .lineLimit(1)
          .minimumScaleFactor(0.6)
        Text(lead.label).font(.system(size: 12)).foregroundStyle(palette.sub).lineLimit(1)
      }
      VStack(spacing: 0) {
        ForEach(Array(stride(from: 0, to: figures.count, by: 2)), id: \.self) { index in
          HStack(alignment: .top, spacing: 12) {
            FigureCell(label: figures[index].label, value: figures[index].value, size: 20)
            if index + 1 < figures.count {
              FigureCell(label: figures[index + 1].label, value: figures[index + 1].value, size: 20)
            } else {
              Color.clear.frame(maxWidth: .infinity)
            }
          }
          .padding(.vertical, 10)
          .overlay(alignment: .top) { Rectangle().fill(palette.line).frame(height: 0.5) }
        }
      }
      .padding(.top, 12)
    }
  }
}

// MARK: - Every sport

struct TrainingSmallView: View {
  let reading: TrainingReading
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: reading.title)
      Text(reading.name).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1).padding(.top, 3)
      Spacer(minLength: 4)
      if reading.period.count == 0 {
        TrainingNone(text: reading.labels.trainingNone)
        Spacer(minLength: 4)
      } else {
        LeadFigure(figure: reading.lead)
        Text(reading.line)
          .font(.system(size: 11))
          .monospacedDigit()
          .foregroundStyle(palette.sub)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
        Spacer(minLength: 6)
        SportMix(reading: reading)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct TrainingMediumView: View {
  let reading: TrainingReading
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: "\(reading.title) · \(reading.name)") {
        Text(reading.period.dates).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1)
      }
      if reading.period.count == 0 {
        Spacer(minLength: 6)
        TrainingNone(text: reading.labels.trainingNone)
        Spacer(minLength: 6)
      } else {
        TrainingHead(lead: reading.lead, figures: reading.figures, most: 4).padding(.top, 8)
        Spacer(minLength: 6)
        SportMix(reading: reading)
        legend(palette).padding(.top, 6)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  /// The three sports that weigh most, each with its figure.
  private func legend(_ palette: Palette) -> some View {
    HStack(spacing: 10) {
      ForEach(Array(reading.sports.prefix(3).enumerated()), id: \.offset) { _, part in
        HStack(spacing: 4) {
          Circle().fill(palette.sport(part.sport.sport, in: reading.entry.snapshot)).frame(width: 6, height: 6)
          Text(part.sport.name).font(.system(size: 10)).foregroundStyle(palette.sub)
          Text(part.sport.figure(reading.metric)).font(.figure(10)).foregroundStyle(palette.ink)
        }
        .lineLimit(1)
      }
    }
    .minimumScaleFactor(0.8)
  }
}

struct TrainingLargeView: View {
  let reading: TrainingReading
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let sports = reading.sports
    let most = max(1, sports.map(\.weight).max() ?? 1)
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: reading.title) {
        Text(reading.period.dates).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
      }
      Text(reading.name)
        .font(.system(size: 13, weight: .semibold))
        .foregroundStyle(palette.ink)
        .padding(.top, 6)
      if reading.period.count == 0 {
        Spacer(minLength: 6)
        TrainingNone(text: reading.labels.trainingNone)
        Spacer(minLength: 6)
      } else {
        TrainingHead(lead: reading.lead, figures: reading.figures, most: 6).padding(.top, 10)
        SportMix(reading: reading, height: 8).padding(.top, 12)
        Rectangle().fill(palette.line).frame(height: 1).padding(.vertical, 10)
        VStack(alignment: .leading, spacing: 9) {
          ForEach(Array(sports.prefix(5).enumerated()), id: \.offset) { _, part in
            SportRow(reading: reading, sport: part.sport, share: part.weight / most)
          }
        }
        Spacer(minLength: 0)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// A sport's name and sessions, its figure focused on and one more, over a bar as long as its share.
private struct SportRow: View {
  let reading: TrainingReading
  let sport: WidgetSnapshot.TrainingPeriod.Sport
  let share: Double
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let colour = palette.sport(sport.sport, in: reading.entry.snapshot)
    let metric = reading.metric
    // Beside the figure: the distance beside the time, the time beside anything else.
    let second = metric == .time ? sport.distance : sport.time
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Circle().fill(colour).frame(width: 7, height: 7)
        Text(sport.name).font(.system(size: 12, weight: .semibold)).foregroundStyle(palette.ink)
        if metric != .sessions {
          Text(sport.sessions).font(.system(size: 10)).foregroundStyle(palette.sub)
        }
        Spacer(minLength: 6)
        if let second {
          Text(second).font(.figure(11)).foregroundStyle(palette.sub)
        }
        Text(sport.figure(metric)).font(.figure(12)).foregroundStyle(palette.ink)
      }
      .lineLimit(1)
      GeometryReader { geometry in
        Capsule().fill(colour.opacity(0.85)).frame(width: max(3, geometry.size.width * share))
      }
      .frame(height: 3)
    }
  }
}

// MARK: - One sport

/// One sport's days in columns, oldest first, each as tall as its figure; an empty day a dash on the line.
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

/// Strength's muscles over the stretch on the figure.
private struct PeriodPicture: View {
  let reading: TrainingReading

  var body: some View {
    if let muscles = reading.period.muscles {
      BodyFigure(muscles: muscles)
    }
  }
}

/// Running, Strength, Cycling or Swimming over the stretch: the figure focused on large, the
/// others and its average beside it, its days in columns of that figure, and Strength's muscles on
/// the figure.
private struct SportTrainingView: View {
  let reading: TrainingReading
  let family: WidgetFamily
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let colour = palette.sport(reading.period.sport ?? "other", in: reading.entry.snapshot)
    switch family {
    case .systemSmall: small(palette, colour)
    case .systemLarge: large(palette, colour)
    default: medium(palette, colour)
    }
  }

  private func columns(_ colour: Color) -> some View {
    PeriodColumns(bars: reading.columns, colour: colour)
  }

  private func small(_ palette: Palette, _ colour: Color) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: reading.title)
      Text(reading.name).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1).padding(.top, 3)
      Spacer(minLength: 4)
      if reading.period.count == 0 {
        TrainingNone(text: reading.labels.trainingNone)
        Spacer(minLength: 4)
      } else {
        LeadFigure(figure: reading.lead)
        Text(reading.line)
          .font(.system(size: 11))
          .monospacedDigit()
          .foregroundStyle(palette.sub)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
        if reading.hasColumns {
          Spacer(minLength: 6)
          columns(colour).frame(height: 22)
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  @ViewBuilder
  private func medium(_ palette: Palette, _ colour: Color) -> some View {
    if reading.period.count > 0 && reading.hasPicture {
      pictured(palette, colour)
    } else {
      plainMedium(palette, colour)
    }
  }

  /// The medium with its picture: the small's figures beside it.
  private func pictured(_ palette: Palette, _ colour: Color) -> some View {
    HStack(spacing: 12) {
      PeriodPicture(reading: reading).frame(width: 116)
      VStack(alignment: .leading, spacing: 0) {
        WidgetHeader(title: reading.title)
        Text("\(reading.name) · \(reading.period.dates)")
          .font(.system(size: 11))
          .foregroundStyle(palette.sub)
          .lineLimit(1)
          .minimumScaleFactor(0.85)
          .padding(.top, 3)
        Spacer(minLength: 4)
        LeadFigure(figure: reading.lead)
        Text(reading.line)
          .font(.system(size: 11))
          .monospacedDigit()
          .foregroundStyle(palette.sub)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
        if reading.hasColumns {
          Spacer(minLength: 6)
          columns(colour).frame(height: 22)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func plainMedium(_ palette: Palette, _ colour: Color) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: "\(reading.title) · \(reading.name)") {
        Text(reading.period.dates).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1)
      }
      if reading.period.count == 0 {
        Spacer(minLength: 6)
        TrainingNone(text: reading.labels.trainingNone)
        Spacer(minLength: 6)
      } else {
        // A week has no columns: two more figures in their place.
        TrainingHead(lead: reading.lead, figures: reading.figures, most: reading.hasColumns ? 4 : 6)
          .padding(.top, 8)
        Spacer(minLength: 6)
        if reading.hasColumns { columns(colour).frame(height: 24) }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func large(_ palette: Palette, _ colour: Color) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: reading.title) {
        Text(reading.period.dates).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
      }
      Text(reading.name)
        .font(.system(size: 13, weight: .semibold))
        .foregroundStyle(palette.ink)
        .padding(.top, 6)
      if reading.period.count == 0 {
        Spacer(minLength: 6)
        TrainingNone(text: reading.labels.trainingNone)
        Spacer(minLength: 6)
      } else {
        if reading.hasPicture {
          // The figure and the muscles worked most take what the figures and the columns leave.
          TrainingHead(lead: reading.lead, figures: reading.figures, most: 4).padding(.top, 10)
          HStack(alignment: .top, spacing: 14) {
            PeriodPicture(reading: reading).frame(maxWidth: 150, maxHeight: .infinity, alignment: .top)
            if let worked = reading.period.worked, !worked.isEmpty {
              WorkedList(title: reading.labels.muscles, worked: worked)
            }
          }
          .frame(maxHeight: .infinity)
          .padding(.top, 14)
          if reading.hasColumns { columns(colour).frame(height: 36).padding(.top, 12) }
        } else if reading.hasColumns {
          TrainingHead(lead: reading.lead, figures: reading.figures, most: 6).padding(.top, 10)
          // The columns take what the figures leave.
          columns(colour).frame(minHeight: 72, maxHeight: .infinity).padding(.top, 14)
        } else {
          // A week: its figures take the room, larger.
          TrainingSpread(lead: reading.lead, figures: reading.figures).padding(.top, 14)
          Spacer(minLength: 0)
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}
