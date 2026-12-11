// The newest milestone on the Timeline: its labour's emblem where it reached a stage, else its
// kind's mark; "Complete" when it finished the labour. Small.
import SwiftUI
import WidgetKit

struct MilestoneWidgetView: View {
  let entry: HeraclesEntry
  let family: WidgetFamily

  var body: some View {
    if entry.snapshot?.signedIn == true, let milestone = entry.snapshot?.milestone {
      MilestoneSmallView(entry: entry, milestone: milestone)
    } else if entry.snapshot?.signedIn == true, entry.snapshot?.labours != nil {
      // The Hall has settled with nothing on the Timeline.
      NoneYet(title: entry.labels.milestone, text: entry.labels.milestoneNone)
    } else {
      WidgetMessage(title: entry.labels.milestone, entry: entry)
    }
  }
}

/// A milestone's kind as a mark, for one that reached no labour's stage.
struct MilestoneMark: View {
  let category: String
  let size: CGFloat
  @Environment(\.colorScheme) private var scheme

  private var symbol: String {
    switch category {
    case "first": return "flag.fill"
    case "record": return "trophy.fill"
    case "fitness": return "bolt.heart.fill"
    case "streak": return "flame.fill"
    case "lifetime": return "infinity"
    case "place": return "mappin.and.ellipse"
    case "plan": return "calendar"
    case "sleep": return "moon.zzz.fill"
    case "anniversary": return "gift.fill"
    default: return "star.fill"
    }
  }

  var body: some View {
    let palette = Palette.of(scheme)
    ZStack {
      Circle().fill(palette.well)
      Circle().strokeBorder(palette.accent.opacity(0.5), lineWidth: max(1, size * 0.045))
      Image(systemName: symbol)
        .font(.system(size: size * 0.4, weight: .semibold))
        .foregroundStyle(palette.accent)
    }
    .frame(width: size, height: size)
  }
}

struct MilestoneSmallView: View {
  let entry: HeraclesEntry
  let milestone: WidgetSnapshot.Milestone
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let palette = Palette.of(scheme)
    let labels = entry.labels
    let labour = milestone.labour
    // The emblem lit as the labour stands now.
    let reached = labour.flatMap { stage in
      entry.snapshot?.labours?.labours.first(where: { $0.id == stage.id })?.reached
    } ?? 3
    VStack(alignment: .leading, spacing: 0) {
      WidgetHeader(title: labels.milestone)
      HStack(alignment: .center, spacing: 8) {
        if let labour {
          LabourEmblem(id: labour.id, reached: reached, size: 46)
        } else {
          MilestoneMark(category: milestone.category, size: 46)
        }
        VStack(alignment: .leading, spacing: 4) {
          Text(milestone.date).font(.system(size: 11)).foregroundStyle(palette.sub).lineLimit(1)
          if labour?.complete == true {
            Text(labels.complete)
              .font(.system(size: 10, weight: .semibold))
              .foregroundStyle(palette.accent)
              .lineLimit(1)
              .padding(.horizontal, 7)
              .padding(.vertical, 3)
              .overlay(Capsule().strokeBorder(palette.accent.opacity(0.6), lineWidth: 1))
              .fixedSize()
          }
        }
      }
      .padding(.top, 8)
      Spacer(minLength: 6)
      Text(milestone.title)
        .font(.system(size: 13, weight: .semibold))
        .foregroundStyle(palette.ink)
        .lineLimit(2)
        .minimumScaleFactor(0.85)
      if let line = labour?.stage ?? milestone.detail {
        Text(line)
          .font(.system(size: 10))
          .foregroundStyle(palette.sub)
          .lineLimit(1)
          .padding(.top, 2)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}
