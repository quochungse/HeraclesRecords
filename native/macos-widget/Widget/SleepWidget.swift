// Sleep: last night as Overview's Sleep column reads it — the night on a twelve-hour face with its
// score and length in the middle, beside it the stages and their times, HRV and the night's own
// heart rate. Medium.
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
    if let sleep = entry.snapshot?.readiness?.sleep {
      HStack(alignment: .center, spacing: 16) {
        SleepFace(sleep: sleep)
          .frame(width: 138, height: 138)
          .padding(.leading, -4)
        VStack(alignment: .leading, spacing: 0) {
          WidgetHeader(title: "\(labels.sleep) · \(sleep.dates)")
          Spacer(minLength: 8)
          if !sleep.stages.isEmpty {
            stageList(palette, sleep.stages)
            Spacer(minLength: 8)
            Rectangle().fill(palette.line).frame(height: 1)
            Spacer(minLength: 7)
          }
          nightFigures(palette, labels, sleep)
        }
        .frame(maxHeight: .infinity)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    } else {
      VStack(alignment: .leading, spacing: 0) {
        WidgetHeader(title: labels.sleep)
        Spacer(minLength: 6)
        SleepNone(text: labels.sleepNone, size: 13)
        Spacer(minLength: 6)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
  }

  /// Each stage's colour, name and time, a row each: "Deep 1h 31m".
  private func stageList(_ palette: Palette, _ stages: [WidgetSnapshot.Sleep.Stage]) -> some View {
    VStack(spacing: 6) {
      ForEach(Array(stages.enumerated()), id: \.offset) { _, stage in
        HStack(spacing: 5) {
          Circle().fill(palette.sleepStage(stage.key)).frame(width: 6, height: 6)
          Text(stage.name ?? "").font(.system(size: 11)).foregroundStyle(palette.sub)
          Spacer(minLength: 4)
          if let value = stage.value {
            Text(value).font(.figure(11)).foregroundStyle(palette.ink)
          }
        }
        .lineLimit(1)
      }
    }
  }

  /// "HRV 72 ms · Sleep HR 53 bpm", made smaller before a longer name is cut.
  private func nightFigures(
    _ palette: Palette, _ labels: WidgetSnapshot.Labels, _ sleep: WidgetSnapshot.Sleep
  ) -> some View {
    HStack(spacing: 12) {
      if let hrv = sleep.hrv {
        figure(palette, labels.hrv, hrv, "ms")
      }
      if let heartRate = sleep.sleepHr {
        figure(palette, labels.sleepHr, heartRate, "bpm")
      }
    }
    .minimumScaleFactor(0.8)
  }

  private func figure(_ palette: Palette, _ label: String, _ value: String, _ unit: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 3) {
      Text(label).font(.system(size: 10)).foregroundStyle(palette.sub)
      Text(value).font(.figure(12)).foregroundStyle(palette.ink)
      Text(unit).font(.system(size: 9)).foregroundStyle(palette.sub)
    }
    .lineLimit(1)
  }
}

/// The night on a twelve-hour face, as Overview's `SleepClock` draws it, on 220 units: a tick every
/// two minutes from falling asleep to waking, reaching further in the deeper the stage, in its
/// colour; the window alone in plain ticks until the stages are read. The score and its band in a
/// small line, then the time asleep, in the middle.
struct SleepFace: View {
  let sleep: WidgetSnapshot.Sleep
  @Environment(\.colorScheme) private var scheme

  private static let reach: [String: CGFloat] = ["awake": 7, "rem": 15, "light": 23, "deep": 32]

  var body: some View {
    let palette = Palette.of(scheme)
    GeometryReader { geometry in
      let side = min(geometry.size.width, geometry.size.height)
      ZStack {
        Canvas { context, size in
          let k = min(size.width, size.height) / 220
          let middle = CGPoint(x: size.width / 2, y: size.height / 2)
          func radial(_ from: CGFloat, _ to: CGFloat, _ angle: Double, _ colour: Color, _ width: CGFloat) {
            var path = Path()
            path.move(to: CGPoint(x: middle.x + from * k * sin(angle), y: middle.y - from * k * cos(angle)))
            path.addLine(to: CGPoint(x: middle.x + to * k * sin(angle), y: middle.y - to * k * cos(angle)))
            context.stroke(path, with: .color(colour), style: StrokeStyle(lineWidth: width, lineCap: .round))
          }
          // A fine track at the rim; a mark every five minutes, each hour's and the quarters' longer.
          for step in 0..<360 { radial(91, 95, Double(step) / 360 * 2 * .pi, palette.track, 0.6) }
          for step in 0..<60 {
            let quarter = step % 15 == 0
            let hour = step % 5 == 0
            radial(
              quarter ? 98 : hour ? 100 : 103, 108, Double(step) / 60 * 2 * .pi,
              hour ? palette.mute : palette.line, quarter ? 1.4 : hour ? 1 : 0.7)
          }
          guard let night = sleep.night else { return }
          let angle = { (tick: Int) in Double((night.start + tick * 2 + 1) % 720) / 720 * 2 * .pi }
          if night.ticks == nil {
            // A tick per two minutes begun, as the app counts them (an odd minute keeps its tick).
            for tick in 0..<((night.minutes + 1) / 2) { radial(88, 95, angle(tick), palette.sub, 1.1) }
          } else {
            for (tick, stage) in night.stages.enumerated() {
              guard let stage, let reach = Self.reach[stage] else { continue }
              radial(95 - reach, 95, angle(tick), palette.sleepStage(stage), 1.1)
            }
          }
        }
        VStack(spacing: 2 * side / 220) {
          if let score = sleep.score {
            HStack(alignment: .firstTextBaseline, spacing: 3) {
              Text(String(score)).font(.figure(12))
              if let word = sleep.scoreWord {
                Text(word.uppercased()).font(.system(size: 8, weight: .semibold)).tracking(0.4)
              }
            }
            .foregroundStyle(palette.sleepTone(sleep.tone))
          }
          Text(sleep.total).font(.figure(19)).tracking(-0.4).foregroundStyle(palette.ink)
            .minimumScaleFactor(0.8)
        }
        .lineLimit(1)
        .frame(width: side * 0.56)
      }
      .frame(width: side, height: side)
    }
    .aspectRatio(1, contentMode: .fit)
  }
}

/// The night from falling asleep to waking as a skyline: a column every two minutes, taller the
/// deeper the stage (as the face's ticks reach further in), in its colour. For a row too small for
/// the face.
struct SleepSkyline: View {
  let night: WidgetSnapshot.Sleep.Night
  @Environment(\.colorScheme) private var scheme

  private static let reach: [String: CGFloat] = ["awake": 0.22, "rem": 0.47, "light": 0.72, "deep": 1]

  var body: some View {
    let palette = Palette.of(scheme)
    Canvas { context, size in
      let stages = night.stages
      guard !stages.isEmpty else { return }
      let width = size.width / CGFloat(stages.count)
      context.fill(Path(CGRect(x: 0, y: size.height - 1, width: size.width, height: 1)), with: .color(palette.track))
      for (tick, stage) in stages.enumerated() {
        guard let stage, let reach = Self.reach[stage] else { continue }
        let tall = size.height * reach
        // A hair wider than its share, so neighbours meet without a seam.
        let column = CGRect(x: CGFloat(tick) * width, y: size.height - tall, width: width + 0.3, height: tall)
        context.fill(Path(column), with: .color(palette.sleepStage(stage)))
      }
    }
  }
}
