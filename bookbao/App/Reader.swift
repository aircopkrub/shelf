import SwiftUI
import UniformTypeIdentifiers
import WebKit

/// Connects the reading page (Web folder) to the phone: files, sharing, speech, taps you can feel.
@MainActor
final class Reader: NSObject, ObservableObject {
    @Published var isDark = false
    @Published var pageColor = UIColor(named: "LaunchSky") ?? .white

    let store = Store()
    let speaker = Speaker()
    let shop = Shop()
    let stats = Stats()
    let account = Account()
    private(set) var web: WKWebView!
    private var pages: PageFiles!
    private var ready = false
    private var pdf: PdfMaker?
    private var awake: Task<Void, Never>?
    private var queued: [[String: Any]] = [] // files that arrived before the page had loaded

    override init() {
        super.init()
        pages = PageFiles(store: store)
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(pages, forURLScheme: "bao")
        config.userContentController.addScriptMessageHandler(WeakHandler(self), contentWorld: .page, name: "bao")
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = pageColor
        web.scrollView.isScrollEnabled = false // the page has its own scrolling areas
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        #if DEBUG
        web.isInspectable = true
        #endif
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(edgeSwipe))
        edge.edges = .left
        web.addGestureRecognizer(edge)
        speaker.send = { [weak self] in self?.send($0) }
        shop.send = { [weak self] in self?.send($0) }
        account.send = { [weak self] in self?.send($0) }
        load()
    }

    private func load() {
        ready = false
        web.load(URLRequest(url: URL(string: "bao://app/index.html")!))
    }

    func send(_ event: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: event), let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.bao?.on(\(json))")
    }

    @objc private func edgeSwipe(_ g: UIScreenEdgePanGestureRecognizer) {
        if g.state == .ended, g.translation(in: web).x > 60 { send(["type": "back"]) }
    }

    // MARK: adding books

    func open(_ url: URL) { bring([url], removeOriginal: false) }

    func importFromFolder() {
        let found = store.folderFiles()
        if !found.isEmpty { bring(found, removeOriginal: true) }
    }

    private func bring(_ urls: [URL], removeOriginal: Bool) {
        let store = store
        Task {
            let items = await Task.detached { urls.map { ($0.lastPathComponent, store.receive($0, removeOriginal: removeOriginal)) } }.value
            queued += items.compactMap(\.1)
            deliver()
            if let bad = items.first(where: { $0.1 == nil }) { say("Couldn't read \(bad.0)") }
        }
    }

    private func deliver() {
        guard ready, !queued.isEmpty else { return }
        send(["type": "import", "files": queued])
        queued = []
    }

    // MARK: showing things

    private var top: UIViewController? {
        var c = web.window?.rootViewController
        while let next = c?.presentedViewController { c = next }
        return c
    }

    private func say(_ text: String) {
        let a = UIAlertController(title: nil, message: text, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default))
        top?.present(a, animated: true)
    }

    private func share(_ source: URL?, data: Data?, name: String) throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("share/\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
        if let data { try data.write(to: file) } else if let source { try FileManager.default.copyItem(at: source, to: file) }
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: folder) }
        sheet.popoverPresentationController?.sourceView = web
        sheet.popoverPresentationController?.sourceRect = CGRect(x: web.bounds.midX, y: web.bounds.maxY - 60, width: 1, height: 1)
        top?.present(sheet, animated: true)
    }

    private func pick() {
        let types = [UTType.epub, .pdf, .plainText, UTType("org.openxmlformats.wordprocessingml.document"), UTType(filenameExtension: "md")].compactMap { $0 }
        let p = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
        p.allowsMultipleSelection = true
        p.delegate = self
        top?.present(p, animated: true)
    }

    private func makePdf(_ a: [String: Any]) {
        let cover = Data(base64Encoded: a["cover"] as? String ?? "").flatMap(UIImage.init)
        pdf = PdfMaker(html: a["html"] as? String ?? "", cover: cover) { [weak self] data, pages in
            guard let self else { return }
            pdf = nil
            if let data { try? share(nil, data: data, name: a["file"] as? String ?? "Book.pdf") }
            send(["type": "pdfDone", "pages": pages])
        }
    }

    /// Reading a long scan takes minutes; without this the phone would lock and stop halfway.
    fileprivate func stayAwake() {
        UIApplication.shared.isIdleTimerDisabled = true
        awake?.cancel()
        awake = Task {
            try? await Task.sleep(for: .seconds(30))
            if !Task.isCancelled { UIApplication.shared.isIdleTimerDisabled = false }
        }
    }

    /// A few more seconds after the app is put away, so the page can save the place to the account.
    func lastSave() {
        guard !account.email.isEmpty else { return }
        var hold = UIBackgroundTaskIdentifier.invalid
        let end = { UIApplication.shared.endBackgroundTask(hold); hold = .invalid }
        hold = UIApplication.shared.beginBackgroundTask { end() }
        Task { try? await Task.sleep(for: .seconds(10)); if hold != .invalid { end() } }
    }

    private func feel(_ kind: String) {
        switch kind {
        case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
        case "select": UISelectionFeedbackGenerator().selectionChanged()
        default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
    }

    // MARK: requests from the page

    fileprivate func handle(_ a: [String: Any]) throws -> Any? {
        let id = a["id"] as? String ?? "", token = a["token"] as? String ?? ""
        switch a["name"] as? String {
        case "ready": ready = true; importFromFolder(); deliver(); runTestScript()
        case "allMeta": return store.allMeta()
        case "getMeta": return store.meta(id)
        case "putMeta": try store.putMeta(id, json: a["json"] as? String ?? "")
        case "addMeta": try store.putMeta(id, json: a["json"] as? String ?? "", creating: true)
        case "addBook": try store.add(id, token: token, json: a["json"] as? String ?? "", cover: Data(base64Encoded: a["cover"] as? String ?? ""))
        case "newBook": try store.create(id, json: a["json"] as? String ?? "", text: a["text"] as? String ?? "")
        case "saveBook": try store.save(id, text: a["text"] as? String ?? "")
        case "putText": try store.putText(id, text: a["text"] as? String ?? "")
        case "retireBook": store.retire(id)
        case "setCover": try store.setCover(id, Data(base64Encoded: a["data"] as? String ?? ""))
        case "track": stats.track(a["event"] as? String ?? "", a["props"] as? [String: Any] ?? [:])
        case "statsOn": stats.set(on: a["on"] as? Bool ?? true)
        case "shopLoad": Task { await shop.load() }
        case "shopUsed": UserDefaults.standard.set(true, forKey: "freeUsed") // five books have been on the shelf
        case "shopBuy": Task { await shop.buy() }
        case "shopRestore": Task { await shop.restore() }
        case "pdf": makePdf(a)
        case "removeBook": store.remove(id)
        case "dropImport": store.drop(token, done: a["done"] as? Bool ?? false)
        case "pick": pick()
        case "share": try share(nil, data: Data(base64Encoded: a["data"] as? String ?? "") ?? Data(), name: a["file"] as? String ?? "Bookbao")
        case "shareBook": try share(store.url(.books, id), data: nil, name: a["file"] as? String ?? "Book")
        case "copy": UIPasteboard.general.string = a["text"] as? String
        case "haptic": feel(a["kind"] as? String ?? "")
        case "theme":
            isDark = a["dark"] as? Bool ?? false
            pageColor = UIColor(hex: a["bg"] as? String ?? "") ?? .systemBackground
            web.backgroundColor = pageColor
        case "voices": return Speaker.voices()
        case "voiceTest": speaker.test(text: a["text"] as? String ?? "", voice: a["voice"] as? String ?? "", lang: a["lang"] as? String ?? "", rate: (a["rate"] as? NSNumber)?.doubleValue ?? 1)
        case "ttsStart": speaker.start(a)
        case "ttsMore": speaker.add(a)
        case "ttsPause": speaker.pause()
        case "ttsStop": speaker.stop()
        case "ttsSync": speaker.report()
        default: break
        }
        return nil
    }

    /// Screenshots in the simulator: launch with BAO_JS set to a script. Not in the App Store build.
    private func runTestScript() {
        #if DEBUG
        if let js = ProcessInfo.processInfo.environment["BAO_JS"] {
            Task {
                do { let r = try await web.callAsyncJavaScript(js, contentWorld: .page); print("BAO_JS:", r ?? "done") } catch { print("BAO_JS failed:", error) }
            }
        }
        #endif
    }
}

