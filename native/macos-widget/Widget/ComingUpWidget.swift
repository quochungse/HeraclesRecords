// Coming up: today's session and the days after it (Overview's Coming up).
// Small, medium and large; each day handed over is read on its own day.
import SwiftUI
import WidgetKit

/// A session's mark: its sport's dot, or a check once done.
struct SessionMark: View {
  let session: WidgetSnapshot.Session
  let snapshot: WidgetSnapshot?
  var size: CGFloat = 8
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let color = Palette.of(scheme).sport(session.sport, in: snapshot)
    if session.done {
      Image(systemName: "checkmark.circle.fill")
        .font(.system(size: size + 3, weight: .semibold))
        .foregroundStyle(color)
    } else {
      Circle().fill(color).frame(width: size, height: size)
    }
  }
}

/// A plan's steps as one bar: the work in its sport's colour, warm-up and
/// cool-down lighter, a rest as the track.
struct StepBar: View {
  let steps: [WidgetSnapshot.Session.Step]
  let color: Color
  @Environment(\.colorScheme) private var scheme

  static func color(of kind: String, sport: Color, palette: Palette) -> Color {
    switch kind {
    case "training": return sport
    case "warmup", "cooldown": return sport.opacity(0.45)
    default: return palette.chip
    }
  }

  var body: some View {
    let palette = Palette.of(scheme)
    let spacing: CGFloat = steps.count > 16 ? 1 : 2
    GeometryReader { geometry in
      let total = max(1, steps.reduce(0) { $0 + $1.weight })
      let room = geometry.size.width - CGFloat(max(0, steps.count - 1)) * spacing
      HStack(spacing: spacing) {
        ForEach(Array(steps.enumerated()), id: \.offset) { _, step in
          RoundedRectangle(cornerRadius: 2, style: .continuous)
            .fill(StepBar.color(of: step.kind, sport: color, palette: palette))
            .frame(width: max(2, room * step.weight / total))
        }
      }
    }
    .frame(height: 8)
  }
}

/// One session as a row: its day, its mark, what it is, and its kind.
struct SessionRow: View {
  let session: WidgetSnapshot.Session
  let entry: HeraclesEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    // "Today" and "Tomorrow" are said before the figures, and given up first when the figures
    // would be cut: the day is in the column already, as a weekday is.
    let when = session.when == session.weekday ? nil : session.when
    let meta = [when, session.stats].compactMap { $0 }.joined(separator: " · ")
    let figures = session.stats ?? ""
    HStack(spacing: 10) {
      VStack(alignment: .leading, spacing: 0) {
        Text(session.weekday.uppercased())
          .font(.system(size: 10, weight: .semibold))
          .tracking(0.6)
          .foregroundStyle(session.day == entry.comingUpDay?.day ? palette.accent : palette.sub)
        Text(session.dayOfMonth).font(.figure(14)).foregroundStyle(palette.ink)
      }
      .lineLimit(1)
      .frame(width: 36, alignment: .leading)
      SessionMark(session: session, snapshot: entry.snapshot)
        .frame(width: 12)
      VStack(alignment: .leading, spacing: 0) {
        Text(session.title)
          .font(.system(size: 13, weight: .semibold))
          .foregroundStyle(palette.ink)
        if !meta.isEmpty {
          ViewThatFits(in: .horizontal) {
            metaText(meta, palette)
            if !figures.isEmpty { metaText(figures, palette) }
          }
        }
      }
      .lineLimit(1)
      Spacer(minLength: 4)
      if session.done {
        Chip(text: entry.labels.done)
      } else if let tag = session.tag {
        Chip(text: tag)
      }
    }
  }

  private func metaText(_ text: String, _ palette: Palette) -> some View {
    Text(text).font(.system(size: 11)).monospacedDigit().foregroundStyle(palette.sub).lineLimit(1)
  }
}

/// Rows with a hairline between them.
struct SessionRows: View {
  let sessions: [WidgetSnapshot.Session]
  let entry: HeraclesEntry
  var padding: CGFloat = 4
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 0) {
      ForEach(Array(sessions.enumerated()), id: \.offset) { index, session in
        if index > 0 {
          Rectangle().fill(palette.line).frame(height: 1)
        }
        SessionRow(session: session, entry: entry)
          .padding(.vertical, padding)
      }
    }
  }
}

