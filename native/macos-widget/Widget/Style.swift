// The widget's palette and type, from the app's: dark is the app's dark theme,
// light its paper theme (src/styles.css). A colour that is data — a sport, a
// sleep stage, recovery — is the app's own value for it.
import AppKit
import SwiftUI

extension Color {
  /// "#rrggbb"; anything else is grey.
  init(hex: String) {
    var value: UInt64 = 0
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    guard digits.count == 6, Scanner(string: digits).scanHexInt64(&value) else {
      self = .gray
      return
    }
    self.init(
      .sRGB,
      red: Double((value >> 16) & 0xff) / 255,
      green: Double((value >> 8) & 0xff) / 255,
      blue: Double(value & 0xff) / 255)
  }
}

struct Palette {
  let background: Color
  let ink: Color
  let sub: Color
  let mute: Color
  let line: Color
  let chip: Color
  let well: Color
  let track: Color
  /// The app's accent, for words: today, the day that is next.
  let accent: Color
  let dark: Bool

  static func of(_ scheme: ColorScheme) -> Palette {
    scheme == .dark
      ? Palette(
        background: Color(hex: "#12171d"), ink: Color(hex: "#f5f5f7"), sub: Color(hex: "#a1a1a6"),
        mute: Color(hex: "#8a8a90"), line: .white.opacity(0.08), chip: .white.opacity(0.12),
        well: .white.opacity(0.05), track: .white.opacity(0.10), accent: Color(hex: "#e7b04c"),
        dark: true)
      : Palette(
        background: .white, ink: Color(hex: "#151a26"), sub: Color(hex: "#4a5265"),
        mute: Color(hex: "#61687a"), line: Color(hex: "#131a28").opacity(0.09),
        chip: Color(hex: "#131a28").opacity(0.14), well: Color(hex: "#131a28").opacity(0.04),
        track: Color(hex: "#131a28").opacity(0.09), accent: Color(hex: "#915e13"), dark: false)
  }

  /// Behind today's column: Overview's wash.
  var wash: Color { dark ? well : accent.opacity(0.08) }

  /// Overview's week blocks: done filled, planned hatched (`--overview-week-fill`, `-plan`).
  var weekFill: Color { dark ? accent.opacity(0.82) : Color(hex: "#d39a35") }
  var weekPlan: Color { dark ? accent.opacity(0.62) : Color(hex: "#b47a1f") }

  /// COROS's training status bands, Decreasing first, yellow through orange to red
  /// (`--overview-status-*`).
  func statusBand(_ band: Int) -> Color {
    let colours =
      dark
      ? ["#e6d23a", "#f2b632", "#f59a2f", "#f07b2a", "#e5484d"]
      : ["#c9b31c", "#dc9d16", "#e38318", "#e06413", "#d93d42"]
    return Color(hex: colours[min(colours.count - 1, max(0, band))])
  }

  /// The athlete's colour for a sport (Settings), else the app's default.
  func sport(_ sport: String, in snapshot: WidgetSnapshot?) -> Color {
    let defaults = [
      "strength": "#e5484d", "hiking": "#4c8dff", "run": "#2fbe91", "bike": "#e6b800",
      "swim": "#36c2f0", "climb": "#e07b39", "other": "#7fd8cf",
    ]
    return Color(hex: snapshot?.sportColors[sport] ?? defaults[sport] ?? defaults["other"]!)
  }

  /// `--sleep-*`: paper changes only awake.
  func sleepStage(_ key: String) -> Color {
    switch key {
    case "deep": return Color(hex: "#564dc0")
    case "light": return Color(hex: "#3570ff")
    case "rem": return Color(hex: "#7fbffd")
    default: return Color(hex: dark ? "#fefec7" : "#e3c94a")
    }
  }

  /// The score's band colour, as Overview's Sleep column draws it.
  func sleepTone(_ tone: String) -> Color {
    switch tone {
    case "low": return Color(hex: dark ? "#f87171" : "#b3261e")
    case "mid": return Color(hex: dark ? "#fb923c" : "#9a4d0b")
    case "good": return Color(hex: "#3570ff")
    case "high": return Color(hex: dark ? "#6ee7a8" : "#0f6f4b")
    default: return sub
    }
  }

