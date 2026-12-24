// lab/webview.html을 WKWebView로 열고 웹뷰 프로세스의 메모리(물리 사용량)를 잰다.
// 실행: swift lab/webview.swift <주소>
import AppKit
import WebKit
func usage(_ pid: Int32) -> (now: UInt64, peak: UInt64) {
  var info = rusage_info_v4()
  _ = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V4, $0) } }
  return (info.ri_phys_footprint / 1_000_000, info.ri_lifetime_max_phys_footprint / 1_000_000)
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 390, height: 700))
let window = NSWindow(contentRect: view.frame, styleMask: [.titled], backing: .buffered, defer: false)
window.contentView = view
window.orderFront(nil)
view.load(URLRequest(url: URL(string: CommandLine.arguments[1])!))
let started = Date()
var ended: Date?
Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { _ in
  let title = view.title ?? ""
  let late = Date().timeIntervalSince(started) > 80
  guard title.hasPrefix("done") || late else { return }
  let m = usage(view.value(forKey: "_webProcessIdentifier") as! Int32)
  if ended == nil {
    ended = Date()
    print(late ? "시간 초과 \(title)" : title, "\n메모리 끝난 직후 \(m.now)MB, 최고 \(m.peak)MB")
  }
  // 다 쓴 자료가 정리될 시간을 준다
  if Date().timeIntervalSince(ended!) > 15 { print("15초 뒤 \(m.now)MB"); exit(0) }
}
app.run()
