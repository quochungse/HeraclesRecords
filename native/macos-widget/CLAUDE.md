# macOS widget probe

A minimal WidgetKit widget, built only by `npm run build:mac-widget` (macOS with Xcode or just
the Command Line Tools) and the `mac-widget-probe.yml` workflow. It answers one question:
whether macOS loads a widget from an app signed with the project's self-signed certificate,
which has no Apple Team ID. Ordinary builds and releases carry no widget:
`scripts/after-pack.cjs` embeds it only when `dist-widget/` exists.

**Answered on macOS 15.7 (2026-12-10): it does.** Signed with a team-less self-signed
certificate, the widget is listed in the gallery, added to the desktop, and draws the app's
snapshot.

- **Built with `swiftc`, no Xcode project.** `HeraclesWidget.swift` becomes
  `Contents/PlugIns/HeraclesWidget.appex` (bundle id `app.heraclesrecords.widget`, prefixed by
  the app's, macOS 14+); `WidgetCenterBridge.swift` and `widget_center_addon.c` become
  `Contents/Resources/heracles-widget.node`, a Node-API addon built against Node's own headers.
- **The extension enters at `_NSExtensionMain`** (`-e _NSExtensionMain`, as Xcode links one and
  as Apple's widgets are). Entered at the Swift `main`, it exits 0 the moment chronod launches it.
- **The extension and the addon are signed in `afterPack`**, the extension sandboxed
  (`widget.entitlements`). electron-builder skips everything under `Contents/PlugIns`, and
  `@electron/osx-sign` never signs an `.appex` bundle. The addon is signed so the bundle holds
  no unsigned code (`lipo` leaves its x86_64 slice unsigned) when osx-sign reaches the app's main
  executable, which it may do first: an unsigned helper in `Contents/MacOS` made codesign refuse it.
- **chronod never caches this widget's descriptors** ("purging instead because we shouldn't cache
  it" on registration is not a refusal): it launches the extension for them when the gallery
  opens. An app LaunchServices marks `launch-disabled` (a copy in a build folder or on a disk
  image, one never opened) offers none — open the app once.
- **Data goes into the extension's own container.** The sandboxed widget cannot read the app's
  database. Without a team there is no App Group, so the app writes
  `~/Library/Containers/app.heraclesrecords.widget/Data/heracles-widget.json`, the widget's home
  inside its sandbox (`electron/macWidget.ts`). The app never creates that container; the system
  does when the widget is registered.
- **A redraw is asked from the main process.** `WidgetCenter` is Swift-only, so
  `electron/macWidget.ts` loads the addon with `process.dlopen` (the app's
  `disable-library-validation` lets it load). Only the bundle's own executable may ask: from a
  helper binary in `Contents/MacOS` chronod logs "Resolved bundle path does not match
  executable" and answers `ChronoCoreErrorDomain` 10 (reload) and 27 (configurations),
  whatever `Bundle.main` says. Without a redraw the widget redraws every 15 min.
- **What a run on a Mac reports** is in `<userData>/widget-probe.log`: whether the container
  exists, whether the write was refused (EPERM: macOS's data-from-other-apps protection), the
  widget's heartbeat, and what WidgetKit says of the app's widgets (`reload ok: widgets=…`,
  `refused`, `failed`). `npm run test:mac-widget`.