  /// Recovery's colour, running with the figure as the body figure's does
  /// (`figureColourFor` over `--figure-*`): stops at 20, 60, 70 and 100, and
  /// 100 alone its own.
  func recovery(_ percent: Int) -> Color {
    let stops: [(Double, String)] =
      dark
      ? [(20, "#f87171"), (60, "#fb923c"), (70, "#d4e34c"), (100, "#6ee7a8")]
      : [(20, "#e5484d"), (60, "#f06d1f"), (70, "#c4b10e"), (100, "#20b26b")]
    let value = Double(min(100, max(0, percent)))
    if percent >= 100 { return Color(hex: dark ? "#46b8ff" : "#1f96ee") }
    guard let at = stops.firstIndex(where: { value <= $0.0 }), at > 0 else {
      return Color(hex: stops[0].1)
    }
    let (low, from) = stops[at - 1]
    let (high, to) = stops[at]
    let share = (value - low) / (high - low)
    let start = NSColor(Color(hex: from)).usingColorSpace(.sRGB) ?? .gray
    let end = NSColor(Color(hex: to)).usingColorSpace(.sRGB) ?? .gray
    return Color(nsColor: start.blended(withFraction: share, of: end) ?? start)
  }
}

extension Font {
  /// A figure: medium weight, digits of one width.
  static func figure(_ size: CGFloat) -> Font {
    .system(size: size, weight: .medium).monospacedDigit()
  }
}

/// A section's small capitals: "COMING UP".
struct Eyebrow: View {
  let text: String
  var color: Color? = nil
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    Text(text.uppercased())
      .font(.system(size: 10, weight: .semibold))
      .tracking(0.6)
      .foregroundStyle(color ?? Palette.of(scheme).sub)
      .lineLimit(1)
      .minimumScaleFactor(0.8)
  }
}

/// A plan's kind, or Done: "Long".
struct Chip: View {
  let text: String
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    Text(text)
      .font(.system(size: 10, weight: .semibold))
      .foregroundStyle(palette.sub)
      .lineLimit(1)
      .padding(.horizontal, 7)
      .padding(.vertical, 3)
      .overlay(Capsule().strokeBorder(palette.chip, lineWidth: 1))
      .fixedSize()
  }
}

/// Pictures carried in the extension's own Resources as PNG (scripts/build-mac-widget.sh): the
/// laurel, `Wreath`, and each labour's emblem, `Labour-lion`.
enum WidgetAssets {
  static func image(_ name: String) -> NSImage? {
    url(name, "png").flatMap { NSImage(contentsOf: $0) }
  }

  static func url(_ name: String, _ type: String) -> URL? {
    if let url = Bundle.main.url(forResource: name, withExtension: type) {
      return url
    }
    // The preview harness (scripts/render-mac-widget-previews.sh) points here.
    if let folder = ProcessInfo.processInfo.environment["HERACLES_WIDGET_ASSETS"] {
      let url = URL(fileURLWithPath: folder).appendingPathComponent("\(name).\(type)")
      return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }
    return nil
  }
}

/// The app's laurel without the icon's black tile (the share image's mark): the tile read as a
/// black square on a light widget.
enum AppIcon {
  static let image: NSImage? = WidgetAssets.image("Wreath")
}

/// The widget's head: the app's icon and its name for the widget.
struct WidgetHeader<Trailing: View>: View {
  let title: String
  @ViewBuilder var trailing: () -> Trailing

  /// The title is kept whole; what trails it (a date, "VO2 Max") goes first where both do not fit.
  var body: some View {
    ViewThatFits(in: .horizontal) {
      row(trailing: true)
      row(trailing: false)
    }
  }

  private func row(trailing shown: Bool) -> some View {
    HStack(spacing: 6) {
      if let icon = AppIcon.image {
        Image(nsImage: icon)
          .resizable()
          .interpolation(.high)
          .frame(width: 15, height: 15)
      }
      Eyebrow(text: title)
      Spacer(minLength: 4)
      if shown { trailing() }
    }
  }
}

extension WidgetHeader where Trailing == EmptyView {
  init(title: String) {
    self.init(title: title) { EmptyView() }
  }
}

