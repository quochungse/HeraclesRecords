// The Swift half of heracles-widget.node: WidgetKit's WidgetCenter, which exists
// only in Swift, behind two C functions that widget_center_addon.c hands to the
// Electron main process.
//
// It must run in the app's own main process: chronod takes a reload only from
// the process whose executable is the bundle's own, so a helper binary in
// Contents/MacOS is refused ("Resolved bundle path does not match executable").
import Foundation
import WidgetKit

public typealias ConfigurationsCallback =
  @convention(c) (UnsafeMutableRawPointer?, Int32, UnsafePointer<CChar>?) -> Void

@_cdecl("heracles_widget_reload_all_timelines")
public func heraclesWidgetReloadAllTimelines() {
  WidgetCenter.shared.reloadAllTimelines()
}

/// Answers through `callback`, on whatever queue WidgetKit replies on, with
/// failed = 0 and the app's widgets on the desktop, or failed = 1 and the error.
@_cdecl("heracles_widget_current_configurations")
public func heraclesWidgetCurrentConfigurations(
  _ context: UnsafeMutableRawPointer?, _ callback: ConfigurationsCallback
) {
  // The addon's request, carried as a number: a pointer is not Sendable.
  let request = UInt(bitPattern: context)
  WidgetCenter.shared.getCurrentConfigurations { result in
    let context = UnsafeMutableRawPointer(bitPattern: request)
    let failed: Int32
    let text: String
    switch result {
    case .success(let widgets):
      let kinds = widgets.map { "\($0.kind):\($0.family)" }.joined(separator: ",")
      failed = 0
      text = "widgets=\(widgets.count) [\(kinds)]"
    case .failure(let error):
      failed = 1
      text = "error=\(error)"
    }
    text.withCString { callback(context, failed, $0) }
  }
}
