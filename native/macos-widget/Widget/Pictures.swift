// The pictures a session or a stretch draws beside its figures: a route's points (Latest session,
// drawn on its map in LastSessionWidget.swift), and the body figure with the muscles worked lit
// (Training, Latest session). Both from what the snapshot hands over; the figure's shapes from the
// Resources' Body.json (scripts/mac-widget-body.mjs, the Exercises Library's artwork).
import SwiftUI

// MARK: - Routes

/// Google's polyline encoding at five decimals, as [lat, lon]; what cannot be read is left out.
func decodedRoute(_ text: String) -> [(lat: Double, lon: Double)] {
  let bytes = Array(text.utf8)
  var points: [(lat: Double, lon: Double)] = []
  var index = 0
  var lat = 0
  var lon = 0
  func next() -> Int? {
    var shift = 0
    var result = 0
    var byte = 0
    repeat {
      guard index < bytes.count else { return nil }
      byte = Int(bytes[index]) - 63
      index += 1
      result |= (byte & 0x1f) << shift
      shift += 5
    } while byte >= 0x20
    return (result & 1) != 0 ? ~(result >> 1) : result >> 1
  }
  while index < bytes.count {
    guard let dLat = next(), let dLon = next() else { break }
    lat += dLat
    lon += dLon
    points.append((lat: Double(lat) / 1e5, lon: Double(lon) / 1e5))
  }
  return points
}

// MARK: - Body figure

/// The figure's two sides as the app draws them: each side's box, outline and muscles.
struct BodyArt {
  struct Side {
    /// What the side is fitted by: the outline's bounds.
    let box: CGRect
    let outline: Path
    let muscles: [String: Path]
  }

  let front: Side
  let back: Side

  static let shared: BodyArt? = load()

  private struct File: Decodable {
    struct Side: Decodable {
      let box: [Double]
      let outline: String
      let muscles: [String: [String]]
    }

    let front: Side
    let back: Side
  }

  private static func load() -> BodyArt? {
    guard
      let url = WidgetAssets.url("Body", "json"),
      let data = try? Data(contentsOf: url),
      let file = try? JSONDecoder().decode(File.self, from: data)
    else { return nil }
    func side(_ side: File.Side) -> Side? {
      guard side.box.count == 4 else { return nil }
      let outline = plainPath(side.outline)
      // Fitted by the figure itself, not the artwork's box, which leaves wide margins around it.
      let drawn = outline.boundingRect
      return Side(
        box: drawn.isEmpty
          ? CGRect(x: side.box[0], y: side.box[1], width: side.box[2], height: side.box[3])
          : drawn.insetBy(dx: -4, dy: -4),
        outline: outline,
        muscles: side.muscles.mapValues { shapes in
          var path = Path()
          for shape in shapes { path.addPath(plainPath(shape)) }
          return path
        })
    }
    guard let front = side(file.front), let back = side(file.back) else { return nil }
    return BodyArt(front: front, back: back)
  }

  /// A path written in absolute M, L, C, Q and Z, numbers apart by spaces.
  private static func plainPath(_ text: String) -> Path {
    var path = Path()
    let words = text.split(separator: " ")
    var at = 0
    func number() -> CGFloat {
      defer { at += 1 }
      return at < words.count ? CGFloat(Double(words[at]) ?? 0) : 0
    }
    func point() -> CGPoint { CGPoint(x: number(), y: number()) }
    while at < words.count {
      let command = words[at]
      at += 1
      switch command {
      case "M": path.move(to: point())
      case "L": path.addLine(to: point())
      case "C":
        let first = point()
        let second = point()
        path.addCurve(to: point(), control1: first, control2: second)
      case "Q":
        let control = point()
        path.addQuadCurve(to: point(), control: control)
      case "Z": path.closeSubpath()
      default: break
      }
    }
    return path
  }
}

/// One of the artwork's paths, fitted into the frame by its side's box.
private struct ArtShape: Shape {
  let path: Path
  let box: CGRect

  func path(in rect: CGRect) -> Path {
    let scale = min(rect.width / box.width, rect.height / box.height)
    let x = rect.minX + (rect.width - box.width * scale) / 2 - box.minX * scale
    let y = rect.minY + (rect.height - box.height * scale) / 2 - box.minY * scale
    return path.applying(CGAffineTransform(a: scale, b: 0, c: 0, d: scale, tx: x, ty: y))
  }
}

/// The Strength screen's heat ramp (strength.css, `--heat-1` to `--heat-5`), dark and light.
enum HeatRamp {
  private static let dark: [(Double, Double, Double, Double)] = [
    (107, 94, 75, 0.4), (149, 116, 55, 0.58), (186, 136, 39, 0.68), (208, 107, 33, 0.78), (213, 70, 40, 0.88),
  ]
  private static let light: [(Double, Double, Double, Double)] = [
    (214, 183, 126, 0.55), (217, 164, 70, 0.7), (219, 138, 42, 0.78), (208, 106, 38, 0.85), (184, 67, 42, 0.9),
  ]

