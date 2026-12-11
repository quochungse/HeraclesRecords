// Readiness: COROS's recovery, run on by the widget's own clock, and last
// night's sleep (Overview's Readiness panel). Small and medium.
import SwiftUI
import WidgetKit

/// The recovery ring with its figure inside, "≈" once the widget has moved it.
struct RecoveryRing: View {
  let reading: WidgetSnapshot.Recovery.Reading?
  let size: CGFloat
  let line: CGFloat
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    ZStack {
      Circle().stroke(palette.track, lineWidth: line)
      if let reading {
        Circle()
          .trim(from: 0, to: CGFloat(reading.percent) / 100)
          .stroke(palette.recovery(reading.percent), style: StrokeStyle(lineWidth: line, lineCap: .round))
          .rotationEffect(.degrees(-90))
      }
      Text(reading.map { "\($0.estimated ? "≈" : "")\($0.percent)%" } ?? "–")
        .font(.figure(size > 70 ? 22 : 18))
        .tracking(-0.4)
        .foregroundStyle(palette.ink)
        .minimumScaleFactor(0.7)
        .lineLimit(1)
        .padding(.horizontal, line + 2)
    }
    .frame(width: size, height: size)
  }
}

/// Under the band's word: the countdown to full recovery while it runs, else
/// when an older reading was taken.
struct RecoveryClock: View {
  let entry: HeraclesEntry
  let recovery: WidgetSnapshot.Recovery
  var fallback: String? = nil
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    Group {
      if let full = recovery.fullDate, full > entry.date {
        HStack(spacing: 3) {
          Image(systemName: "hourglass")
            .font(.system(size: 9, weight: .semibold))
          Text(timerInterval: entry.date...full, countsDown: true)
            .font(.figure(11))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(fullRecoveryWords(full)))
      } else if entry.readinessIsOld {
        OldReading(date: recovery.readDate, locale: entry.locale)
      } else if let fallback {
        Text(fallback).font(.system(size: 11))
      }
    }
    .foregroundStyle(palette.sub)
    .lineLimit(1)
  }

  private func fullRecoveryWords(_ full: Date) -> String {
    let formatter = RelativeDateTimeFormatter()
    formatter.locale = entry.locale
    formatter.unitsStyle = .full
    let time = formatter.localizedString(for: full, relativeTo: entry.date)
    return entry.labels.fullRecoveryIn.replacingOccurrences(of: "{time}", with: time)
  }
}

/// A reading from an earlier day: its date, beside a clock that has moved on.
struct OldReading: View {
  let date: Date
  let locale: Locale

  var body: some View {
    let formatter = DateFormatter()
    formatter.locale = locale
    formatter.setLocalizedDateFormatFromTemplate("MMMd")
    return HStack(spacing: 3) {
      Image(systemName: "clock.arrow.circlepath")
        .font(.system(size: 9, weight: .semibold))
      Text(formatter.string(from: date))
        .font(.system(size: 11))
    }
  }
}

/// Last night's stages, deep first, as one bar.
struct SleepStageBar: View {
  let stages: [WidgetSnapshot.Sleep.Stage]
  var height: CGFloat = 6
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    GeometryReader { geometry in
      let total = max(1, stages.reduce(0) { $0 + $1.weight })
      let gaps = CGFloat(max(0, stages.count - 1)) * 2
      HStack(spacing: 2) {
        ForEach(Array(stages.enumerated()), id: \.offset) { _, stage in
          RoundedRectangle(cornerRadius: height / 2, style: .continuous)
            .fill(palette.sleepStage(stage.key))
            .frame(width: max(4, (geometry.size.width - gaps) * stage.weight / total))
        }
      }
    }
    .frame(height: height)
  }
}

struct ReadinessSmallView: View {
  let entry: HeraclesEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    let readiness = entry.snapshot?.readiness
    let recovery = readiness?.recovery
    let reading = recovery?.reading(at: entry.date)
    let sleep = readiness?.sleep
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: labels.readiness) {
        // The countdown has the line under the word; an older reading is marked here.
        if entry.readinessIsOld, recovery?.fullDate.map({ $0 > entry.date }) == true {
          Image(systemName: "clock.arrow.circlepath")
            .font(.system(size: 9, weight: .semibold))
            .foregroundStyle(palette.mute)
        }
      }
      Spacer(minLength: 6)
      HStack(spacing: 10) {
        RecoveryRing(reading: reading, size: 64, line: 7)
        VStack(alignment: .leading, spacing: 2) {
          Text(reading?.word ?? labels.recovery)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(palette.ink)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
          if let recovery {
            RecoveryClock(entry: entry, recovery: recovery, fallback: labels.recovery)
          }
        }
      }
      Spacer(minLength: 6)
      if sleep == nil {
        SleepNone(text: labels.sleepNone, size: 11)
      } else {
        sleepFigures(palette, labels, sleep)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  private func sleepFigures(
    _ palette: Palette, _ labels: WidgetSnapshot.Labels, _ sleep: WidgetSnapshot.Sleep?
  ) -> some View {
      HStack(alignment: .bottom, spacing: 18) {
        VStack(alignment: .leading, spacing: 1) {
          Text(sleep?.score.map(String.init) ?? "–")
            .font(.figure(18))
            .foregroundStyle(palette.sleepTone(sleep?.tone ?? "neutral"))
          Text(labels.sleepScore)
            .font(.system(size: 10))
            .foregroundStyle(palette.sub)
            .lineLimit(1)
        }
        VStack(alignment: .leading, spacing: 1) {
          HStack(alignment: .firstTextBaseline, spacing: 2) {
            Text(sleep?.hrv ?? "–").font(.figure(18)).foregroundStyle(palette.ink)
            if sleep?.hrv != nil {
              Text("ms").font(.system(size: 11)).foregroundStyle(palette.sub)
            }
          }
          Text(labels.hrv)
            .font(.system(size: 10))
            .foregroundStyle(palette.sub)
            .lineLimit(1)
        }
      }
  }
}