/// A widget whose reading is there, with nothing in it yet: no session, no score, no VO2 max.
struct NoneYet: View {
  let title: String
  let text: String
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      WidgetHeader(title: title)
      Spacer(minLength: 0)
      Text(text)
        .font(.system(size: 13, weight: .semibold))
        .foregroundStyle(Palette.of(scheme).sub)
        .lineLimit(3)
      Spacer(minLength: 0)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// What a widget says when it has nothing to show: signed out, or no snapshot.
struct WidgetMessage: View {
  let title: String
  let entry: HeraclesEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 8) {
      WidgetHeader(title: title)
      Spacer(minLength: 0)
      Text(entry.snapshot?.signedIn == false ? entry.labels.connectFirst : entry.labels.openApp)
        .font(.system(size: 13, weight: .semibold))
        .foregroundStyle(palette.ink)
        .lineLimit(3)
      Spacer(minLength: 0)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// A figure over its name: "12.4 km" over "Distance".
struct FigureCell: View {
  let label: String
  let value: String
  var size: CGFloat = 14
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 1) {
      Text(value)
        .font(.figure(size))
        .tracking(-0.2)
        .foregroundStyle(palette.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.6)
      Text(label)
        .font(.system(size: 10))
        .foregroundStyle(palette.sub)
        .lineLimit(1)
        .minimumScaleFactor(0.8)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

/// Figures in rows of `columns`, each its value over its label.
struct FigureRows: View {
  let figures: [(label: String, value: String)]
  var columns = 2
  var size: CGFloat = 14
  var horizontalSpacing: CGFloat = 10
  var verticalSpacing: CGFloat = 6

  var body: some View {
    Grid(alignment: .leading, horizontalSpacing: horizontalSpacing, verticalSpacing: verticalSpacing) {
      ForEach(Array(stride(from: 0, to: figures.count, by: columns)), id: \.self) { index in
        GridRow {
          ForEach(index..<min(index + columns, figures.count), id: \.self) { at in
            FigureCell(label: figures[at].label, value: figures[at].value, size: size)
          }
        }
      }
    }
  }
}

/// Shares as one bar: each part as wide as its weight, a hairline apart.
struct ShareBar: View {
  let parts: [(weight: Double, color: Color)]
  var height: CGFloat = 6
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let shown = parts.filter { $0.weight > 0 }
    GeometryReader { geometry in
      let total = max(1, shown.reduce(0) { $0 + $1.weight })
      let gaps = CGFloat(max(0, shown.count - 1)) * 2
      HStack(spacing: 2) {
        ForEach(Array(shown.enumerated()), id: \.offset) { _, part in
          RoundedRectangle(cornerRadius: height / 2, style: .continuous)
            .fill(part.color)
            .frame(width: max(2, (geometry.size.width - gaps) * part.weight / total))
        }
      }
    }
    .frame(height: height)
    .background(
      shown.isEmpty
        ? RoundedRectangle(cornerRadius: height / 2, style: .continuous).fill(Palette.of(scheme).track) : nil)
  }
}

/// A progress bar: `ratio` of the track in the accent.
struct ProgressTrack: View {
  let ratio: Double
  var height: CGFloat = 4
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    GeometryReader { geometry in
      ZStack(alignment: .leading) {
        Capsule().fill(palette.track)
        Capsule().fill(palette.accent).frame(width: geometry.size.width * min(1, max(0, ratio)))
      }
    }
    .frame(height: height)
  }
}

/// Diagonal lines across a box, for what is planned: Overview's hatched blocks.
struct Hatch: Shape {
  var spacing: CGFloat = 4

  func path(in rect: CGRect) -> Path {
    var path = Path()
    var x = rect.minX - rect.height
    while x < rect.maxX {
      path.move(to: CGPoint(x: x, y: rect.maxY))
      path.addLine(to: CGPoint(x: x + rect.height, y: rect.minY))
      x += spacing
    }
    return path
  }
}

/// A labour's emblem as the Labours screen lights it: grey with no stage, its gold coming back
/// with each one, the rim warming with it, the third setting it glowing.
struct LabourEmblem: View {
  let id: String
  let reached: Int
  let size: CGFloat
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let stage = min(3, max(0, reached))
    let rim = [0.10, 0.25, 0.5, 1.0][stage]
    // `saturate`, `brightness` and `opacity` per stage, from recordsNotices.css.
    let light: (saturation: Double, brightness: Double, opacity: Double) =
      switch stage {
      case 0: (0, palette.dark ? -0.1 : 0.05, palette.dark ? 0.4 : 0.3)
      case 1: (0.75, palette.dark ? -0.14 : 0.03, palette.dark ? 1 : 0.7)
      case 2: (0.9, palette.dark ? -0.06 : 0.02, 1)
      default: (1, 0, 1)
      }
    ZStack {
      Circle().fill(palette.well)
      Circle().strokeBorder(palette.accent.opacity(rim), lineWidth: max(1, size * 0.045))
      if let image = WidgetAssets.image("Labour-\(id)") {
        Image(nsImage: image)
          .resizable()
          .interpolation(.high)
          .scaledToFit()
          .padding(size * 0.15)
          .saturation(light.saturation)
          .brightness(light.brightness)
          .opacity(light.opacity)
      }
    }
    .frame(width: size, height: size)
    .shadow(color: stage == 3 ? palette.accent.opacity(palette.dark ? 0.45 : 0.3) : .clear, radius: size * 0.12)
  }
}

/// A labour's three stages as dots, those reached in the accent.
struct StagePips: View {
  let reached: Int
  var size: CGFloat = 4
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    HStack(spacing: size * 0.75) {
      ForEach(0..<3, id: \.self) { stage in
        Circle()
          .fill(stage < reached ? palette.accent : palette.track)
          .frame(width: size, height: size)
      }
    }
  }
}