struct ComingUpSmallView: View {
  let entry: HeraclesEntry
  let day: WidgetSnapshot.ComingUpDay
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    if let session = day.next ?? day.lead {
      VStack(alignment: .leading, spacing: 0) {
        HStack(spacing: 6) {
          SessionMark(session: session, snapshot: entry.snapshot)
          Eyebrow(text: session.when, color: palette.accent)
          Spacer(minLength: 4)
          Text("\(session.weekday) \(session.dayOfMonth)")
            .font(.system(size: 10, weight: .semibold))
            .foregroundStyle(palette.mute)
            .lineLimit(1)
        }
        Text(session.title)
          .font(.system(size: 18, weight: .semibold))
          .foregroundStyle(palette.ink)
          .lineLimit(2)
          .minimumScaleFactor(0.85)
          .padding(.top, 8)
        if session.done || session.tag != nil {
          Chip(text: session.done ? labels.done : session.tag ?? "")
            .padding(.top, 6)
        }
        Spacer(minLength: 4)
        if let first = session.figures?.first {
          Text(first.value).font(.figure(22)).tracking(-0.4).foregroundStyle(palette.ink).lineLimit(1)
          let rest = (session.figures ?? []).dropFirst().map(\.value).joined(separator: " · ")
          if !rest.isEmpty {
            Text(rest).font(.system(size: 11)).monospacedDigit().foregroundStyle(palette.sub).lineLimit(1)
          }
        } else if let stats = session.stats {
          Text(stats).font(.system(size: 13, weight: .medium)).monospacedDigit().foregroundStyle(palette.ink)
            .lineLimit(2)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    } else {
      VStack(alignment: .leading, spacing: 4) {
        WidgetHeader(title: labels.comingUp)
        Spacer(minLength: 0)
        Eyebrow(text: labels.today, color: palette.accent)
        Text(labels.restDay).font(.system(size: 18, weight: .semibold)).foregroundStyle(palette.ink)
        Text(labels.nothingNext).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(3)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
  }
}

struct ComingUpMediumView: View {
  let entry: HeraclesEntry
  let day: WidgetSnapshot.ComingUpDay
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    let rows = Array((day.today + day.later).prefix(3))
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 8) {
        WidgetHeader(title: labels.comingUp)
        if let ahead = day.ahead {
          Text(ahead).font(.system(size: 11)).monospacedDigit().foregroundStyle(palette.sub).lineLimit(1)
            .layoutPriority(1)
        }
      }
      if rows.isEmpty {
        Spacer(minLength: 0)
        Text(labels.restDay).font(.system(size: 18, weight: .semibold)).foregroundStyle(palette.ink)
        Text(labels.nothingNext).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(2)
        Spacer(minLength: 0)
      } else {
        if day.today.isEmpty {
          Text("\(labels.today) · \(labels.restDay)")
            .font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
        }
        SessionRows(sessions: rows, entry: entry, padding: 3)
        Spacer(minLength: 0)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct ComingUpLargeView: View {
  let entry: HeraclesEntry
  let day: WidgetSnapshot.ComingUpDay
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    // Today's others go before the days after, under the card.
    let leadIndex = day.today.firstIndex(where: { !$0.done }) ?? 0
    let others = day.today.enumerated().filter { $0.offset != leadIndex }.map(\.element)
    let rows = Array((others + day.later).prefix(3))
    VStack(alignment: .leading, spacing: 12) {
      HStack(spacing: 8) {
        WidgetHeader(title: labels.comingUp)
        if let ahead = day.ahead {
          Text(ahead).font(.system(size: 11)).monospacedDigit().foregroundStyle(palette.sub).lineLimit(1)
            .layoutPriority(1)
        }
      }
      TodayCard(entry: entry, day: day)
      VStack(alignment: .leading, spacing: 0) {
        Eyebrow(text: labels.nextDays).padding(.bottom, 2)
        if rows.isEmpty {
          Text(labels.nothingNext).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(2)
            .padding(.top, 4)
        } else {
          SessionRows(sessions: rows, entry: entry, padding: 5)
        }
      }
      Spacer(minLength: 0)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// Today in the large widget: the session to do (else the one done) with its
/// figures and steps, or the rest day.
struct TodayCard: View {
  let entry: HeraclesEntry
  let day: WidgetSnapshot.ComingUpDay
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 10) {
      head(palette)
      if let lead = day.lead {
        if let figures = lead.figures, !figures.isEmpty {
          FigureGrid(figures: figures)
        }
        if let steps = lead.steps, !steps.isEmpty {
          StepsBlock(session: lead, steps: steps, snapshot: entry.snapshot)
        }
      }
    }
    .padding(12)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(palette.well))
  }

  @ViewBuilder
  private func head(_ palette: Palette) -> some View {
    let labels = entry.labels
    VStack(alignment: .leading, spacing: 3) {
      Eyebrow(text: "\(labels.today) · \(day.dateLabel)", color: palette.accent)
      if let lead = day.lead {
        HStack(spacing: 8) {
          SessionMark(session: lead, snapshot: entry.snapshot)
          Text(lead.title)
            .font(.system(size: 18, weight: .semibold))
            .foregroundStyle(palette.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.85)
          Spacer(minLength: 4)
          if lead.done {
            Chip(text: labels.done)
          } else if let tag = lead.tag {
            Chip(text: tag)
          }
        }
      } else {
        Text(labels.restDay).font(.system(size: 18, weight: .semibold)).foregroundStyle(palette.ink)
        Text(labels.noneToday).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(2)
      }
    }
  }
}

/// A session's figures side by side: Distance, Time, Load.
struct FigureGrid: View {
  let figures: [WidgetSnapshot.Session.Figure]
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    HStack(alignment: .top, spacing: 8) {
      ForEach(Array(figures.prefix(3).enumerated()), id: \.offset) { _, figure in
        VStack(alignment: .leading, spacing: 1) {
          Eyebrow(text: figure.label, color: palette.mute)
          Text(figure.value)
            .font(.figure(18))
            .tracking(-0.4)
            .foregroundStyle(palette.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
  }
}

/// The plan's steps: the bar, and under it what each part is.
struct StepsBlock: View {
  let session: WidgetSnapshot.Session
  let steps: [WidgetSnapshot.Session.Step]
  let snapshot: WidgetSnapshot?
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let sport = palette.sport(session.sport, in: snapshot)
    VStack(alignment: .leading, spacing: 6) {
      StepBar(steps: steps, color: sport)
      if let legend = session.legend, !legend.isEmpty {
        // Each part named, closer together, then by its dot and length alone.
        ViewThatFits(in: .horizontal) {
          legendRow(legend, sport: sport, palette: palette, spacing: 10, named: true)
          legendRow(legend, sport: sport, palette: palette, spacing: 6, named: true)
          legendRow(legend, sport: sport, palette: palette, spacing: 10, named: false)
        }
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(session.stepsLabel ?? ""))
  }

  private func legendRow(
    _ legend: [WidgetSnapshot.Session.Legend], sport: Color, palette: Palette, spacing: CGFloat, named: Bool
  ) -> some View {
    HStack(spacing: spacing) {
      ForEach(Array(legend.enumerated()), id: \.offset) { _, word in
        LegendWord(word: word, color: StepBar.color(of: word.kind, sport: sport, palette: palette), named: named)
      }
    }
    .fixedSize(horizontal: true, vertical: false)
  }
}

struct LegendWord: View {
  let word: WidgetSnapshot.Session.Legend
  let color: Color
  var named = true
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    HStack(spacing: 5) {
      Circle().fill(color).frame(width: 6, height: 6)
      if named || word.target == nil {
        Text(word.name).foregroundStyle(palette.sub)
      }
      if let target = word.target {
        Text(target).fontWeight(.semibold).foregroundStyle(palette.ink)
      }
    }
    .font(.system(size: 11))
    .lineLimit(1)
  }
}

struct ComingUpWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily

  var body: some View {
    if entry.snapshot?.signedIn != true {
      WidgetMessage(title: entry.labels.comingUp, entry: entry)
    } else if let day = entry.comingUpDay {
      switch family {
      case .systemLarge: ComingUpLargeView(entry: entry, day: day)
      case .systemMedium: ComingUpMediumView(entry: entry, day: day)
      default: ComingUpSmallView(entry: entry, day: day)
      }
    } else {
      // Past the week the app handed over.
      WidgetMessage(title: entry.labels.comingUp, entry: entry)
    }
  }
}