/// WebKit keeps its handler forever; this lets go of the Reader.
private final class WeakHandler: NSObject, WKScriptMessageHandlerWithReply {
    weak var reader: Reader?
    init(_ reader: Reader) { self.reader = reader }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = m.body as? [String: Any], let reader else { return replyHandler(nil, "Not ready") }
        if body["name"] as? String == "scanPage" { // slow, so away from the main thread
            guard let url = reader.store.url(.books, body["id"] as? String ?? "") else { return replyHandler(nil, "No such book") }
            let page = (body["page"] as? NSNumber)?.intValue ?? 1, languages = body["languages"] as? [String] ?? []
            reader.stayAwake()
            Task.detached(priority: .userInitiated) {
                do { let r = try autoreleasepool { try TextScanner.read(url, page: page, languages: languages) }; await MainActor.run { replyHandler(r, nil) } } catch { let why = error.localizedDescription; await MainActor.run { replyHandler(nil, why) } }
            }
            return
        }
        let name = body["name"] as? String ?? ""
        if name == "sum" {
            guard let url = reader.store.url(.books, body["id"] as? String ?? "") else { return replyHandler(nil, "No such book") }
            Task.detached(priority: .utility) {
                let sum = try? Account.fingerprint(url)
                await MainActor.run { replyHandler(sum ?? NSNull(), nil) }
            }
            return
        }
        if ["account", "signIn", "signOut", "deleteAccount"].contains(name) || name.hasPrefix("cloud") {
            Task { @MainActor in
                do {
                    let answer = try await reader.account.handle(body)
                    replyHandler(String(decoding: try JSONSerialization.data(withJSONObject: answer, options: .fragmentsAllowed), as: UTF8.self), nil)
                } catch { replyHandler(nil, error.localizedDescription) }
            }
            return
        }
        do { replyHandler(try reader.handle(body), nil) } catch { replyHandler(nil, error.localizedDescription) }
    }
}

