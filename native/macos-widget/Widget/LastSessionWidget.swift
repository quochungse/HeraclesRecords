// The latest session as its pane reads it: the route in the sport's colour on its map (a strength
// session's muscles on the body figure, and on the large its movements), the figures, the time in
// each heart rate zone (as a bar, no minutes; a strength session's sets by upper body, lower body
// and core instead) and the training effect. Of any sport, or of the one "Edit Widget" sets
// (WidgetSettings.swift). Medium and large.
import SwiftUI
import WidgetKit

struct LastSessionWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily
  var sport: WidgetSport = .all

  var body: some View {
    if entry.snapshot?.signedIn == true, let session = entry.lastSession(sport: sport.key) {
      if family == .systemLarge {
        LastSessionLargeView(entry: entry, session: session)
      } else {
        LastSessionMediumView(entry: entry, session: session)
      }
    } else if entry.snapshot?.signedIn == true {
      // The app sends nothing before the list is read: none here is none at all.
      if sport == .all {
        NoneYet(title: entry.labels.lastSession, text: entry.labels.lastSessionNone)
      } else {
        NoneYet(
          title: "\(entry.labels.lastSession) · \(TrainingWidgetView.title(sport, entry.labels))",
          text: entry.labels.lastSessionNoneSport)
      }
    } else {
      WidgetMessage(title: entry.labels.lastSession, entry: entry)
    }
  }
}

