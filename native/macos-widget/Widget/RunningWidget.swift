// Running fitness and Running engine: Personal's two running cards. COROS's
// score on its six levels with the four abilities behind it, and VO2 max on
// five ratings for the athlete's age and sex, with how it has moved. Small,
// medium and large each.
import SwiftUI
import WidgetKit

extension Palette {
  /// COROS's six Running Fitness levels, peach to dark rust (`--fitness-level-*`), on both themes.
  func fitnessLevel(_ index: Int) -> Color {
    let colours = ["#ffb357", "#ff9627", "#ff8e1f", "#d36914", "#a64b0a", "#793004"]
    return Color(hex: colours[min(colours.count - 1, max(0, index))])
  }

  /// The five VO2 max ratings, Poor to Superior (`--vo2-level-*`), on both themes; `level` 1–5.
  func vo2Level(_ level: Int) -> Color {
    let colours = ["#ff4f5f", "#ffb23f", "#3ee88e", "#4aa3ff", "#a77bff"]
    return Color(hex: colours[min(colours.count - 1, max(0, level - 1))])
  }

  /// `--warning-text`: a VO2 max that has gone down.
  var warning: Color { Color(hex: dark ? "#fb923c" : "#9a4d0b") }

  /// The dial's inner hairline (`.segmented-dial-track`).
  var dialTrack: Color { dark ? .white.opacity(0.05) : Color(hex: "#131a28").opacity(0.08) }
}

/// Personal's half dial (`SegmentedDial.tsx`): parts as long as their weights, a hairline apart,
/// the two ends rounded, a needle at `position` (0–1, left to right) and the figure on its centre line.
struct SegmentedDial: View {
  let weights: [Double]
  let colours: [Color]
  let position: Double?
  let value: String
  var valueSize: CGFloat = 28
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    Canvas { context, size in
      // Personal's geometry, on a 240 × 100 box.
      let scale = size.width / 240
      let centre = CGPoint(x: 120 * scale, y: 96 * scale)
      // Personal's ring is 5 wide; half as wide again here, where the dial is a few centimetres.
      let stroke = max(3, 7.5 * scale)
      func point(_ angle: Double, _ radius: Double) -> CGPoint {
        let radians = angle * Double.pi / 180
        let reach = CGFloat(radius) * scale
        return CGPoint(
          x: centre.x + reach * CGFloat(Foundation.cos(radians)),
          y: centre.y - reach * CGFloat(Foundation.sin(radians)))
      }
      func arc(_ from: Double, _ to: Double, _ radius: Double) -> Path {
        var path = Path()
        let steps = max(2, Int(abs(from - to)))
        for step in 0...steps {
          let at = point(from + (to - from) * Double(step) / Double(steps), radius)
          if step == 0 { path.move(to: at) } else { path.addLine(to: at) }
        }
        return path
      }
      context.stroke(arc(180, 0, 71), with: .color(palette.dialTrack), lineWidth: max(1, scale))
      let total = max(1, weights.reduce(0, +))
      var reached = 0.0
      for (index, weight) in weights.enumerated() {
        let from = 180 - reached / total * 180
        reached += weight
        let last = index == weights.count - 1
        let to = 180 - reached / total * 180 + (last ? 0 : 1)
        context.stroke(
          arc(from, to, 84), with: .color(colours[min(index, colours.count - 1)]),
          style: StrokeStyle(lineWidth: stroke, lineCap: .butt))
      }
      // The outer ends, rounded.
      if let first = colours.first, let last = colours.last {
        context.stroke(arc(180, 179.64, 84), with: .color(first), style: StrokeStyle(lineWidth: stroke, lineCap: .round))
        context.stroke(arc(0.36, 0, 84), with: .color(last), style: StrokeStyle(lineWidth: stroke, lineCap: .round))
      }
      if let position {
        let angle = 180 - min(1, max(0, position)) * 180
        var needle = Path()
        needle.move(to: CGPoint(x: 64, y: -1.9))
        needle.addLine(to: CGPoint(x: 81.5, y: -0.4))
        needle.addLine(to: CGPoint(x: 81.5, y: 0.4))
        needle.addLine(to: CGPoint(x: 64, y: 1.9))
        needle.closeSubpath()
        var placed = context
        placed.translateBy(x: centre.x, y: centre.y)
        placed.rotate(by: .degrees(-angle))
        placed.scaleBy(x: scale, y: scale)
        placed.fill(needle, with: .color(palette.ink))
      }
    }
    .aspectRatio(240 / 100, contentMode: .fit)
    .overlay(alignment: .bottom) {
      Text(value)
        .font(.figure(valueSize))
        .tracking(-0.5)
        .foregroundStyle(palette.ink)
        .lineLimit(1)
    }
  }
}

