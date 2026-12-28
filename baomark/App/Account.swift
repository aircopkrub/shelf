import AuthenticationServices
import CryptoKit
import UIKit

/// The optional account. Signs in with Apple or Google and keeps small records (place, notes, finished books) in Firebase.
/// Plain requests, no extra libraries. What is in a record, and how two phones are combined, is up to the page (Web/account.js).
/// Hidden until FIREBASE_KEY and FIREBASE_PROJECT are filled in (Config/Base.xcconfig); Google also needs GOOGLE_CLIENT.
@MainActor
final class Account: NSObject {
    struct Problem: LocalizedError { let errorDescription: String?; init(_ text: String) { errorDescription = text } }
    private struct Kept: Codable { var refresh, uid, email: String; var with: String? }
    private struct Answer { let status: Int; let json: Any
        subscript(_ key: String) -> Any? { (json as? [String: Any])?[key] }
        var why: String { (self["error"] as? [String: Any])?["message"] as? String ?? self["error"] as? String ?? "error \(status)" }
    }

    var send: ([String: Any]) -> Void = { _ in }
    private let key: String, project: String, client: String
    private let net: URLSession
    private var kept: Kept?
    private var token = "", until = Date.distantPast
    private var refreshing: Task<String, Error>?
    private var page: ASWebAuthenticationSession?
    private var appleAnswer: CheckedContinuation<ASAuthorizationAppleIDCredential?, Error>?
    private var auth = "https://identitytoolkit.googleapis.com/v1", tokens = "https://securetoken.googleapis.com/v1", files = "https://firestore.googleapis.com/v1"
    private var fakeReader: String?

    var possible: Bool { !key.isEmpty && !project.isEmpty }
    var email: String { kept?.email ?? "" }
    private var with: String { kept?.with ?? "google" }

    /// `testServer`: Firebase's test servers on this computer, with a made-up reader. Not in the App Store build.
    init(testServer: String? = nil, reader: String? = nil) {
        let info = Bundle.main.infoDictionary ?? [:]
        var key = info["BaoFirebaseKey"] as? String ?? "", project = info["BaoFirebaseProject"] as? String ?? "", client = info["BaoGoogleClient"] as? String ?? ""
        let settings = URLSessionConfiguration.ephemeral
        settings.timeoutIntervalForRequest = 20
        net = URLSession(configuration: settings)
        #if DEBUG
        let test = ProcessInfo.processInfo.environment
        if let server = testServer ?? test["BAO_TEST_SERVER"] {
            (key, project, client) = ("test", "demo-baomark", "test.apps.googleusercontent.com")
            auth = "http://\(server):9099/identitytoolkit.googleapis.com/v1"
            tokens = "http://\(server):9099/securetoken.googleapis.com/v1"
            files = "http://\(server):8080/v1"
            fakeReader = reader ?? test["BAO_TEST_READER"] ?? "reader@example.com"
        }
        #endif
        (self.key, self.project, self.client) = (key, project, client)
        super.init()
        // the keychain outlives the app: after deleting and installing again, start signed out
        if UserDefaults.standard.bool(forKey: "signedIn") { kept = Self.load() } else { Self.save(nil) }
    }

    // MARK: requests from the page

    func handle(_ a: [String: Any]) async throws -> Any {
        let book = a["key"] as? String ?? ""
        switch a["name"] as? String {
        case "account": return ["possible": possible, "google": !client.isEmpty, "email": email, "with": with]
        case "signIn": return try await signIn(with: a["with"] as? String ?? "google") ? ["email": email, "with": with] : [String: String]()
        case "signOut": forget(); return [String: String]()
        case "deleteAccount": return try await deleteAccount()
        case "cloudChanges": return ["docs": try await changes(since: a["since"] as? String ?? "")]
        case "cloudGet": if let d = try await get(book) { return d } else { return NSNull() }
        case "cloudPut": return try await put(book, a["data"] as? String ?? "", rev: a["rev"] as? String ?? "")
        case "cloudDrop": try await drop(book); return [String: String]()
        default: throw Problem("Unknown request")
        }
    }

    // MARK: signing in

