// The Twelve Labours as the Labours screen reads them: the stages reached of 36, each labour's
// emblem lit by its stages, and the stages nearest to hand. Medium and large.
import SwiftUI
import WidgetKit

struct LaboursWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily

  var body: some View {
    if entry.snapshot?.signedIn == true, let labours = entry.snapshot?.labours {
      if family == .systemLarge {
        LaboursLargeView(entry: entry, labours: labours)
      } else {
        LaboursMediumView(entry: entry, labours: labours)
      }
    } else {
      WidgetMessage(title: entry.labels.labours, entry: entry)
    }
  }
}

/// The twelve, in the order Heracles performed them, six to a row.
struct LabourGrid: View {
  let labours: [WidgetSnapshot.Labours.Labour]
  let size: CGFloat

  var body: some View {
    let columns = Array(repeating: GridItem(.flexible(), spacing: 4), count: 6)
    LazyVGrid(columns: columns, spacing: size * 0.2) {
      ForEach(labours, id: \.id) { labour in
        VStack(spacing: size * 0.1) {
          LabourEmblem(id: labour.id, reached: labour.reached, size: size)
          StagePips(reached: labour.reached, size: max(3, size * 0.1))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("\(labour.name), \(labour.reached)/3"))
      }
    }
  }
}

/// A stage within reach: its labour's emblem, the goal, how far along.
struct ReachRow: View {
  let reach: WidgetSnapshot.Labours.Reach
  let labours: [WidgetSnapshot.Labours.Labour]
  let large: Bool
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let reached = labours.first(where: { $0.id == reach.labour })?.reached ?? 0
    if large {
      HStack(alignment: .center, spacing: 10) {
        if let labour = reach.labour {
          LabourEmblem(id: labour, reached: reached, size: 34)
        }
        VStack(alignment: .leading, spacing: 3) {
          Text(reach.label).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1)
          HStack(alignment: .firstTextBaseline) {
            Text(reach.title)
              .font(.system(size: 13, weight: .semibold))
              .foregroundStyle(palette.ink)
              .lineLimit(1)
            Spacer(minLength: 6)
            Text(reach.percent).font(.figure(12)).foregroundStyle(palette.accent)
          }
          ProgressTrack(ratio: reach.ratio)
          Text(reach.value).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1)
        }
      }
    } else {
      HStack(spacing: 6) {
        if let labour = reach.labour {
          LabourEmblem(id: labour, reached: reached, size: 18)
        }
        Text(reach.title)
          .font(.system(size: 11, weight: .semibold))
          .foregroundStyle(palette.ink)
          .lineLimit(1)
          .layoutPriority(1)
        Text(reach.label).font(.system(size: 10)).foregroundStyle(palette.sub).lineLimit(1)
        Spacer(minLength: 4)
        ProgressTrack(ratio: reach.ratio).frame(width: 44)
        Text(reach.percent).font(.figure(11)).foregroundStyle(palette.accent).lineLimit(1)
      }
    }
  }
}

struct LaboursMediumView: View {
  let entry: HeraclesEntry
  let labours: WidgetSnapshot.Labours
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: labels.labours)
      HStack(alignment: .center, spacing: 12) {
        VStack(alignment: .leading, spacing: 2) {
          HStack(alignment: .firstTextBaseline, spacing: 2) {
            Text("\(labours.stages)").font(.figure(28)).tracking(-0.5).foregroundStyle(palette.ink)
            Text("/\(labours.total)").font(.figure(13)).foregroundStyle(palette.sub)
          }
          Text(labours.completeLine)
            .font(.system(size: 10))
            .foregroundStyle(palette.sub)
            .lineLimit(2)
            .fixedSize(horizontal: false, vertical: true)
        }
        .frame(width: 66, alignment: .leading)
        LabourGrid(labours: labours.labours, size: 30)
          .frame(maxWidth: .infinity)
      }
      .padding(.top, 8)
      Spacer(minLength: 6)
      if let reach = labours.reach.first {
        ReachRow(reach: reach, labours: labours.labours, large: false)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct LaboursLargeView: View {
  let entry: HeraclesEntry
  let labours: WidgetSnapshot.Labours
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: labels.labours)
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Text("\(labours.stages)").font(.figure(32)).tracking(-0.6).foregroundStyle(palette.ink)
        Text(labours.countLine)
          .font(.system(size: 12))
          .foregroundStyle(palette.sub)
          .lineLimit(2)
      }
      .padding(.top, 8)
      LabourGrid(labours: labours.labours, size: 42)
        .padding(.top, 12)
      Spacer(minLength: 10)
      if !labours.reach.isEmpty {
        Eyebrow(text: labels.withinReach)
        VStack(alignment: .leading, spacing: 10) {
          ForEach(Array(labours.reach.prefix(2).enumerated()), id: \.offset) { _, reach in
            ReachRow(reach: reach, labours: labours.labours, large: true)
          }
        }
        .padding(.top, 8)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}
