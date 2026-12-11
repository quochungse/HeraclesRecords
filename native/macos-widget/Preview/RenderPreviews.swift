// Draws every widget from one snapshot into PNG pages, dark and light, with the
// widget's own views (Widget/*.swift) — no app, signing or desktop needed. Built
// and run by scripts/render-mac-widget-previews.sh.
//
//   RenderPreviews <snapshot.json> <out-folder> [ISO date the widget is read at]
//
// Pages 1–5 are every widget at every size, read at the date given (a Training
// widget at each stretch of days its setting offers). Page 6 is some of the same
// widgets read later, as the widget's own timeline moves them on without the
// app: recovery four hours on, and the next morning at 8:00.
import AppKit
import SwiftUI
import WidgetKit

private let small = CGSize(width: 170, height: 170)
private let medium = CGSize(width: 364, height: 170)
private let large = CGSize(width: 364, height: 382)

private struct Tile: View {
  let title: String
  let size: CGSize
  let content: AnyView
  @Environment(\.colorScheme) private var scheme

  init<Content: View>(_ title: String, _ size: CGSize, @ViewBuilder content: () -> Content) {
    self.title = title
    self.size = size
    self.content = AnyView(content())
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(title).font(.system(size: 11, weight: .medium)).foregroundStyle(.secondary)
      content
        .padding(16)
        .frame(width: size.width, height: size.height)
        .background(Palette.of(scheme).background)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .shadow(color: .black.opacity(0.18), radius: 10, y: 4)
    }
  }
}

private struct Page: View {
  let title: String
  let note: String
  let rows: [[Tile]]

  var body: some View {
    VStack(alignment: .leading, spacing: 22) {
      VStack(alignment: .leading, spacing: 4) {
        Text(title).font(.system(size: 18, weight: .semibold)).foregroundStyle(.primary)
        Text(note).font(.system(size: 12)).foregroundStyle(.secondary)
      }
      ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
        HStack(alignment: .top, spacing: 24) {
          ForEach(Array(row.enumerated()), id: \.offset) { _, tile in tile }
        }
      }
    }
    .padding(28)
  }
}

private func pages(now entry: HeraclesEntry, later: HeraclesEntry, morning: HeraclesEntry, at: String) -> [Page] {
  func training(
    _ days: Int, _ size: CGSize, _ family: WidgetFamily, _ name: String, _ entry: HeraclesEntry,
    sport: String = "all"
  ) -> Tile {
    let title = sport == "all" ? "Training" : TrainingWidgetView.title(sport, .english)
    return Tile("\(title) · \(days) days · \(name)", size) {
      TrainingWidgetView(entry: entry, family: family, days: days, sport: sport)
    }
  }
  let now = "Every widget as it reads at \(at)."
  return [
    Page(title: "Today", note: now, rows: [
      [
        Tile("Readiness · small", small) { ReadinessWidgetView(entry: entry, family: .systemSmall) },
        Tile("Readiness · medium", medium) { ReadinessWidgetView(entry: entry, family: .systemMedium) },
        Tile("Sleep · medium", medium) { SleepWidgetView(entry: entry, family: .systemMedium) },
        Tile("Latest milestone · small", small) { MilestoneWidgetView(entry: entry, family: .systemSmall) },
      ],
      [
        Tile("Coming up · small", small) { ComingUpWidgetView(entry: entry, family: .systemSmall) },
        Tile("Coming up · medium", medium) { ComingUpWidgetView(entry: entry, family: .systemMedium) },
        Tile("Coming up · large", large) { ComingUpWidgetView(entry: entry, family: .systemLarge) },
      ],
    ]),
    Page(title: "This week and the Labours", note: now, rows: [
      [
        Tile("This week · medium", medium) { WeekWidgetView(entry: entry, family: .systemMedium) },
        Tile("This week · large", large) { WeekWidgetView(entry: entry, family: .systemLarge) },
      ],
      [
        Tile("Labours · medium", medium) { LaboursWidgetView(entry: entry, family: .systemMedium) },
        Tile("Labours · large", large) { LaboursWidgetView(entry: entry, family: .systemLarge) },
      ],
    ]),
    Page(title: "Latest session and Training", note: now + " Training's stretch of days is its setting (Edit Widget).", rows: [
      [
        Tile("Latest session · medium", medium) { LastSessionWidgetView(entry: entry, family: .systemMedium) },
        Tile("Latest session · large", large) { LastSessionWidgetView(entry: entry, family: .systemLarge) },
      ],
      [training(30, small, .systemSmall, "small", entry), training(365, small, .systemSmall, "small", entry),
       training(30, medium, .systemMedium, "medium", entry)],
      [training(365, medium, .systemMedium, "medium", entry), training(30, large, .systemLarge, "large", entry)],
    ]),
    Page(title: "One sport", note: now + " Running, Strength, Cycling and Swimming are a widget each, 30 or 365 days.", rows: [
      [training(30, small, .systemSmall, "small", entry, sport: "run"),
       training(30, medium, .systemMedium, "medium", entry, sport: "run"),
       training(365, medium, .systemMedium, "medium", entry, sport: "run")],
      [training(365, small, .systemSmall, "small", entry, sport: "strength"),
       training(30, medium, .systemMedium, "medium", entry, sport: "strength"),
       training(365, medium, .systemMedium, "medium", entry, sport: "bike")],
      [training(30, small, .systemSmall, "small", entry, sport: "swim"),
       training(365, large, .systemLarge, "large", entry, sport: "run"),
       training(30, large, .systemLarge, "large", entry, sport: "swim")],
    ]),
    Page(title: "Running fitness and Running engine", note: now, rows: [
      [
        Tile("Running fitness · small", small) { RunningFitnessWidgetView(entry: entry, family: .systemSmall) },
        Tile("Running fitness · medium", medium) { RunningFitnessWidgetView(entry: entry, family: .systemMedium) },
        Tile("Running fitness · large", large) { RunningFitnessWidgetView(entry: entry, family: .systemLarge) },
      ],
      [
        Tile("Running engine · small", small) { RunningEngineWidgetView(entry: entry, family: .systemSmall) },
        Tile("Running engine · medium", medium) { RunningEngineWidgetView(entry: entry, family: .systemMedium) },
        Tile("Running engine · large", large) { RunningEngineWidgetView(entry: entry, family: .systemLarge) },
      ],
    ]),
    Page(
      title: "Later, without opening the app",
      note: "The same widgets, moved on by their own timeline: recovery four hours on; the rest the next morning at 8:00.",
      rows: [
        [
          Tile("Readiness · small · +4 h", small) { ReadinessWidgetView(entry: later, family: .systemSmall) },
          Tile("Readiness · medium · next morning", medium) { ReadinessWidgetView(entry: morning, family: .systemMedium) },
          Tile("Coming up · medium · next morning", medium) { ComingUpWidgetView(entry: morning, family: .systemMedium) },
        ],
        [
          Tile("This week · medium · next morning", medium) { WeekWidgetView(entry: morning, family: .systemMedium) },
          training(30, medium, .systemMedium, "medium · next morning", morning),
          training(30, small, .systemSmall, "small · next morning", morning, sport: "run"),
        ],
      ]),
  ]
}

