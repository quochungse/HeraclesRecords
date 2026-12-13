// The map under a route: Apple Maps' muted streets, drawn by MapKit while the timeline is made —
// the extension's one use of the network (`com.apple.security.network.client`) — and kept in its
// caches, in the dark look and the light. A route is laid over it in MapKit's own projection (Web
// Mercator, `MKMapPoint`), so its line falls on its street. Without a map (offline, refused) the
// route is drawn on the plain well.
@preconcurrency import MapKit
import SwiftUI

/// What a route covers, in MapKit's map points, at least a few hundred metres across.
struct MapArea {
  let rect: MKMapRect

  init?(points: [(lat: Double, lon: Double)]) {
    let mapped = points.map { MKMapPoint(CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lon)) }
    guard let first = mapped.first else { return nil }
    var rect = MKMapRect(origin: first, size: MKMapSize(width: 0, height: 0))
    for point in mapped.dropFirst() {
      rect = rect.union(MKMapRect(origin: point, size: MKMapSize(width: 0, height: 0)))
    }
    // A run round a track is still drawn at a street's scale.
    let least = MKMapPointsPerMeterAtLatitude(first.coordinate.latitude) * 400
    let width = max(rect.width, least)
    let height = max(rect.height, least)
    self.rect = MKMapRect(x: rect.midX - width / 2, y: rect.midY - height / 2, width: width, height: height)
  }
}

/// An area fitted into a frame with a margin, its shape kept, centred: where each map point falls.
struct MapFrame {
  private let origin: MKMapPoint
  private let scale: Double
  private let left: Double
  private let top: Double

  init(_ area: MapArea, in size: CGSize, inset: CGFloat) {
    let rect = area.rect
    scale = max(0, min((size.width - inset * 2) / rect.width, (size.height - inset * 2) / rect.height))
    left = (size.width - rect.width * scale) / 2
    top = (size.height - rect.height * scale) / 2
    origin = rect.origin
  }

  func place(_ point: MKMapPoint) -> CGPoint {
    CGPoint(x: left + (point.x - origin.x) * scale, y: top + (point.y - origin.y) * scale)
  }

  func place(lat: Double, lon: Double) -> CGPoint {
    place(MKMapPoint(CLLocationCoordinate2D(latitude: lat, longitude: lon)))
  }

  func place(_ rect: MKMapRect) -> CGRect {
    let corner = place(rect.origin)
    return CGRect(x: corner.x, y: corner.y, width: rect.width * scale, height: rect.height * scale)
  }
}

/// Apple Maps' streets around an area, dark and light, and the map rect each image covers exactly.
struct MapBackdrop {
  let rect: MKMapRect
  let dark: NSImage?
  let light: NSImage?

  func image(_ scheme: ColorScheme) -> NSImage? { scheme == .dark ? dark : light }

  /// The backdrop for an area at a widget's size: from the caches, else drawn by MapKit; none if
  /// neither look can be.
  static func make(for area: MapArea, wide: Bool) async -> MapBackdrop? {
    let (rect, size) = framing(area.rect, wide: wide)
    async let dark = image(rect, size, dark: true)
    async let light = image(rect, size, dark: false)
    let (darkImage, lightImage) = await (dark, light)
    guard darkImage != nil || lightImage != nil else { return nil }
    return MapBackdrop(rect: rect, dark: darkImage, light: lightImage)
  }

  /// What the image covers: the area with room around it for the frames a widget of this size
  /// gives it — a medium's beside its figures, nearly square; a large's across it, up to three and
  /// a half to one — with their margins; and its size in whole points, about as wide as the widest
  /// of those frames at the screen's scale, the rect matched to those whole points. Kept small: an
  /// extension's memory is.
  private static func framing(_ area: MKMapRect, wide: Bool) -> (MKMapRect, CGSize) {
    let (tallest, widest, across): (Double, Double, Double) = wide ? (1.5, 3.4, 440) : (0.8, 1.2, 220)
    let width = max(area.width, area.height * widest) * 1.35
    let height = max(area.height, area.width / tallest) * 1.35
    let scale = min(across / width, 900 / height)
    let size = CGSize(width: max(1, (width * scale).rounded()), height: max(1, (height * scale).rounded()))
    let exact = MKMapRect(
      x: area.midX - width / 2, y: area.midY - height / 2, width: width, height: width * size.height / size.width)
    return (exact, size)
  }

