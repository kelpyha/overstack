import AppKit
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    static let saveKey = "save"
    var window: NSWindow!
    var web: WKWebView!
    var manual: NSWindow?
    var manualWeb: WKWebView?
    var manualLoaded = false
    var pendingPage = ""
    var theme: [String: Any]?
    var root: URL { Bundle.main.resourceURL!.appendingPathComponent("web") }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        // Hand the saved settings to the page before its scripts run.
        if let json = UserDefaults.standard.string(forKey: Self.saveKey),
           let data = json.data(using: .utf8),
           (try? JSONSerialization.jsonObject(with: data)) != nil {
            config.userContentController.addUserScript(WKUserScript(
                source: "window.__TETRO_SAVE__ = \(json);",
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.userContentController.add(self, name: "store")
        config.userContentController.add(self, name: "app")

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 800),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Overstack"
        window.minSize = NSSize(width: 1080, height: 620)
        styleTitleBar(window)
        window.collectionBehavior = [.fullScreenPrimary]
        window.center()
        window.setFrameAutosaveName("main")

        web = WKWebView(frame: .zero, configuration: config)
        window.contentView = web
        web.loadFileURL(root.appendingPathComponent("src/index.html"), allowingReadAccessTo: root)

        window.delegate = self
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
    }

    // A dark title bar in the same graphite as the content below it.
    func styleTitleBar(_ window: NSWindow) {
        let light = theme?["light"] as? Bool ?? false
        let hex = theme?["window"] as? String ?? "#222326"
        let value = Int(hex.dropFirst(), radix: 16) ?? 0x222326
        window.appearance = NSAppearance(named: light ? .aqua : .darkAqua)
        window.titlebarAppearsTransparent = true
        window.backgroundColor = NSColor(srgbRed: CGFloat((value >> 16) & 255) / 255, green: CGFloat((value >> 8) & 255) / 255,
                                         blue: CGFloat(value & 255) / 255, alpha: 1)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "store" {
            if let json = message.body as? String { UserDefaults.standard.set(json, forKey: Self.saveKey) }
            return
        }
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { return }
        switch cmd {
        case "theme":
            theme = body
            styleTitleBar(window)
            if let win = manual { styleTitleBar(win) }
            if manualLoaded { sendTheme() }
        case "manual":
            showManual(page: body["page"] as? String ?? "")
        case "drill":
            guard let id = body["id"] as? Int else { return }
            window.makeKeyAndOrderFront(nil)
            window.makeFirstResponder(web)
            web.evaluateJavaScript("window.tetro.openDrill(\(id))")
        case "url":
            if let text = body["url"] as? String, let url = URL(string: text),
               url.scheme == "https" || url.scheme == "http" { NSWorkspace.shared.open(url) }
        default:
            break
        }
    }

    // The manual lives in its own window so it can sit beside the game.
    func showManual(page: String) {
        pendingPage = page
        if manual == nil {
            let config = WKWebViewConfiguration()
            config.userContentController.add(self, name: "app")
            let view = WKWebView(frame: .zero, configuration: config)
            view.navigationDelegate = self
            let win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 920, height: 760),
                               styleMask: [.titled, .closable, .miniaturizable, .resizable],
                               backing: .buffered, defer: false)
            win.title = "Overstack Manual"
            styleTitleBar(win)
            win.minSize = NSSize(width: 600, height: 400)
            win.isReleasedWhenClosed = false
            win.contentView = view
            win.center()
            win.setFrameAutosaveName("manual")
            view.loadFileURL(root.appendingPathComponent("src/manual/index.html"), allowingReadAccessTo: root)
            manual = win
            manualWeb = view
        } else if manualLoaded {
            openPendingPage()
        }
        manual?.makeKeyAndOrderFront(nil)
    }

    func sendTheme() {
        guard let chosen = theme?["theme"],
              let data = try? JSONSerialization.data(withJSONObject: chosen),
              let json = String(data: data, encoding: .utf8) else { return }
        manualWeb?.evaluateJavaScript("window.applyTheme(\(json))")
    }

    func openPendingPage() {
        guard !pendingPage.isEmpty,
              let data = try? JSONSerialization.data(withJSONObject: [pendingPage]),
              let json = String(data: data, encoding: .utf8) else { return }
        manualWeb?.evaluateJavaScript("window.openPage(\(json)[0])")
        pendingPage = ""
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        manualLoaded = true
        sendTheme()
        openPendingPage()
    }

    @objc func openManual(_ sender: Any?) { showManual(page: "") }

    @objc func toggleManualOnTop(_ sender: NSMenuItem) {
        if manual == nil { showManual(page: "") }
        let floating = manual?.level != .floating
        manual?.level = floating ? .floating : .normal
        sender.state = floating ? .on : .off
    }

    func windowWillClose(_ notification: Notification) {
        if (notification.object as? NSWindow) === window { NSApp.terminate(nil) }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

func buildMenu() -> NSMenu {
    let main = NSMenu()
    func submenu(_ title: String, _ items: [NSMenuItem]) {
        let holder = NSMenuItem()
        let menu = NSMenu(title: title)
        items.forEach(menu.addItem)
        holder.submenu = menu
        main.addItem(holder)
    }
    func item(_ title: String, _ action: Selector, _ key: String,
              _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
        i.keyEquivalentModifierMask = mods
        return i
    }
    submenu("Overstack", [
        item("Hide Overstack", #selector(NSApplication.hide(_:)), "h"),
        .separator(),
        item("Quit Overstack", #selector(NSApplication.terminate(_:)), "q"),
    ])
    submenu("Edit", [
        item("Cut", #selector(NSText.cut(_:)), "x"),
        item("Copy", #selector(NSText.copy(_:)), "c"),
        item("Paste", #selector(NSText.paste(_:)), "v"),
        item("Select All", #selector(NSText.selectAll(_:)), "a"),
    ])
    submenu("Manual", [
        item("Open Manual", #selector(AppDelegate.openManual(_:)), "m", [.command, .shift]),
        item("Keep Manual on Top", #selector(AppDelegate.toggleManualOnTop(_:)), "t", [.command, .shift]),
    ])
    submenu("Window", [
        item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
        item("Close", #selector(NSWindow.performClose(_:)), "w"),
    ])
    return main
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.mainMenu = buildMenu()
app.run()