extension Reader: UIDocumentPickerDelegate {
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { bring(urls, removeOriginal: false) }
}

extension Reader: WKNavigationDelegate, WKUIDelegate {
    // Links in a book open in Safari, after a tap. The page itself never goes online.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, url.scheme != "bao", url.scheme != "about", url.scheme != "blob" else { return decisionHandler(.allow) }
        if action.navigationType == .linkActivated, ["http", "https", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, ["http", "https", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        return nil
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { speaker.stop(); load() }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        guard let top else { return completionHandler(false) }
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: message.hasPrefix("Delete") ? "Delete" : "OK", style: message.hasPrefix("Delete") ? .destructive : .default) { _ in completionHandler(true) })
        top.present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame: WKFrameInfo, completionHandler: @escaping @MainActor (String?) -> Void) {
        guard let top else { return completionHandler(nil) }
        let a = UIAlertController(title: prompt, message: nil, preferredStyle: .alert)
        a.addTextField { $0.text = defaultText; $0.clearButtonMode = .whileEditing }
        a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "Save", style: .default) { _ in completionHandler(a.textFields?.first?.text) })
        top.present(a, animated: true)
    }
}

extension UIColor {
    convenience init?(hex: String) {
        guard hex.count == 7, let v = Int(hex.dropFirst(), radix: 16) else { return nil }
        self.init(red: CGFloat(v >> 16) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }
}

struct ReaderView: UIViewRepresentable {
    let reader: Reader
    func makeUIView(context: Context) -> WKWebView { reader.web }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