    private func signIn(with: String, sameAs uid: String? = nil) async throws -> Bool {
        guard possible else { return false }
        let proof: String
        if with == "apple" {
            guard let apple = try await appleProof() else { return false }
            proof = apple
        } else {
            guard !client.isEmpty, let google = try await googleToken() else { return false }
            proof = "id_token=\(Self.escape(google))&providerId=google.com"
        }
        let a = try await ask("\(auth)/accounts:signInWithIdp?key=\(key)", [
            "postBody": proof, "requestUri": "http://localhost", "returnSecureToken": true,
        ])
        if a["needConfirmation"] as? Bool == true { throw Problem("other way") } // this email already signs in the other way
        guard a.status == 200, let id = a["localId"] as? String, let t = a["idToken"] as? String, let r = a["refreshToken"] as? String else { throw Problem(a.why) }
        if let uid, uid != id { throw Problem("other account") }
        token = t
        until = Date().addingTimeInterval((Double(a["expiresIn"] as? String ?? "") ?? 3600) - 120)
        kept = Kept(refresh: r, uid: id, email: a["email"] as? String ?? (with == "apple" ? "Your Apple Account" : "Google account"), with: with)
        Self.save(kept)
        UserDefaults.standard.set(true, forKey: "signedIn")
        return true
    }

