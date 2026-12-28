import XCTest
@testable import Bookbao

/// Two phones and one account, against Firebase's test servers with the real privacy rules (started by the Mac build).
@MainActor
final class AccountTests: XCTestCase {
    private let book = String(repeating: "a", count: 64)

    override func setUp() async throws {
        UserDefaults.standard.set(false, forKey: "signedIn")
        guard let (_, r) = try? await URLSession.shared.data(from: URL(string: "http://127.0.0.1:9099/")!), (r as? HTTPURLResponse)?.statusCode == 200 else {
            if FileManager.default.fileExists(atPath: "/tmp/bookbao-test-servers") { return XCTFail("The test servers should be running") }
            throw XCTSkip("Firebase's test servers are not running")
        }
    }
    override func tearDown() async throws { UserDefaults.standard.set(false, forKey: "signedIn") }

    private func phone(_ who: String) async throws -> Account {
        let a = Account(testServer: "127.0.0.1", reader: who)
        let r = try await a.handle(["name": "signIn"]) as? [String: Any]
        XCTAssertEqual(r?["email"] as? String, who)
        return a
    }
    private func docs(_ a: Account, since: String = "") async throws -> [[String: String]] {
        let r = try await a.handle(["name": "cloudChanges", "since": since]) as? [String: Any]
        return try XCTUnwrap(r?["docs"] as? [[String: String]])
    }
    private func put(_ a: Account, _ data: String, rev: String = "") async throws -> [String: Any] {
        let r = try await a.handle(["name": "cloudPut", "key": book, "data": data, "rev": rev]) as? [String: Any]
        return try XCTUnwrap(r)
    }

    func testSavingReadingAndDeleting() async throws {
        let who = "\(UUID().uuidString.lowercased())@example.com"
        let one = try await phone(who), two = try await phone(who), stranger = try await phone("x" + who)
        let saved = try await put(one, "{\"หน้า\":1}")
        let first = try XCTUnwrap(saved["rev"] as? String)
        let seen = try await docs(two)
        XCTAssertEqual(seen.first?["data"], "{\"หน้า\":1}")
        XCTAssertEqual(seen.first?["rev"], first)
        let second = try await put(two, "{\"p\":2}", rev: first)
        XCTAssertNotNil(second["rev"])
        let late = try await put(one, "{\"p\":3}", rev: first) // phone one hasn't seen that yet
        XCTAssertEqual(late["conflict"] as? Bool, true)
        let again = try await put(one, "{\"p\":3}")
        XCTAssertEqual(again["conflict"] as? Bool, true)
        let now = try await one.handle(["name": "cloudGet", "key": book]) as? [String: String]
        XCTAssertEqual(now?["data"], "{\"p\":2}")
        let recent = try await docs(one, since: now?["at"] ?? "")
        XCTAssertEqual(recent.count, 1)
        let chapter = "c-0f8fad5b-d9cb-469f-a165-70867728950e_7c9e6679-7425-40de-944b-e07fc1f90ae7" // a book written in the app
        let wrote = try await one.handle(["name": "cloudPut", "key": chapter, "data": "{}", "rev": ""]) as? [String: Any]
        XCTAssertNotNil(wrote?["rev"])
        let others = try await docs(stranger)
        XCTAssertTrue(others.isEmpty)

        _ = try await one.handle(["name": "deleteAccount"])
        XCTAssertEqual(one.email, "")
        let back = try await phone(who)
        let left = try await docs(back)
        XCTAssertTrue(left.isEmpty)
    }

    func testStaysSignedInAndSignsOut() async throws {
        let who = "\(UUID().uuidString.lowercased())@example.com"
        _ = try await phone(who)
        let later = Account(testServer: "127.0.0.1", reader: who) // the app opened again: only the keychain is left
        XCTAssertEqual(later.email, who)
        let r = try await put(later, "{}")
        XCTAssertNotNil(r["rev"])
        _ = try await later.handle(["name": "signOut"])
        XCTAssertEqual(Account(testServer: "127.0.0.1").email, "")
    }

    func testSignInWithApple() async throws {
        let who = "\(UUID().uuidString.lowercased())@example.com"
        let a = Account(testServer: "127.0.0.1", reader: who)
        let r = try await a.handle(["name": "signIn", "with": "apple"]) as? [String: Any]
        XCTAssertEqual(r?["with"] as? String, "apple")
        let later = try await Account(testServer: "127.0.0.1", reader: who).handle(["name": "account"]) as? [String: Any]
        XCTAssertEqual(later?["with"] as? String, "apple")
        _ = try await put(a, "{}")
        _ = try await a.handle(["name": "deleteAccount"])
        XCTAssertEqual(a.email, "")
    }

    func testHelpers() throws {
        XCTAssertEqual(Account.earlier("2026-12-28T01:44:02.123456Z"), "2026-12-28T01:42:02Z")
        XCTAssertEqual(Account.earlier("2026-12-28T01:44:02Z"), "2026-12-28T01:42:02Z")
        XCTAssertEqual(Account.escape("a+b/c=&ก"), "a%2Bb%2Fc%3D%26%E0%B8%81")
        let f = FileManager.default.temporaryDirectory.appendingPathComponent("sum")
        try Data("abc".utf8).write(to: f)
        XCTAssertEqual(try Account.fingerprint(f), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    }
}