/// A score on the six levels: each level filled as far as the score reaches into it.
struct FitnessLevelBar: View {
  let score: Double
  let levels: [Double]
  var height: CGFloat = 4
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    GeometryReader { geometry in
      let gaps = CGFloat(max(0, levels.count - 1)) * 2
      let width = geometry.size.width - gaps
      HStack(spacing: 2) {
        ForEach(Array(levels.enumerated()), id: \.offset) { index, to in
          let from = index == 0 ? 0 : levels[index - 1]
          let share = min(1, max(0, (score - from) / max(1, to - from)))
          let part = width * (to - from) / max(1, levels.last ?? 100)
          ZStack(alignment: .leading) {
            Rectangle().fill(palette.track)
            Rectangle().fill(palette.fitnessLevel(index)).frame(width: part * share)
          }
          .frame(width: part)
          .clipShape(RoundedRectangle(cornerRadius: index == 0 || index == levels.count - 1 ? 2 : 0))
        }
      }
    }
    .frame(height: height)
  }
}

// MARK: - Running fitness

struct RunningFitnessWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let labels = entry.labels
    if entry.snapshot?.signedIn != true {
      WidgetMessage(title: labels.runningFitness, entry: entry)
    } else if let fitness = entry.snapshot?.runningFitness {
      if fitness.score == nil && fitness.abilities.isEmpty {
        NoneYet(title: labels.runningFitness, text: labels.runningFitnessNone)
      } else {
        switch family {
        case .systemSmall: small(fitness)
        case .systemLarge: large(fitness)
        default: medium(fitness)
        }
      }
    } else {
      WidgetMessage(title: labels.runningFitness, entry: entry)
    }
  }

  private func dial(_ fitness: WidgetSnapshot.RunningFitness, size: CGFloat) -> some View {
    let palette = Palette.of(scheme)
    var bounds = [0.0]
    bounds.append(contentsOf: fitness.levels)
    let weights = zip(bounds.dropFirst(), bounds).map { $0 - $1 }
    return SegmentedDial(
      weights: weights,
      colours: fitness.levels.indices.map { palette.fitnessLevel($0) },
      position: fitness.score.map { min(100, max(0, $0)) / 100 },
      value: fitness.scoreText ?? "–",
      valueSize: size)
  }

  private func small(_ fitness: WidgetSnapshot.RunningFitness) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: entry.labels.runningFitness)
      Spacer(minLength: 8)
      dial(fitness, size: 28)
      Spacer(minLength: 4)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func medium(_ fitness: WidgetSnapshot.RunningFitness) -> some View {
    VStack(alignment: .leading, spacing: 8) {
      WidgetHeader(title: entry.labels.runningFitness)
      HStack(alignment: .center, spacing: 16) {
        dial(fitness, size: 26).frame(width: 128)
        VStack(alignment: .leading, spacing: 5) {
          ForEach(Array(fitness.abilities.enumerated()), id: \.offset) { _, ability in
            AbilityRow(ability: ability, levels: fitness.levels, showsPace: false)
          }
        }
      }
      .frame(maxHeight: .infinity)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func large(_ fitness: WidgetSnapshot.RunningFitness) -> some View {
    let palette = Palette.of(scheme)
    return VStack(alignment: .leading, spacing: 10) {
      WidgetHeader(title: entry.labels.runningFitness)
      dial(fitness, size: 40).frame(width: 220).frame(maxWidth: .infinity)
      Rectangle().fill(palette.line).frame(height: 1)
      VStack(alignment: .leading, spacing: 10) {
        ForEach(Array(fitness.abilities.enumerated()), id: \.offset) { _, ability in
          AbilityRow(ability: ability, levels: fitness.levels, showsPace: true)
        }
      }
      Spacer(minLength: 0)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// "Endurance 82" over its six levels; on a large widget the pace it trains at under them.
private struct AbilityRow: View {
  let ability: WidgetSnapshot.RunningFitness.Ability
  let levels: [Double]
  let showsPace: Bool
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: showsPace ? 4 : 2) {
      HStack(alignment: .firstTextBaseline) {
        Text(ability.name).font(.system(size: showsPace ? 12 : 11)).foregroundStyle(palette.sub)
        Spacer(minLength: 4)
        Text(ability.text).font(.figure(showsPace ? 15 : 12)).foregroundStyle(palette.ink)
      }
      .lineLimit(1)
      FitnessLevelBar(score: ability.score, levels: levels, height: showsPace ? 5 : 4)
      if showsPace, let pace = ability.pace {
        Text(pace).font(.figure(10)).foregroundStyle(palette.mute).lineLimit(1)
      }
    }
  }
}

// MARK: - Running engine

struct RunningEngineWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let labels = entry.labels
    if entry.snapshot?.signedIn != true {
      WidgetMessage(title: labels.runningEngine, entry: entry)
    } else if let engine = entry.runningEngine {
      switch family {
      case .systemSmall: small(engine)
      case .systemLarge: large(engine)
      default: medium(engine)
      }
    } else if entry.snapshot?.runningEngine?.isEmpty == true {
      NoneYet(title: labels.runningEngine, text: labels.runningEngineNone)
    } else {
      // Not read yet, or nothing handed over for this day.
      WidgetMessage(title: labels.runningEngine, entry: entry)
    }
  }

  private func dial(_ engine: WidgetSnapshot.RunningEngine, size: CGFloat) -> some View {
    let palette = Palette.of(scheme)
    return SegmentedDial(
      weights: Array(repeating: 1, count: 5),
      colours: (1...5).map { palette.vo2Level($0) },
      position: engine.position,
      value: String(engine.value),
      valueSize: size)
  }

  private func levelName(_ engine: WidgetSnapshot.RunningEngine, size: CGFloat) -> some View {
    Text(engine.levelName)
      .font(.system(size: size, weight: .semibold))
      .foregroundStyle(Palette.of(scheme).vo2Level(engine.level))
      .lineLimit(1)
  }

  private func small(_ engine: WidgetSnapshot.RunningEngine) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: entry.labels.runningEngine)
      Spacer(minLength: 6)
      dial(engine, size: 28)
      levelName(engine, size: 12).frame(maxWidth: .infinity).padding(.top, 6)
      Spacer(minLength: 2)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func medium(_ engine: WidgetSnapshot.RunningEngine) -> some View {
    let labels = entry.labels
    return VStack(alignment: .leading, spacing: 8) {
      WidgetHeader(title: labels.runningEngine) { Eyebrow(text: "VO2 Max") }
      HStack(alignment: .center, spacing: 16) {
        VStack(spacing: 6) {
          dial(engine, size: 26)
          levelName(engine, size: 12)
        }
        .frame(width: 128)
        VStack(alignment: .leading, spacing: 8) {
          if let step = engine.lastStep {
            FigureCell(label: labels.vo2LastStep, value: step, size: 13)
          }
          FigureCell(label: labels.vo2Updated, value: engine.updated, size: 13)
          if let trend = engine.trend {
            PlateauBar(trend: trend, level: engine.level, captions: false)
          }
        }
      }
      .frame(maxHeight: .infinity)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func large(_ engine: WidgetSnapshot.RunningEngine) -> some View {
    let labels = entry.labels
    let palette = Palette.of(scheme)
    return VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: labels.runningEngine) { Eyebrow(text: "VO2 Max") }
      Spacer(minLength: 8)
      VStack(spacing: 6) {
        dial(engine, size: 44)
        levelName(engine, size: 14)
      }
      .frame(width: 250)
      .frame(maxWidth: .infinity)
      Spacer(minLength: 10)
      Rectangle().fill(palette.line).frame(height: 1)
      HStack(alignment: .top, spacing: 12) {
        FigureCell(label: labels.vo2LastStep, value: engine.lastStep ?? "–", size: 14)
        FigureCell(label: labels.vo2Updated, value: engine.updated, size: 14)
      }
      .padding(.top, 10)
      Spacer(minLength: 10)
      if let trend = engine.trend {
        PlateauBar(trend: trend, level: engine.level, captions: true)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// Personal's plateau bar: "Last 6 months +3", each level as long as it held, lit by how high it
/// stood, in the rating's colour; captions "47 · 33d" under those wide enough.
private struct PlateauBar: View {
  let trend: WidgetSnapshot.RunningEngine.Trend
  let level: Int
  let captions: Bool
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let tone = palette.vo2Level(level)
    VStack(alignment: .leading, spacing: 4) {
      HStack(alignment: .firstTextBaseline) {
        Text(trend.span).font(.system(size: 10)).foregroundStyle(palette.sub)
        Spacer(minLength: 4)
        Text(trend.delta)
          .font(.system(size: 11, weight: .bold).monospacedDigit())
          .foregroundStyle(trend.direction > 0 ? tone : trend.direction < 0 ? palette.warning : palette.sub)
      }
      .lineLimit(1)
      GeometryReader { geometry in
        let widths = widths(geometry.size.width)
        VStack(alignment: .leading, spacing: 4) {
          HStack(spacing: gap) {
            ForEach(Array(trend.plateaus.enumerated()), id: \.offset) { index, plateau in
              RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(tone.opacity(plateau.strength))
                .frame(width: widths[index])
                .shadow(
                  color: index == trend.plateaus.count - 1 && palette.dark ? tone.opacity(0.45) : .clear,
                  radius: 5)
            }
          }
          .frame(height: captions ? 10 : 8)
          if captions {
            HStack(spacing: gap) {
              ForEach(Array(trend.plateaus.enumerated()), id: \.offset) { index, plateau in
                Text(plateau.caption ?? "")
                  .font(.figure(10))
                  .foregroundStyle(palette.sub)
                  .lineLimit(1)
                  .frame(width: widths[index], alignment: .leading)
              }
            }
          }
        }
      }
      .frame(height: captions ? 26 : 8)
    }
  }

  /// Two points between plateaus, one when there are so many that two would crowd them out.
  private var gap: CGFloat { trend.plateaus.count > 24 ? 1 : 2 }

  /// Each plateau as wide as its share, a one-day plateau still seen; never wider than the bar,
  /// however many plateaus a long history holds.
  private func widths(_ total: CGFloat) -> [CGFloat] {
    let count = trend.plateaus.count
    guard count > 0 else { return [] }
    let room = max(0, total - CGFloat(count - 1) * gap)
    let floor = min(4, room / CGFloat(count))
    let raw = trend.plateaus.map { room * max(0, $0.share) }
    let short = raw.filter { $0 < floor }.count
    let longRoom = max(0, room - CGFloat(short) * floor)
    let longTotal = raw.filter { $0 >= floor }.reduce(0, +)
    return raw.map { $0 < floor ? floor : (longTotal > 0 ? $0 / longTotal * longRoom : 0) }
  }
}
