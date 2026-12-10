# macOS widget probe

A minimal WidgetKit widget, built only by `npm run build:mac-widget` (macOS + Xcode) and the
`mac-widget-probe.yml` workflow. It answers one question: whether macOS loads a widget from an
app signed with the project's self-signed certificate, which has no Apple Team ID. Ordinary
builds and releases carry no widget: `scripts/after-pack.cjs` embeds it only when
`dist-widget/` exists.

- **Built with `swiftc`, no Xcode project.** `HeraclesWidget.swift` becomes
  `Contents/PlugIns/HeraclesWidget.appex` (bundle id `app.heraclesrecords.widget`, prefixed by
  the app's, macOS 14+); `WidgetReload.swift` becomes `Contents/MacOS/heracles-widget-reload`.
- **The extension is signed in `afterPack`, sandboxed** (`widget.entitlements`). electron-builder
  skips everything under `Contents/PlugIns`, and `@electron/osx-sign` never signs an `.appex`
  bundle, so nothing else would sign it. It is signed before the app, whose signature then seals it.
- **Data goes into the extension's own container.** The sandboxed widget cannot read the app's
  database. Without a team there is no App Group, so the app writes
  `~/Library/Containers/app.heraclesrecords.widget/Data/heracles-widget.json`, the widget's home
  inside its sandbox (`electron/macWidget.ts`). The app never creates that container; the system
  does on the widget's first run.
- **A redraw is asked by the helper.** `WidgetCenter` is Swift-only. The helper sits in
  `Contents/MacOS`, so `Bundle.main` is the app. Without it, the widget redraws every 15 min.
- **What a run on a Mac reports** is in `<userData>/widget-probe.log`: whether the container
  exists, whether the write was refused (EPERM: macOS's data-from-other-apps protection), the
  widget's heartbeat, and what WidgetKit says through the helper. `npm run test:mac-widget`.
