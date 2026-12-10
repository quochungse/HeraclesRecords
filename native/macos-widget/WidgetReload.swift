// heracles-widget-reload: asks WidgetKit to rebuild the app's widgets now,
// rather than at their next scheduled refresh, and prints what WidgetKit says
// about them. `WidgetCenter` exists only in Swift, so the Electron app runs
// this instead of calling it.
//
// It lives in Contents/MacOS, so Bundle.main resolves to the app bundle and
// WidgetKit sees the request as coming from Heracles Records. Whether WidgetKit
// accepts that from a helper is one of the things the probe finds out.
import Foundation
import WidgetKit

let bundle = Bundle.main.bundleIdentifier ?? "none"
let center = WidgetCenter.shared
center.reloadAllTimelines()

center.getCurrentConfigurations { result in
  switch result {
  case .success(let widgets):
    let kinds = widgets.map { "\($0.kind):\($0.family)" }.joined(separator: ",")
    print("bundle=\(bundle) widgets=\(widgets.count) [\(kinds)]")
    exit(0)
  case .failure(let error):
    print("bundle=\(bundle) error=\(error)")
    exit(1)
  }
}

DispatchQueue.main.asyncAfter(deadline: .now() + 5) {
  print("bundle=\(bundle) timeout waiting for WidgetKit")
  exit(2)
}
dispatchMain()
