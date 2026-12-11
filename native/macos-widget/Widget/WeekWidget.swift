// This week: Overview's week in time — a column a day, what was done filled and what is
// planned hatched — with COROS's training status, and on the large its scale and the load
// figures, in the chosen load. Medium and large.
import SwiftUI
import WidgetKit

struct WeekWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily

  var body: some View {
    if entry.snapshot?.signedIn == true, let week = entry.week {
      if family == .systemLarge {
        WeekLargeView(entry: entry, week: week)
      } else {
        WeekMediumView(entry: entry, week: week)
      }
    } else {
      // Signed out, or nothing handed over for this day.
      WidgetMessage(title: entry.labels.week, entry: entry)
    }
  }
}

/// The Intensity Trend: "Intensity trend 108% Optimized", the word in its band's colour.
struct TrendLine: View {
  let labels: WidgetSnapshot.Labels
  let trend: WidgetSnapshot.Week.Trend
  var size: CGFloat = 13
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    HStack(alignment: .firstTextBaseline, spacing: 5) {
      Text(labels.intensityTrend).font(.system(size: 11)).foregroundStyle(palette.sub)
      Text("\(Int(trend.percent.rounded()))%").font(.figure(size)).foregroundStyle(palette.ink)
      Text(trend.word)
        .font(.system(size: 11, weight: .semibold))
        .foregroundStyle(palette.statusBand(trend.band))
    }
    .lineLimit(1)
    .minimumScaleFactor(0.8)
  }
}

/// A column a day, Monday first; today in the accent on Overview's wash.
struct WeekColumns: View {
  let week: WidgetSnapshot.Week
  let today: String
  let showsValues: Bool
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let most = max(1, week.days.map { $0.doneSeconds + $0.plannedSeconds }.max() ?? 0)
    HStack(alignment: .bottom, spacing: 4) {
      ForEach(week.days, id: \.day) { day in
        let isToday = day.day == today
        VStack(spacing: 4) {
          if showsValues {
            Text(day.value ?? " ")
              .font(.figure(9))
              .foregroundStyle(isToday ? palette.ink : palette.sub)
              .lineLimit(1)
              .minimumScaleFactor(0.6)
          }
          DayBar(day: day, most: most, palette: palette)
          Text(day.label)
            .font(.system(size: 10, weight: isToday ? .semibold : .regular))
            .foregroundStyle(isToday ? palette.accent : palette.sub)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
        }
        .padding(.horizontal, 3)
        .padding(.vertical, 4)
        .frame(maxWidth: .infinity)
        .background(
          isToday ? RoundedRectangle(cornerRadius: 8, style: .continuous).fill(palette.wash) : nil)
      }
    }
  }
}

/// One day's block: what was done at the foot, what is planned hatched above it.
private struct DayBar: View {
  let day: WidgetSnapshot.Week.Day
  let most: Double
  let palette: Palette

  var body: some View {
    GeometryReader { geometry in
      let height = geometry.size.height
      let planned = height * day.plannedSeconds / most
      let done = height * day.doneSeconds / most
      VStack(spacing: 2) {
        Spacer(minLength: 0)
        if day.plannedSeconds > 0 {
          let shape = RoundedRectangle(cornerRadius: 3, style: .continuous)
          Hatch(spacing: 5)
            .stroke(palette.weekPlan, lineWidth: 1.5)
            .clipShape(shape)
            .overlay(shape.strokeBorder(palette.weekPlan, style: StrokeStyle(lineWidth: 1, dash: [3, 2])))
            .frame(height: max(4, planned))
        }
        if day.doneSeconds > 0 {
          RoundedRectangle(cornerRadius: 3, style: .continuous)
            .fill(palette.weekFill)
            .frame(height: max(3, done))
        }
        if day.plannedSeconds <= 0 && day.doneSeconds <= 0 {
          Capsule().fill(palette.track).frame(height: 2)
        }
      }
      .frame(width: geometry.size.width, height: height)
    }
  }
}

struct WeekMediumView: View {
  let entry: HeraclesEntry
  let week: WidgetSnapshot.Week
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: "\(labels.week) · \(week.dates)") {
        if let total = week.total {
          Text(total).font(.figure(13)).foregroundStyle(palette.ink).lineLimit(1)
        }
      }
      if let trend = week.trend {
        TrendLine(labels: labels, trend: trend).padding(.top, 6)
      }
      WeekColumns(week: week, today: dayKey(entry.date), showsValues: false)
        .padding(.top, 6)
        .frame(maxHeight: .infinity)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// COROS's five bands as one scale: the trend's band in its colour, a mark where it stands.
struct StatusScale: View {
  let bands: [String]
  let trend: WidgetSnapshot.Week.Trend?
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    VStack(alignment: .leading, spacing: 4) {
      GeometryReader { geometry in
        ZStack(alignment: .leading) {
          HStack(spacing: 2) {
            ForEach(Array(bands.enumerated()), id: \.offset) { index, _ in
              Capsule().fill(index == trend?.band ? palette.statusBand(index) : palette.track)
            }
          }
          if let trend {
            Circle()
              .fill(palette.ink)
              .overlay(Circle().strokeBorder(palette.background, lineWidth: 2))
              .frame(width: 11, height: 11)
              .offset(x: geometry.size.width * min(1, max(0, trend.marker)) - 5.5)
          }
        }
      }
      .frame(height: 11)
      HStack(spacing: 2) {
        ForEach(Array(bands.enumerated()), id: \.offset) { index, word in
          Text(word)
            .font(.system(size: 9, weight: index == trend?.band ? .semibold : .regular))
            .foregroundStyle(index == trend?.band ? palette.ink : palette.mute)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity)
        }
      }
    }
  }
}

struct WeekLargeView: View {
  let entry: HeraclesEntry
  let week: WidgetSnapshot.Week
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: labels.week) {
        Text(week.dates).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
      }
      HStack(alignment: .firstTextBaseline) {
        Text(week.total ?? "–").font(.figure(28)).tracking(-0.5).foregroundStyle(palette.ink)
        Spacer(minLength: 6)
        if let trend = week.trend {
          TrendLine(labels: labels, trend: trend, size: 14)
        }
      }
      .padding(.top, 8)
      StatusScale(bands: week.bands, trend: week.trend).padding(.top, 8)
      WeekColumns(week: week, today: dayKey(entry.date), showsValues: true)
        .padding(.top, 12)
        .frame(maxHeight: .infinity)
      Rectangle().fill(palette.line).frame(height: 1).padding(.vertical, 10)
      HStack(alignment: .top, spacing: 10) {
        footFigure(palette, labels.loadImpact, week.loadImpact, labels.sevenDayAverage)
        footFigure(palette, labels.baseFitness, week.baseFitness, labels.sixWeekAverage)
        footFigure(palette, labels.weekLoad, week.weekLoad, week.range)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func footFigure(_ palette: Palette, _ label: String, _ value: String?, _ note: String?) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(label).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1).minimumScaleFactor(0.8)
      Text(value ?? "–").font(.figure(16)).foregroundStyle(palette.ink).lineLimit(1)
      if let note {
        Text(note).font(.system(size: 9)).foregroundStyle(palette.mute).lineLimit(1).minimumScaleFactor(0.7)
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}
