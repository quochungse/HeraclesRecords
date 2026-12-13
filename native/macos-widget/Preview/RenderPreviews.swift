// Draws every widget from one snapshot into PNG pages, dark and light, with the
// widget's own views (Widget/*.swift) — no app, signing or desktop needed. Built
// and run by scripts/render-mac-widget-previews.sh.
//
//   RenderPreviews <snapshot.json> <out-folder> [ISO date the widget is read at]
//
// Pages 1–6 are every widget at every size, read at the date given (Training and
// Latest session at the settings "Edit Widget" offers). Page 7 is some of the same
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

private func pages(
  now entry: HeraclesEntry, later: HeraclesEntry, morning: HeraclesEntry, at: String, maps: [String: MapBackdrop]
) -> [Page] {
  func training(
    _ size: CGSize, _ family: WidgetFamily, _ entry: HeraclesEntry, _ sport: WidgetSport = .all,
    _ stretch: TrainingStretch = .month, _ focus: TrainingFocus = .automatic, note: String = ""
  ) -> Tile {
    let settings = TrainingSettings(sport: sport, stretch: stretch, focus: focus)
    let focusName = focus == .automatic ? "" : " · \(focus.name.key)"
    let title = "\(TrainingWidgetView.title(sport, .english)) · \(stretch.days) days\(focusName)\(note)"
    return Tile(title, size) { TrainingWidgetView(entry: entry, family: family, settings: settings) }
  }
  func lastSession(_ size: CGSize, _ family: WidgetFamily, _ sport: WidgetSport) -> Tile {
    let name = sport == .all ? "any sport" : TrainingWidgetView.title(sport, .english)
    let entry = HeraclesEntry(
      date: entry.date, snapshot: entry.snapshot, backdrop: maps["last-\(sport.key)-\(family == .systemLarge)"])
    return Tile("Latest session · \(name)", size) { LastSessionWidgetView(entry: entry, family: family, sport: sport) }
  }
  let now = "Every widget as it reads at \(at)."
  let settings = " Sport, period and focus are Training's settings (Edit Widget)."
  return [
    Page(title: "Today", note: now, rows: [
      [
        Tile("Readiness · small", small) { ReadinessWidgetView(entry: entry, family: .systemSmall) },
        Tile("Readiness · medium", medium) { ReadinessWidgetView(entry: entry, family: .systemMedium) },
        Tile("Sleep · medium", medium) { SleepWidgetView(entry: entry, family: .systemMedium) },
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
    Page(title: "Latest session", note: now + " Its sport is its setting (Edit Widget).", rows: [
      [lastSession(medium, .systemMedium, .all), lastSession(large, .systemLarge, .all)],
      [lastSession(medium, .systemMedium, .run), lastSession(medium, .systemMedium, .strength)],
      [lastSession(medium, .systemMedium, .bike), lastSession(medium, .systemMedium, .swim)],
      [lastSession(large, .systemLarge, .run), lastSession(large, .systemLarge, .strength)],
    ]),
    Page(title: "Training, every sport", note: now + settings, rows: [
      [training(small, .systemSmall, entry, .all, .week), training(small, .systemSmall, entry),
       training(small, .systemSmall, entry, .all, .year, .load), training(small, .systemSmall, entry, .all, .month, .sessions)],
      [training(medium, .systemMedium, entry, .all, .week), training(medium, .systemMedium, entry, .all, .year, .distance)],
      [training(large, .systemLarge, entry), training(large, .systemLarge, entry, .all, .year, .load)],
    ]),
    Page(title: "Training, one sport", note: now + settings, rows: [
      [training(small, .systemSmall, entry, .run, .week),
       training(medium, .systemMedium, entry, .run),
       training(medium, .systemMedium, entry, .run, .year, .ascent)],
      [training(small, .systemSmall, entry, .strength, .year),
       training(medium, .systemMedium, entry, .strength, .month, .load),
       training(medium, .systemMedium, entry, .strength, .week)],
      [training(small, .systemSmall, entry, .swim, .month, .sessions),
       training(large, .systemLarge, entry, .run, .year),
       training(large, .systemLarge, entry, .run, .week)],
      [training(medium, .systemMedium, entry, .run, .week),
       training(large, .systemLarge, entry, .strength, .month),
       training(large, .systemLarge, entry, .strength, .week)],
    ]),
    Page(title: "Running fitness and VO2 max", note: now, rows: [
      [
        Tile("Running fitness · small", small) { RunningFitnessWidgetView(entry: entry, family: .systemSmall) },
        Tile("Running fitness · medium", medium) { RunningFitnessWidgetView(entry: entry, family: .systemMedium) },
      ],
      [
        Tile("VO2 max · small", small) { RunningEngineWidgetView(entry: entry, family: .systemSmall) },
        Tile("VO2 max · medium", medium) { RunningEngineWidgetView(entry: entry, family: .systemMedium) },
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
          training(medium, .systemMedium, morning, note: " · next morning"),
          training(small, .systemSmall, morning, .run, .week, note: " · next morning"),
        ],
      ]),
  ]
}

@main
struct RenderPreviews {
  @MainActor
  static func main() async throws {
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

    // The maps under the latest sessions' routes, as each placed widget's timeline draws them (MapBackdrop.swift).
    let today = HeraclesEntry(date: date, snapshot: snapshot)
    var maps: [String: MapBackdrop] = [:]
    for sport in WidgetSport.allCases {
      if let area = today.lastSession(sport: sport.key)?.track.flatMap({ MapArea(points: decodedRoute($0)) }) {
        for wide in [false, true] {
          maps["last-\(sport.key)-\(wide)"] = await MapBackdrop.make(for: area, wide: wide)
        }
      }
    }

    let stamp = DateFormatter()
    stamp.dateFormat = "EEE d MMM, HH:mm"
    let built = pages(
      now: today,
      later: HeraclesEntry(date: date.addingTimeInterval(4 * 3600), snapshot: snapshot),
      morning: HeraclesEntry(date: morning, snapshot: snapshot),
      at: stamp.string(from: date),
      maps: maps)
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
