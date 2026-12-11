// The widget probe: the smallest WidgetKit widget that shows what the app last
// handed it. It exists to learn whether macOS loads a widget from an app signed
// with the project's own certificate (no Apple team) — see CLAUDE.md beside it.
//
// The extension is sandboxed (WidgetKit requires it), so it cannot read the
// app's database. The app writes a JSON snapshot into this extension's own
// container instead: inside the sandbox, the home directory *is* that
// container, ~/Library/Containers/app.heraclesrecords.widget/Data.
import SwiftUI
import WidgetKit

struct Snapshot: Decodable {
  /// Milliseconds since 1970, as the app's `Date.now()` gives it.
  let updatedAt: Double
  let headline: String
  let detail: String?
}

struct ProbeEntry: TimelineEntry {
  let date: Date
  let snapshot: Snapshot?
  /// Why there is no snapshot, in the system's words, for the probe to report.
  let problem: String?
}

private func containerFile(_ name: String) -> URL {
  URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent(name)
}

/// Tells the app the extension has run, and where its home is; the app logs it.
private func writeHeartbeat() {
  let beat: [String: Any] = [
    "ranAt": Date().timeIntervalSince1970 * 1000,
    "home": NSHomeDirectory(),
  ]
  if let data = try? JSONSerialization.data(withJSONObject: beat) {
    try? data.write(to: containerFile("widget-heartbeat.json"), options: .atomic)
  }
}

private func readEntry() -> ProbeEntry {
  writeHeartbeat()
  do {
    let data = try Data(contentsOf: containerFile("heracles-widget.json"))
    let snapshot = try JSONDecoder().decode(Snapshot.self, from: data)
    return ProbeEntry(date: Date(), snapshot: snapshot, problem: nil)
  } catch {
    return ProbeEntry(date: Date(), snapshot: nil, problem: error.localizedDescription)
  }
}

struct ProbeProvider: TimelineProvider {
  func placeholder(in context: Context) -> ProbeEntry {
    ProbeEntry(date: Date(), snapshot: nil, problem: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (ProbeEntry) -> Void) {
    completion(readEntry())
  }

  // Without a reload from the app, WidgetKit asks again after this; the app's
  // reload (WidgetCenterBridge.swift, in its main process) shows a new snapshot
  // at once.
  func getTimeline(in context: Context, completion: @escaping (Timeline<ProbeEntry>) -> Void) {
    let next = Date().addingTimeInterval(15 * 60)
    completion(Timeline(entries: [readEntry()], policy: .after(next)))
  }
}

struct ProbeView: View {
  let entry: ProbeEntry

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text("Heracles Records")
        .font(.caption)
        .foregroundStyle(.secondary)
      if let snapshot = entry.snapshot {
        Text(snapshot.headline)
          .font(.headline)
        if let detail = snapshot.detail {
          Text(detail)
            .font(.caption)
        }
        Spacer(minLength: 0)
        Text(Date(timeIntervalSince1970: snapshot.updatedAt / 1000), style: .relative)
          .font(.caption2)
          .foregroundStyle(.secondary)
      } else {
        Text("No data yet")
          .font(.headline)
        if let problem = entry.problem {
          Text(problem)
            .font(.caption2)
            .foregroundStyle(.secondary)
            .lineLimit(4)
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .containerBackground(.fill.tertiary, for: .widget)
  }
}

@main
struct HeraclesWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HeraclesProbe", provider: ProbeProvider()) { entry in
      ProbeView(entry: entry)
    }
    .configurationDisplayName("Heracles Records")
    .description("Widget probe")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}