    /// Google's own page in a sheet, so the app never sees a password. nil when the reader closes it.
    private func googleToken() async throws -> String? {
        #if DEBUG
        if let fakeReader { return Self.fake(fakeReader) }
        #endif
        let scheme = client.split(separator: ".").reversed().joined(separator: "."), back = scheme + ":/oauth2redirect"
        let secret = Self.random(), state = Self.random()
        var u = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        u.queryItems = [
            .init(name: "client_id", value: client), .init(name: "redirect_uri", value: back), .init(name: "response_type", value: "code"),
            .init(name: "scope", value: "openid email"), .init(name: "state", value: state), .init(name: "prompt", value: "select_account"),
            .init(name: "code_challenge", value: Self.plain(Data(SHA256.hash(data: Data(secret.utf8))))), .init(name: "code_challenge_method", value: "S256"),
        ]
        defer { page = nil }
        let answer: URL? = try await withCheckedThrowingContinuation { c in
            let s = ASWebAuthenticationSession(url: u.url!, callbackURLScheme: scheme) { url, error in
                if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin { c.resume(returning: nil) } else if let error { c.resume(throwing: error) } else { c.resume(returning: url) }
            }
            s.presentationContextProvider = self
            page = s
            s.start() // if it can't start, the block above is called with the reason
        }
        guard let answer else { return nil }
        let items = URLComponents(url: answer, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func item(_ name: String) -> String? { items.first { $0.name == name }?.value }
        if item("error") == "access_denied" { return nil }
        guard item("state") == state, let code = item("code") else { throw Problem("Google did not answer as expected") }
        let r = try await ask("https://oauth2.googleapis.com/token", form: ["code": code, "client_id": client, "code_verifier": secret, "grant_type": "authorization_code", "redirect_uri": back])
        guard r.status == 200, let id = r["id_token"] as? String else { throw Problem(r["error_description"] as? String ?? r.why) }
        return id
    }

    /// Apple's own sheet. It can hide the reader's email. Apple signs our one-time code into its answer, so an old answer can't be used again.
    private func appleProof() async throws -> String? {
        #if DEBUG
        if let fakeReader { return "id_token=\(Self.escape(Self.fake(fakeReader)))&providerId=apple.com" }
        #endif
        let once = Self.random()
        guard let c = try await askApple(once) else { return nil }
        guard let data = c.identityToken, let id = String(data: data, encoding: .utf8) else { throw Problem("Apple did not answer as expected") }
        appleCode = c.authorizationCode.flatMap { String(data: $0, encoding: .utf8) }
        return "id_token=\(Self.escape(id))&providerId=apple.com&nonce=\(Self.escape(once))"
    }
    private var appleCode: String?

    private func askApple(_ once: String) async throws -> ASAuthorizationAppleIDCredential? {
        guard appleAnswer == nil else { return nil }
        let r = ASAuthorizationAppleIDProvider().createRequest()
        r.requestedScopes = [.email]
        r.nonce = SHA256.hash(data: Data(once.utf8)).map { String(format: "%02x", $0) }.joined()
        let sheet = ASAuthorizationController(authorizationRequests: [r])
        sheet.delegate = self
        sheet.presentationContextProvider = self
        return try await withCheckedThrowingContinuation { appleAnswer = $0; sheet.performRequests() }
    }

    #if DEBUG
    private static func fake(_ who: String) -> String { "{\"sub\":\"\(who)\",\"email\":\"\(who)\",\"email_verified\":true}" }
    #endif

    private func forget() {
        kept = nil; token = ""; until = .distantPast; refreshing = nil
        Self.save(nil)
        UserDefaults.standard.set(false, forKey: "signedIn")
    }

    /// Erases the records first, then the account. Asks Apple or Google once more, so nobody else holding the phone can do it.
    private func deleteAccount() async throws -> [String: Any] {
        guard let uid = kept?.uid else { throw Problem("not signed in") }
        guard try await signIn(with: with, sameAs: uid) else { return ["cancelled": true] }
        while true {
            let some = try await changes(since: "", limit: 100)
            for d in some { try await drop(d["key"] ?? "") }
            if some.isEmpty { break }
        }
        // Apple wants its side of the link undone too. The reader's data is gone either way, so a refusal here doesn't stop the rest.
        if with == "apple", let code = appleCode {
            let r = try await ask("\(auth.replacingOccurrences(of: "/v1", with: "/v2"))/accounts:revokeToken?key=\(key)", ["providerId": "apple.com", "tokenType": "CODE", "token": code, "idToken": try await fresh()])
            if r.status != 200 { print("Apple link not undone:", r.why) }
            appleCode = nil
        }
        let a = try await ask("\(auth)/accounts:delete?key=\(key)", ["idToken": try await fresh()])
        guard a.status == 200 else { throw Problem(a.why) }
        forget()
        return [:]
    }

    /// A pass that works for an hour. Asked for once, even if several requests need it at the same moment.
    private func fresh() async throws -> String {
        guard let now = kept else { throw Problem("not signed in") }
        if until > Date() { return token }
        if let refreshing { return try await refreshing.value }
        let t = Task { () throws -> String in
            let a = try await ask("\(tokens)/token?key=\(key)", form: ["grant_type": "refresh_token", "refresh_token": now.refresh])
            guard a.status == 200, let id = a["id_token"] as? String else {
                // only when the account itself says no; not for a bad connection or a busy server
                if a.status == 400, ["TOKEN_EXPIRED", "USER_DISABLED", "USER_NOT_FOUND", "INVALID_REFRESH_TOKEN"].contains(where: a.why.contains), kept?.uid == now.uid { forget(); send(["type": "signedOut"]) }
                throw Problem(a.why)
            }
            guard kept?.uid == now.uid else { throw Problem("not signed in") }
            token = id
            until = Date().addingTimeInterval((Double(a["expires_in"] as? String ?? "") ?? 3600) - 120)
            if let r = a["refresh_token"] as? String, r != now.refresh { kept?.refresh = r; Self.save(kept) }
            return id
        }
        refreshing = t
        defer { refreshing = nil }
        return try await t.value
    }

    // MARK: records

    private var folder: String { "projects/\(project)/databases/(default)/documents/readers/\(kept?.uid ?? "")" }

    private static func record(_ d: [String: Any]) -> [String: String]? {
        guard let name = d["name"] as? String, let f = d["fields"] as? [String: [String: Any]], let rev = d["updateTime"] as? String,
              let data = f["data"]?["stringValue"] as? String, let at = f["at"]?["timestampValue"] as? String else { return nil }
        return ["key": String(name.split(separator: "/").last ?? ""), "data": data, "at": at, "rev": rev]
    }

    private func changes(since: String, limit: Int = 200) async throws -> [[String: String]] {
        var all: [[String: String]] = [], after = Self.earlier(since)
        while true {
            let pass = try await fresh()
            var q: [String: Any] = ["from": [["collectionId": "books"]], "orderBy": [["field": ["fieldPath": "at"]]], "limit": limit]
            if !after.isEmpty { q["where"] = ["fieldFilter": ["field": ["fieldPath": "at"], "op": "GREATER_THAN", "value": ["timestampValue": after]]] }
            let a = try await ask("\(files)/\(folder):runQuery", ["structuredQuery": q], pass: pass)
            guard a.status == 200, let rows = a.json as? [[String: Any]] else { throw Problem(a.why) }
            let some = rows.compactMap { ($0["document"] as? [String: Any]).flatMap(Self.record) }
            all += some
            guard limit == 200, some.count == limit, let last = some.last?["at"], last != after else { return all }
            after = last
        }
    }

    /// Two minutes earlier, for two phones saving at the same moment. Reading a record twice does no harm.
    nonisolated static func earlier(_ time: String) -> String {
        guard !time.isEmpty else { return "" }
        let f = ISO8601DateFormatter()
        let whole = time.split(separator: ".").first.map { $0.hasSuffix("Z") ? String($0) : $0 + "Z" } ?? time
        return f.date(from: whole).map { f.string(from: $0.addingTimeInterval(-120)) } ?? ""
    }

    private func path(_ book: String) throws -> String {
        guard book.range(of: "^([0-9a-f]{64}|[wcp]-[0-9a-z-]{6,40}(_[0-9a-z-]{6,40})?)$", options: .regularExpression) != nil else { throw Problem("Not a book") }
        return "\(folder)/books/\(book)"
    }

    private func get(_ book: String) async throws -> [String: String]? {
        let pass = try await fresh()
        let a = try await ask("\(files)/\(path(book))", method: "GET", pass: pass)
        if a.status == 404 { return nil }
        guard a.status == 200, let d = (a.json as? [String: Any]).flatMap(Self.record) else { throw Problem(a.why) }
        return d
    }

    /// Saves only if the account still holds the version this phone last saw; otherwise the page combines both first.
    private func put(_ book: String, _ data: String, rev: String) async throws -> [String: Any] {
        let pass = try await fresh()
        let a = try await ask("\(files)/projects/\(project)/databases/(default)/documents:commit", ["writes": [[
            "update": ["name": try path(book), "fields": ["data": ["stringValue": data]]],
            "updateTransforms": [["fieldPath": "at", "setToServerValue": "REQUEST_TIME"]],
            "currentDocument": rev.isEmpty ? ["exists": false] : ["updateTime": rev],
        ] as [String: Any]]], pass: pass)
        if a.status == 200, let r = (a["writeResults"] as? [[String: Any]])?.first?["updateTime"] as? String { return ["rev": r] }
        let kind = (a["error"] as? [String: Any])?["status"] as? String ?? ""
        if ["FAILED_PRECONDITION", "NOT_FOUND", "ALREADY_EXISTS", "ABORTED"].contains(kind) { return ["conflict": true] }
        throw Problem(a.why)
    }

    private func drop(_ book: String) async throws {
        let pass = try await fresh()
        let a = try await ask("\(files)/\(path(book))", method: "DELETE", pass: pass)
        guard a.status == 200 else { throw Problem(a.why) }
    }

    // MARK: helpers

    private func ask(_ address: String, _ body: [String: Any]? = nil, form: [String: String]? = nil, method: String = "POST", pass: String? = nil) async throws -> Answer {
        guard let url = URL(string: address) else { throw Problem("Bad address") }
        var r = URLRequest(url: url)
        r.httpMethod = method
        r.setValue(Bundle.main.bundleIdentifier, forHTTPHeaderField: "X-Ios-Bundle-Identifier")
        if let pass { r.setValue("Bearer \(pass)", forHTTPHeaderField: "Authorization") }
        if let body {
            r.httpBody = try JSONSerialization.data(withJSONObject: body)
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        } else if let form {
            r.httpBody = Data(form.map { "\($0.key)=\(Self.escape($0.value))" }.joined(separator: "&").utf8)
            r.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        }
        do {
            let (data, answer) = try await net.data(for: r)
            return Answer(status: (answer as? HTTPURLResponse)?.statusCode ?? 0, json: (try? JSONSerialization.jsonObject(with: data)) ?? [String: Any]())
        } catch let e as URLError { throw Problem("offline: \(e.code.rawValue)") }
    }

    nonisolated static func escape(_ s: String) -> String { s.addingPercentEncoding(withAllowedCharacters: CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")) ?? "" }
    private static func plain(_ d: Data) -> String { d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "") }
    private static func random() -> String { plain(Data(SymmetricKey(size: .bits256).withUnsafeBytes { Array($0) })) }

    /// The fingerprint of a book file: the same file gives the same one on every phone.
    nonisolated static func fingerprint(_ url: URL) throws -> String {
        let f = try FileHandle(forReadingFrom: url)
        defer { try? f.close() }
        var h = SHA256()
        while let part = try autoreleasepool(invoking: { try f.read(upToCount: 1 << 20) }), !part.isEmpty { h.update(data: part) }
        return h.finalize().map { String(format: "%02x", $0) }.joined()
    }

    private static let place: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "Baomark account"]
    private static func save(_ k: Kept?) {
        SecItemDelete(place as CFDictionary)
        guard let k, let data = try? JSONEncoder().encode(k) else { return }
        var item = place
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(item as CFDictionary, nil)
        if status != errSecSuccess { print("Keychain:", status) }
    }
    private static func load() -> Kept? {
        var q = place, out: CFTypeRef?
        q[kSecReturnData as String] = true
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return try? JSONDecoder().decode(Kept.self, from: data)
    }
}

extension Account: ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { window }
    private var window: ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
    }
}

extension Account: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { window }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        appleAnswer?.resume(returning: authorization.credential as? ASAuthorizationAppleIDCredential)
        appleAnswer = nil
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        if (error as? ASAuthorizationError)?.code == .canceled { appleAnswer?.resume(returning: nil) } else { appleAnswer?.resume(throwing: error) }
        appleAnswer = nil
    }
}