  // MARK: Drawing and keeping

  private static let folder: URL? = {
    guard let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
    // The extension's own caches; the preview harness's are the user's, hence a name of its own.
    let folder = caches.appendingPathComponent("heracles-widget-maps", isDirectory: true)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder
  }()

  /// The maps kept: enough for every placed widget's, the oldest let go.
  private static let kept = 48

  private static func image(_ rect: MKMapRect, _ size: CGSize, dark: Bool) async -> NSImage? {
    let name = [rect.minX, rect.minY, rect.width, rect.height, size.width, size.height]
      .map { String(Int($0.rounded())) }.joined(separator: "_") + (dark ? "-dark.png" : "-light.png")
    let file = folder?.appendingPathComponent(name)
    if let file, let image = NSImage(contentsOf: file) {
      try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: file.path)
      return image
    }
    guard let drawn = await draw(rect, size, dark: dark), let png = pngData(drawn, size) else { return nil }
    if let file {
      try? png.write(to: file)
      prune()
    }
    return NSImage(data: png)
  }

  private static func draw(_ rect: MKMapRect, _ size: CGSize, dark: Bool) async -> NSImage? {
    let options = MKMapSnapshotter.Options()
    options.mapRect = rect
    options.size = size
    options.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
    options.mapType = .mutedStandard
    options.pointOfInterestFilter = .excludingAll
    options.showsBuildings = false
    let snapshotter = MKMapSnapshotter(options: options)
    let answer = Answer()
    return await withCheckedContinuation { continuation in
      // A timeline is not held for a map: past this the route is drawn without one.
      DispatchQueue.global().asyncAfter(deadline: .now() + 10) {
        snapshotter.cancel()
        answer.give { continuation.resume(returning: nil) }
      }
      snapshotter.start(with: .global()) { snapshot, _ in
        answer.give { continuation.resume(returning: snapshot?.image) }
      }
    }
  }

  /// The image at twice its points, as PNG: the snapshot draws at the screen's resolution.
  private static func pngData(_ image: NSImage, _ size: CGSize) -> Data? {
    guard
      let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: Int(size.width * 2), pixelsHigh: Int(size.height * 2),
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)
    else { return nil }
    rep.size = size
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    image.draw(in: CGRect(origin: .zero, size: size))
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])
  }

  private static func prune() {
    guard
      let folder,
      let files = try? FileManager.default.contentsOfDirectory(
        at: folder, includingPropertiesForKeys: [.contentModificationDateKey])
    else { return }
    let dated = files.map { file in
      (file, (try? file.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast)
    }
    for (file, _) in dated.sorted(by: { $0.1 > $1.1 }).dropFirst(kept) {
      try? FileManager.default.removeItem(at: file)
    }
  }
}

/// Resumes a continuation once, whichever of the answer and the timeout comes first.
private final class Answer: @unchecked Sendable {
  private let lock = NSLock()
  private var given = false

  func give(_ resume: () -> Void) {
    lock.lock()
    defer { lock.unlock() }
    guard !given else { return }
    given = true
    resume()
  }
}

/// The backdrop placed under a frame's route, dimmed in the dark so the route leads; nothing without one.
struct MapBackdropLayer: View {
  let backdrop: MapBackdrop?
  let frame: MapFrame
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    if let backdrop, let image = backdrop.image(scheme) {
      let placed = frame.place(backdrop.rect)
      Image(nsImage: image)
        .resizable()
        .frame(width: placed.width, height: placed.height)
        .position(x: placed.midX, y: placed.midY)
        .opacity(scheme == .dark ? 0.85 : 1)
    }
  }
}
