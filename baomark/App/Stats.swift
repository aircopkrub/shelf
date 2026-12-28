import UIKit

/// Sends anonymous counts to TelemetryDeck: which features are used and who reaches the payment screen.
/// Only the names and short values listed here can leave the phone. Never titles, text, notes or file names.
/// Off until STATS_APP and STATS_NAMESPACE are filled in (Config/Base.xcconfig).
@MainActor
final class Stats {
    static let events: Set<String> = [
        "App.opened", "Book.added", "Book.addFailed", "Book.opened", "Book.closed", "Book.finished", "Book.deleted",
        "Read.listen", "Read.pdfAsText", "Read.highlight", "Read.comment", "Quote.opened", "Quote.shared", "Cover.changed", "Write.started", "Write.exported",
        "Pay.freeUsed", "Pay.shown", "Pay.tapped", "Pay.result",
        "Account.shown", "Account.signedIn", "Account.signedOut", "Account.deleted",
    ]
    static let keys: Set<String> = ["kind", "language", "chapters", "books", "minutes", "result", "from", "size", "style"]

    private let app: String, namespace: String
    private let session = UUID().uuidString
    private let net: URLSession
    private var queue: [[String: Any]]
    private var sending = false
    private(set) var on: Bool
    private static let saved = "statsQueue"

    init(app: String? = nil, namespace: String? = nil, net: URLSession = .shared) {
        let info = Bundle.main.infoDictionary ?? [:]
        self.app = app ?? info["BaoStatsApp"] as? String ?? ""
        self.namespace = namespace ?? info["BaoStatsNamespace"] as? String ?? ""
        self.net = net
        on = !UserDefaults.standard.bool(forKey: "statsOff")
        queue = UserDefaults.standard.array(forKey: Self.saved) as? [[String: Any]] ?? []
    }

    /// A random number made on this phone. It says nothing about the person and goes away with the app.
    private var reader: String {
        if let id = UserDefaults.standard.string(forKey: "statsReader") { return id }
        let id = UUID().uuidString
        UserDefaults.standard.set(id, forKey: "statsReader")
        return id
    }

    func set(on: Bool) {
        self.on = on
        UserDefaults.standard.set(!on, forKey: "statsOff")
        if !on {
            queue = []
            keep()
            UserDefaults.standard.removeObject(forKey: "statsReader")
        }
    }

    /// nil when the event isn't on the list. Values are cut down to short plain words.
    static func clean(_ name: String, _ props: [String: Any]) -> [String: Any]? {
        guard events.contains(name) else { return nil }
        var out: [String: Any] = ["type": name]
        for (key, value) in props where keys.contains(key) {
            if let text = value as? String {
                let ok = text.unicodeScalars.allSatisfy { $0.isASCII && (CharacterSet.alphanumerics.contains($0) || "-+".unicodeScalars.contains($0)) }
                if ok, text.count <= 12 { out["Baomark." + key] = text }
            } else if let number = value as? NSNumber { out["Baomark." + key] = number.intValue }
        }
        return out
    }

    func track(_ name: String, _ props: [String: Any] = [:]) {
        guard on, !app.isEmpty, !namespace.isEmpty, var event = Self.clean(name, props) else { return }
        event["appID"] = app
        event["clientUser"] = reader
        event["sessionID"] = session
        event["receivedAt"] = ISO8601DateFormatter().string(from: Date())
        #if DEBUG
        event["isTestMode"] = "true"
        #else
        event["isTestMode"] = "false"
        #endif
        event["TelemetryDeck.AppInfo.version"] = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
        event["TelemetryDeck.Device.systemMajorMinorVersion"] = UIDevice.current.systemVersion
        event["TelemetryDeck.RunContext.locale"] = Locale.current.identifier.filter { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "_" || $0 == "-") }
        queue.append(event)
        if queue.count > 500 { queue.removeFirst(queue.count - 500) } // a long time without internet
        keep()
        if queue.count >= 20 { Task { await flush() } }
    }

    private func keep() { UserDefaults.standard.set(queue, forKey: Self.saved) }

    /// When the app opens and when it goes to the background. Waits for a better moment if there is no internet.
    func flush() async {
        guard on, !sending, !queue.isEmpty, let url = URL(string: "https://nom.telemetrydeck.com/v3/\(namespace)/") else { return }
        sending = true
        let hold = UIApplication.shared.beginBackgroundTask()
        defer { sending = false; UIApplication.shared.endBackgroundTask(hold) }
        let batch = Array(queue.prefix(100))
        guard let body = try? JSONSerialization.data(withJSONObject: batch) else { queue = []; keep(); return }
        var request = URLRequest(url: url, timeoutInterval: 15)
        request.httpMethod = "POST"
        request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        guard let (_, answer) = try? await net.data(for: request), let code = (answer as? HTTPURLResponse)?.statusCode else { return }
        // 422 means the events themselves are wrong; sending them again won't help
        if code == 200 || code == 422 { queue.removeFirst(min(batch.count, queue.count)); keep() }
    }
}