@main
struct RenderPreviews {
  @MainActor
  static func main() throws {
    let arguments = CommandLine.arguments
    guard arguments.count >= 3 else {
      FileHandle.standardError.write("usage: RenderPreviews <snapshot.json> <out-folder> [ISO date]\n".data(using: .utf8)!)
      exit(2)
    }
    let data = try Data(contentsOf: URL(fileURLWithPath: arguments[1]))
    let snapshot = try JSONDecoder().decode(WidgetSnapshot.self, from: data)
    let date = arguments.count > 3 ? ISO8601DateFormatter().date(from: arguments[3]) ?? Date() : Date()
    let calendar = Calendar.current
    let morning = calendar.date(
      bySettingHour: 8, minute: 0, second: 0,
      of: calendar.date(byAdding: .day, value: 1, to: date) ?? date) ?? date
    let out = URL(fileURLWithPath: arguments[2], isDirectory: true)
    try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

    let stamp = DateFormatter()
    stamp.dateFormat = "EEE d MMM, HH:mm"
    let built = pages(
      now: HeraclesEntry(date: date, snapshot: snapshot),
      later: HeraclesEntry(date: date.addingTimeInterval(4 * 3600), snapshot: snapshot),
      morning: HeraclesEntry(date: morning, snapshot: snapshot),
      at: stamp.string(from: date))
    for (name, scheme, ground) in [
      ("dark", ColorScheme.dark, Color(white: 0.20)), ("light", ColorScheme.light, Color(white: 0.86)),
    ] {
      for (index, page) in built.enumerated() {
        let sheet = page
          .background(ground)
          .environment(\.colorScheme, scheme)
          .environment(\.locale, Locale(identifier: snapshot.locale))
        let renderer = ImageRenderer(content: sheet)
        renderer.scale = 2
        guard let image = renderer.nsImage, let tiff = image.tiffRepresentation,
          let bitmap = NSBitmapImageRep(data: tiff),
          let png = bitmap.representation(using: .png, properties: [:])
        else { throw CocoaError(.fileWriteUnknown) }
        let file = out.appendingPathComponent("widgets-\(index + 1)-\(name).png")
        try png.write(to: file)
        print(file.path)
      }
    }
  }
}
