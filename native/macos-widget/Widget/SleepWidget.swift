// Sleep: last night as Overview's Sleep column reads it — the night's length, COROS's score,
// the stages and their times, HRV and the night's own heart rate. Medium.
import SwiftUI
import WidgetKit

struct SleepWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily

  var body: some View {
    if entry.snapshot?.signedIn != true || entry.snapshot?.readiness == nil {
      WidgetMessage(title: entry.labels.sleep, entry: entry)
    } else {
      SleepMediumView(entry: entry)
    }
  }
}

struct SleepMediumView: View {
  let entry: HeraclesEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    let sleep = entry.snapshot?.readiness?.sleep
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: sleep.map { "\(labels.sleep) · \($0.dates)" } ?? labels.sleep) {
        if let window = sleep?.window {
          Text(window).font(.figure(10)).foregroundStyle(palette.sub).lineLimit(1)
        }
      }
      if let sleep {
        Spacer(minLength: 6)
        HStack(alignment: .firstTextBaseline, spacing: 5) {
          Text(sleep.total).font(.figure(28)).tracking(-0.5).foregroundStyle(palette.ink)
          Spacer(minLength: 6)
          if let score = sleep.score {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
              Text(String(score)).font(.figure(18))
              if let word = sleep.scoreWord {
                Text(word).font(.system(size: 12, weight: .semibold))
              }
            }
            .foregroundStyle(palette.sleepTone(sleep.tone))
            .lineLimit(1)
          }
        }
        .lineLimit(1)
        Spacer(minLength: 6)
        if !sleep.stages.isEmpty {
          SleepStageBar(stages: sleep.stages, height: 8)
          Spacer(minLength: 6)
          stageLegend(palette, sleep.stages)
        }
        Spacer(minLength: 6)
        nightFigures(palette, labels, sleep)
      } else {
        Spacer(minLength: 6)
        SleepNone(text: labels.sleepNone, size: 13)
        Spacer(minLength: 6)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }

  /// Each stage's colour, name and time: "Deep 1h 31m". Closer together before it is made smaller,
  /// and never cut: a longer name ("Ngủ nông") must not lose its end.
  private func stageLegend(_ palette: Palette, _ stages: [WidgetSnapshot.Sleep.Stage]) -> some View {
    ViewThatFits(in: .horizontal) {
      stageRow(palette, stages, spacing: 10)
      stageRow(palette, stages, spacing: 6)
      stageRow(palette, stages, spacing: 6).minimumScaleFactor(0.75)
    }
  }

  private func stageRow(
    _ palette: Palette, _ stages: [WidgetSnapshot.Sleep.Stage], spacing: CGFloat
  ) -> some View {
    HStack(spacing: spacing) {
      ForEach(Array(stages.enumerated()), id: \.offset) { _, stage in
        if let name = stage.name {
          HStack(spacing: 4) {
            Circle().fill(palette.sleepStage(stage.key)).frame(width: 6, height: 6)
            Text(name).font(.system(size: 10)).foregroundStyle(palette.sub)
            if let value = stage.value {
              Text(value).font(.figure(10)).foregroundStyle(palette.ink)
            }
          }
          .lineLimit(1)
        }
      }
    }
  }

  /// "HRV 72 ms · Sleep HR 53 bpm".
  @ViewBuilder
  private func nightFigures(
    _ palette: Palette, _ labels: WidgetSnapshot.Labels, _ sleep: WidgetSnapshot.Sleep
  ) -> some View {
    HStack(spacing: 14) {
      if let hrv = sleep.hrv {
        figure(palette, labels.hrv, hrv, "ms")
      }
      if let heartRate = sleep.sleepHr {
        figure(palette, labels.sleepHr, heartRate, "bpm")
      }
    }
  }

  private func figure(_ palette: Palette, _ label: String, _ value: String, _ unit: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 3) {
      Text(label).font(.system(size: 11)).foregroundStyle(palette.sub)
      Text(value).font(.figure(13)).foregroundStyle(palette.ink)
      Text(unit).font(.system(size: 10)).foregroundStyle(palette.sub)
    }
    .lineLimit(1)
  }
}
