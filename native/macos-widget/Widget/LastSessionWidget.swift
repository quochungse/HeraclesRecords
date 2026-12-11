// The latest session as its pane reads it: the route in the sport's colour, the figures, the
// time in each heart rate zone (as a bar, no minutes) and the training effect. Medium and large.
import SwiftUI
import WidgetKit

struct LastSessionWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily

  var body: some View {
    if entry.snapshot?.signedIn == true, let session = entry.snapshot?.lastSession {
      if family == .systemLarge {
        LastSessionLargeView(entry: entry, session: session)
      } else {
        LastSessionMediumView(entry: entry, session: session)
      }
    } else if entry.snapshot?.signedIn == true {
      // The app sends nothing before the list is read: none here is none at all.
      NoneYet(title: entry.labels.lastSession, text: entry.labels.lastSessionNone)
    } else {
      WidgetMessage(title: entry.labels.lastSession, entry: entry)
    }
  }
}

/// The route fitted to its box, north up and its shape kept, from a dot at the start.
struct RouteDrawing: View {
  let points: [[Double]]
  let color: Color
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    GeometryReader { geometry in
      let placed = fitted(in: geometry.size, inset: 10)
      ZStack {
        line(placed).stroke(palette.background.opacity(0.9), style: StrokeStyle(lineWidth: 5, lineCap: .round, lineJoin: .round))
        line(placed).stroke(color, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
        if let start = placed.first {
          Circle()
            .fill(color)
            .overlay(Circle().strokeBorder(palette.background, lineWidth: 1.5))
            .frame(width: 8, height: 8)
            .position(start)
        }
        if let end = placed.last, placed.count > 1 {
          Circle()
            .fill(palette.background)
            .overlay(Circle().strokeBorder(color, lineWidth: 2))
            .frame(width: 8, height: 8)
            .position(end)
        }
      }
    }
    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.well))
    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
  }

  private func line(_ placed: [CGPoint]) -> Path {
    var path = Path()
    if let first = placed.first {
      path.move(to: first)
      for point in placed.dropFirst() { path.addLine(to: point) }
    }
    return path
  }

  /// The points' own bounds scaled to fill the box, centred.
  private func fitted(in size: CGSize, inset: CGFloat) -> [CGPoint] {
    let xs = points.compactMap { $0.first }
    let ys = points.compactMap { $0.count > 1 ? $0[1] : nil }
    guard let minX = xs.min(), let maxX = xs.max(), let minY = ys.min(), let maxY = ys.max() else { return [] }
    let width = max(maxX - minX, 0.0001)
    let height = max(maxY - minY, 0.0001)
    let scale = min((size.width - inset * 2) / width, (size.height - inset * 2) / height)
    let offsetX = (size.width - width * scale) / 2
    let offsetY = (size.height - height * scale) / 2
    return points.compactMap { point in
      guard point.count > 1 else { return nil }
      return CGPoint(x: offsetX + (point[0] - minX) * scale, y: offsetY + (point[1] - minY) * scale)
    }
  }
}

/// Where a session has no route (indoors, strength): its sport's figure where the map would be.
struct SportPlate: View {
  let sport: String
  let color: Color
  @Environment(\.colorScheme) private var scheme

  private var symbol: String {
    switch sport {
    case "run": return "figure.run"
    case "bike": return "figure.outdoor.cycle"
    case "swim": return "figure.pool.swim"
    case "strength": return "dumbbell.fill"
    case "hiking": return "figure.hiking"
    case "climb": return "figure.climbing"
    default: return "figure.mixed.cardio"
    }
  }

  var body: some View {
    let palette = Palette.of(scheme)
    ZStack {
      RoundedRectangle(cornerRadius: 12, style: .continuous).fill(palette.well)
      Image(systemName: symbol)
        .font(.system(size: 34, weight: .medium))
        .foregroundStyle(color)
    }
  }
}

/// The route where there is one, else the sport's plate.
private struct SessionPicture: View {
  let entry: HeraclesEntry
  let session: WidgetSnapshot.LastSession
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let color = Palette.of(scheme).sport(session.sport, in: entry.snapshot)
    if let route = session.route, route.count > 1 {
      RouteDrawing(points: route, color: color)
    } else {
      SportPlate(sport: session.sport, color: color)
    }
  }
}

/// Time in each heart rate zone, Z1 first, in the zone bar's colours.
struct ZoneShareBar: View {
  let zones: [WidgetSnapshot.LastSession.Zone]
  var height: CGFloat = 6

  var body: some View {
    ShareBar(parts: zones.map { (weight: $0.seconds, color: Color(hex: $0.color)) }, height: height)
  }
}

/// The session's sport and when, and its name.
private struct SessionTitle: View {
  let session: WidgetSnapshot.LastSession
  let size: CGFloat
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 2) {
      Text(session.when).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1)
      Text(session.title)
        .font(.system(size: size, weight: .semibold))
        .foregroundStyle(palette.ink)
        .lineLimit(1)
        .minimumScaleFactor(0.85)
    }
  }
}

struct LastSessionMediumView: View {
  let entry: HeraclesEntry
  let session: WidgetSnapshot.LastSession
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let brief = session.stats.filter(\.brief)
    HStack(spacing: 12) {
      SessionPicture(entry: entry, session: session).frame(width: 116)
      VStack(alignment: .leading, spacing: 0) {
        WidgetHeader(title: entry.labels.lastSession)
        SessionTitle(session: session, size: 14).padding(.top, 6)
        Spacer(minLength: 6)
        Grid(alignment: .leading, horizontalSpacing: 8, verticalSpacing: 6) {
          ForEach(Array(stride(from: 0, to: brief.count, by: 2)), id: \.self) { index in
            GridRow {
              FigureCell(label: brief[index].label, value: brief[index].value)
              if index + 1 < brief.count {
                FigureCell(label: brief[index + 1].label, value: brief[index + 1].value)
              }
            }
          }
        }
        if let zones = session.zones {
          Spacer(minLength: 6)
          ZoneShareBar(zones: zones)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct LastSessionLargeView: View {
  let entry: HeraclesEntry
  let session: WidgetSnapshot.LastSession
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    let stats = Array(session.stats.prefix(6))
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: labels.lastSession)
      SessionPicture(entry: entry, session: session)
        .frame(height: 112)
        .padding(.top, 8)
      SessionTitle(session: session, size: 16).padding(.top, 10)
      Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 10) {
        ForEach(Array(stride(from: 0, to: stats.count, by: 3)), id: \.self) { index in
          GridRow {
            ForEach(index..<min(index + 3, stats.count), id: \.self) { at in
              FigureCell(label: stats[at].label, value: stats[at].value, size: 16)
            }
          }
        }
      }
      .padding(.top, 10)
      Spacer(minLength: 8)
      if let zones = session.zones {
        HStack(alignment: .firstTextBaseline) {
          Eyebrow(text: labels.timeInZones)
          Spacer(minLength: 6)
          if let effect = session.effect {
            Text(effect).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1).minimumScaleFactor(0.8)
          }
        }
        ZoneShareBar(zones: zones, height: 8).padding(.top, 6)
      } else if let effect = session.effect {
        Text(effect).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}