  static func color(_ level: Int, _ scheme: ColorScheme) -> Color {
    let ramp = scheme == .dark ? dark : light
    let (red, green, blue, alpha) = ramp[min(max(level, 1), 5) - 1]
    return Color(.sRGB, red: red / 255, green: green / 255, blue: blue / 255, opacity: alpha)
  }
}

/// Every muscle, front and back, on the Exercises Library's figure: grey, or on the Strength
/// screen's heat ramp where it was worked; nothing where the figure could not be read.
struct BodyFigure: View {
  let muscles: [String: Int]
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let art = BodyArt.shared
    ZStack {
      RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.well)
      if let art {
        HStack(spacing: 6) {
          side(art.front, palette)
          side(art.back, palette)
        }
        .padding(8)
      }
    }
    // The well as wide as the two sides stand, so no frame leaves it empty beside them.
    .aspectRatio(art.map(BodyFigure.ratio) ?? 1, contentMode: .fit)
  }

  /// Width to height of the two sides side by side, with the well's margins.
  private static func ratio(_ art: BodyArt) -> CGFloat {
    art.front.box.width / art.front.box.height + art.back.box.width / art.back.box.height + 0.06
  }

  private func side(_ side: BodyArt.Side, _ palette: Palette) -> some View {
    // Untrained: a grey a step darker than the body, each muscle parted from the next by a hairline.
    let rest = palette.ink.opacity(scheme == .dark ? 0.24 : 0.2)
    return ZStack {
      ArtShape(path: side.outline, box: side.box).fill(palette.ink.opacity(0.1))
      ForEach(side.muscles.keys.sorted(), id: \.self) { muscle in
        if let path = side.muscles[muscle] {
          let level = muscles[muscle] ?? 0
          let shape = ArtShape(path: path, box: side.box)
          shape.fill(level > 0 ? HeatRamp.color(level, scheme) : rest)
            .overlay(shape.stroke(palette.well, lineWidth: 0.5))
        }
      }
    }
    .aspectRatio(side.box.width / side.box.height, contentMode: .fit)
  }
}

// MARK: - Strength lists

/// A heading over rows of one height, a hairline between them: as many rows as the room holds.
private struct FittedList<Item, Row: View>: View {
  let title: String
  let items: [Item]
  let rowHeight: CGFloat
  @ViewBuilder let row: (Item) -> Row
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 4) {
      Eyebrow(text: title)
      GeometryReader { geometry in
        let fits = max(1, Int(geometry.size.height / rowHeight))
        VStack(spacing: 0) {
          ForEach(Array(items.prefix(fits).enumerated()), id: \.offset) { index, item in
            row(item)
              .frame(height: rowHeight)
              .overlay(alignment: .top) {
                if index > 0 { Rectangle().fill(palette.line).frame(height: 0.5) }
              }
          }
        }
      }
    }
  }
}

/// A strength session's movements, each its name (and the step's own after it), its sets and its
/// top set: as many as fit.
struct ExerciseList: View {
  let title: String
  let exercises: [WidgetSnapshot.LastSession.Exercise]
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    FittedList(title: title, items: exercises, rowHeight: 24) { exercise in
      HStack(alignment: .firstTextBaseline, spacing: 8) {
        (Text(exercise.name).foregroundStyle(palette.ink)
          + Text(exercise.label.map { "  \($0)" } ?? "").foregroundStyle(palette.sub))
          .font(.system(size: 12, weight: .medium))
          .lineLimit(1)
          .frame(maxWidth: .infinity, alignment: .leading)
        Text(exercise.sets)
          .font(.system(size: 11))
          .monospacedDigit()
          .foregroundStyle(palette.sub)
          .lineLimit(1)
        Text(exercise.top)
          .font(.system(size: 12, weight: .medium))
          .monospacedDigit()
          .foregroundStyle(palette.ink)
          .lineLimit(1)
          .frame(minWidth: 64, alignment: .trailing)
      }
    }
  }
}

/// A stretch's most worked muscles, each its colour on the heat ramp, its name and its sets: as
/// many as fit.
struct WorkedList: View {
  let title: String
  let worked: [WidgetSnapshot.TrainingPeriod.Worked]
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    FittedList(title: title, items: worked, rowHeight: 22) { muscle in
      HStack(spacing: 8) {
        Circle().fill(HeatRamp.color(muscle.level, scheme)).frame(width: 8, height: 8)
        Text(muscle.name)
          .font(.system(size: 12, weight: .medium))
          .foregroundStyle(palette.ink)
          .lineLimit(1)
          .frame(maxWidth: .infinity, alignment: .leading)
        Text(muscle.sets)
          .font(.system(size: 11))
          .monospacedDigit()
          .foregroundStyle(palette.sub)
          .lineLimit(1)
      }
    }
  }
}