/// The route fitted to its box, north up and its shape kept, from a dot at the start, on the map
/// of its streets where one was drawn.
struct RouteDrawing: View {
  let track: String
  let color: Color
  var backdrop: MapBackdrop?
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let points = decodedRoute(track)
    GeometryReader { geometry in
      let frame = MapArea(points: points).map { MapFrame($0, in: geometry.size, inset: 12) }
      let placed = frame.map { frame in points.map { frame.place(lat: $0.lat, lon: $0.lon) } } ?? []
      ZStack {
        if let frame {
          MapBackdropLayer(backdrop: backdrop, frame: frame)
        }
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

/// The route where there is one, a strength session's muscles, else the sport's plate.
private struct SessionPicture: View {
  let entry: HeraclesEntry
  let session: WidgetSnapshot.LastSession
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let color = Palette.of(scheme).sport(session.sport, in: entry.snapshot)
    if let track = session.track, !track.isEmpty {
      RouteDrawing(track: track, color: color, backdrop: entry.backdrop)
    } else if let muscles = session.muscles, !muscles.isEmpty, BodyArt.shared != nil {
      BodyFigure(muscles: muscles)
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

/// A strength session's sets by region, as a bar in shades of the sport's colour with each
/// region's name and share under it.
private struct RegionSplit: View {
  let regions: [WidgetSnapshot.LastSession.Region]
  let color: Color
  var height: CGFloat = 6
  var size: CGFloat = 10
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    VStack(alignment: .leading, spacing: 5) {
      ShareBar(parts: regions.map { (weight: $0.sets, color: shade($0.region)) }, height: height)
      ViewThatFits(in: .horizontal) {
        legend(spacing: 12)
        legend(spacing: 7)
        // Longer names ("Unterkörper") stand under their shares.
        stacked.minimumScaleFactor(0.7)
      }
    }
  }

  private func legend(spacing: CGFloat) -> some View {
    let palette = Palette.of(scheme)
    return HStack(spacing: spacing) {
      ForEach(Array(regions.enumerated()), id: \.offset) { _, region in
        HStack(spacing: 4) {
          Circle().fill(shade(region.region)).frame(width: 6, height: 6)
          Text(region.name).font(.system(size: size)).foregroundStyle(palette.sub)
          Text(region.share).font(.figure(size)).foregroundStyle(palette.ink)
        }
        .lineLimit(1)
      }
    }
  }

  private var stacked: some View {
    let palette = Palette.of(scheme)
    return HStack(alignment: .top, spacing: 10) {
      ForEach(Array(regions.enumerated()), id: \.offset) { _, region in
        VStack(alignment: .leading, spacing: 0) {
          HStack(spacing: 4) {
            Circle().fill(shade(region.region)).frame(width: 6, height: 6)
            Text(region.share).font(.figure(size)).foregroundStyle(palette.ink)
          }
          Text(region.name).font(.system(size: size)).foregroundStyle(palette.sub)
        }
        .lineLimit(1)
      }
    }
  }

  private func shade(_ region: String) -> Color {
    switch region {
    case "upper": return color
    case "lower": return color.opacity(0.62)
    default: return color.opacity(0.36)
    }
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
    let brief = session.stats.filter(\.brief).map { (label: $0.label, value: $0.value) }
    HStack(spacing: 12) {
      SessionPicture(entry: entry, session: session).frame(width: 116)
      VStack(alignment: .leading, spacing: 0) {
        WidgetHeader(title: entry.labels.lastSession)
        SessionTitle(session: session, size: 14).padding(.top, 6)
        Spacer(minLength: 6)
        if let regions = session.regions {
          // The regions' names need the second row: the figures stand in one.
          FigureRows(figures: Array(brief.prefix(3)), columns: 3, horizontalSpacing: 8)
          Spacer(minLength: 6)
          RegionSplit(regions: regions, color: Palette.of(scheme).sport(session.sport, in: entry.snapshot))
        } else {
          FigureRows(figures: brief, horizontalSpacing: 8)
          if let zones = session.zones {
            Spacer(minLength: 6)
            ZoneShareBar(zones: zones)
          }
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
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: entry.labels.lastSession)
      if session.track == nil, session.muscles != nil || session.exercises != nil {
        strength
      } else {
        traced
      }
      Spacer(minLength: 8)
      zoneFoot
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  /// The route across the widget, the figures under it.
  @ViewBuilder private var traced: some View {
    SessionPicture(entry: entry, session: session)
      .frame(height: 112)
      .padding(.top, 8)
    SessionTitle(session: session, size: 16).padding(.top, 10)
    FigureRows(figures: stats(6), columns: 3, size: 16, verticalSpacing: 10).padding(.top, 10)
  }

  /// A strength session: the body figure beside its name and figures, its movements under them.
  @ViewBuilder private var strength: some View {
    HStack(alignment: .top, spacing: 14) {
      SessionPicture(entry: entry, session: session).frame(width: 118, height: 124)
      VStack(alignment: .leading, spacing: 0) {
        SessionTitle(session: session, size: 15)
        Spacer(minLength: 6)
        FigureRows(figures: stats(4), size: 16, verticalSpacing: 8)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    .frame(height: 124)
    .padding(.top, 8)
    if let exercises = session.exercises, !exercises.isEmpty {
      ExerciseList(title: entry.labels.exercises, exercises: exercises)
        .frame(maxHeight: .infinity)
        .padding(.top, 12)
    }
  }

  /// The session's first `most` figures.
  private func stats(_ most: Int) -> [(label: String, value: String)] {
    session.stats.prefix(most).map { (label: $0.label, value: $0.value) }
  }

  /// Time in each zone, or a strength session's regions, and the training effect, at the foot.
  @ViewBuilder private var zoneFoot: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    if let regions = session.regions {
      footHead(labels.muscleSplit)
      RegionSplit(regions: regions, color: palette.sport(session.sport, in: entry.snapshot), height: 8, size: 11)
        .padding(.top, 6)
    } else if let zones = session.zones {
      footHead(labels.timeInZones)
      ZoneShareBar(zones: zones, height: 8).padding(.top, 6)
    } else if let effect = session.effect {
      Text(effect).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
    }
  }

  /// What the bar under it weighs, the training effect beside it.
  private func footHead(_ title: String) -> some View {
    HStack(alignment: .firstTextBaseline) {
      Eyebrow(text: title)
      Spacer(minLength: 6)
      if let effect = session.effect {
        Text(effect)
          .font(.system(size: 10))
          .foregroundStyle(Palette.of(scheme).sub)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
      }
    }
  }
}