/// Last night is not on COROS yet: said, rather than a dash where the night would be.
struct SleepNone: View {
  let text: String
  var size: CGFloat = 12
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 5) {
      Image(systemName: "moon.zzz")
        .font(.system(size: size - 1, weight: .semibold))
      Text(text)
        .font(.system(size: size))
        .lineLimit(2)
        .fixedSize(horizontal: false, vertical: true)
    }
    .foregroundStyle(Palette.of(scheme).sub)
  }
}

struct ReadinessMediumView: View {
  let entry: HeraclesEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    let readiness = entry.snapshot?.readiness
    let recovery = readiness?.recovery
    let reading = recovery?.reading(at: entry.date)
    HStack(spacing: 14) {
      VStack(spacing: 0) {
        WidgetHeader(title: labels.readiness)
        Spacer(minLength: 4)
        RecoveryRing(reading: reading, size: 80, line: 8)
        Spacer(minLength: 4)
        Text(reading?.word ?? labels.recovery)
          .font(.system(size: 12, weight: .semibold))
          .foregroundStyle(palette.ink)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
        if let recovery {
          RecoveryClock(entry: entry, recovery: recovery)
            .padding(.top, 1)
        }
      }
      .frame(width: 104)

      Rectangle().fill(palette.line).frame(width: 1)

      VStack(alignment: .leading, spacing: 0) {
        sleepBlock(palette, labels, readiness?.sleep)
        Spacer(minLength: 6)
        Rectangle().fill(palette.line).frame(height: 1)
        Spacer(minLength: 6)
        nextBlock(palette, labels)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }

  @ViewBuilder
  private func sleepBlock(
    _ palette: Palette, _ labels: WidgetSnapshot.Labels, _ sleep: WidgetSnapshot.Sleep?
  ) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Eyebrow(text: sleep.map { "\(labels.sleep) · \($0.dates)" } ?? labels.sleep)
      if let sleep {
        HStack(alignment: .firstTextBaseline) {
          Text(sleep.total).font(.figure(22)).tracking(-0.4).foregroundStyle(palette.ink)
          Spacer(minLength: 6)
          if let score = sleep.score {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
              Text(String(score)).font(.figure(14))
              if let word = sleep.scoreWord {
                Text(word).font(.system(size: 12, weight: .semibold))
              }
            }
            .foregroundStyle(palette.sleepTone(sleep.tone))
            .lineLimit(1)
          }
        }
        if !sleep.stages.isEmpty {
          SleepStageBar(stages: sleep.stages)
        }
      } else {
        SleepNone(text: labels.sleepNone)
      }
    }
  }

  @ViewBuilder
  private func nextBlock(_ palette: Palette, _ labels: WidgetSnapshot.Labels) -> some View {
    let day = entry.comingUpDay
    let next = day?.next
    VStack(alignment: .leading, spacing: 3) {
      Eyebrow(text: next.map { "\(labels.comingUp) · \($0.when)" } ?? labels.comingUp)
      if let next {
        HStack(spacing: 6) {
          Circle().fill(palette.sport(next.sport, in: entry.snapshot)).frame(width: 8, height: 8)
          Text(next.title)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(palette.ink)
            .lineLimit(1)
        }
        if let stats = next.stats {
          Text(stats).font(.system(size: 11)).monospacedDigit().foregroundStyle(palette.sub).lineLimit(1)
        }
      } else {
        Text(day == nil ? labels.openApp : labels.nothingNext)
          .font(.system(size: 11))
          .foregroundStyle(palette.sub)
          .lineLimit(2)
      }
    }
  }
}

struct ReadinessWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily

  var body: some View {
    if entry.snapshot?.signedIn != true || entry.snapshot?.readiness == nil {
      WidgetMessage(title: entry.labels.readiness, entry: entry)
    } else if family == .systemMedium {
      ReadinessMediumView(entry: entry)
    } else {
      ReadinessSmallView(entry: entry)
    }
  }
}
