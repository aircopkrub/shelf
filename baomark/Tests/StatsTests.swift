import XCTest
@testable import Baomark

/// Nothing about a person's books may leave the phone.
@MainActor
final class StatsTests: XCTestCase {
    override func setUp() async throws { for k in ["statsQueue", "statsOff", "statsReader"] { UserDefaults.standard.removeObject(forKey: k) } }

    func testOnlyListedNamesAndShortWordsPass() {
        XCTAssertNil(Stats.clean("My secret book", [:]))
        let e = Stats.clean("Book.added", ["kind": "epub", "language": "th", "books": "6-10", "title": "ฝนแรก", "from": "a very long private sentence", "result": "ฝน", "minutes": 12.7])
        XCTAssertEqual(e?.count, 5)
        XCTAssertEqual(e?["Baomark.kind"] as? String, "epub")
        XCTAssertEqual(e?["Baomark.minutes"] as? Int, 12)
        XCTAssertNil(e?["Baomark.from"])
        XCTAssertNil(e?["Baomark.title"])
    }

    func testSendsTheRightShapeAndKeepsEventsWithoutInternet() async throws {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [FakeNet.self]
        let stats = Stats(app: "TEST-APP", namespace: "com.test", net: URLSession(configuration: config))
        stats.track("Book.added", ["kind": "pdf"])
        FakeNet.status = 503
        await stats.flush()
        FakeNet.status = 200
        await stats.flush()
        await stats.flush() // nothing left, so nothing is sent
        XCTAssertEqual(FakeNet.sent.count, 2)
        XCTAssertEqual(FakeNet.sent.last?.0.absoluteString, "https://nom.telemetrydeck.com/v3/com.test/")
        let list = try XCTUnwrap(JSONSerialization.jsonObject(with: XCTUnwrap(FakeNet.sent.last?.1)) as? [[String: Any]])
        XCTAssertEqual(list.count, 1)
        for key in ["appID", "clientUser", "receivedAt", "type", "isTestMode"] { XCTAssertTrue(list[0][key] is String, key) }
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-")
        for key in list[0].keys { XCTAssertTrue(key.unicodeScalars.allSatisfy(allowed.contains), key) }
    }

    func testOffSendsNothing() async {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [FakeNet.self]
        FakeNet.sent = []
        let stats = Stats(app: "TEST-APP", namespace: "com.test", net: URLSession(configuration: config))
        stats.track("App.opened")
        stats.set(on: false)
        stats.track("App.opened")
        await stats.flush()
        XCTAssertTrue(FakeNet.sent.isEmpty)
    }
}

private final class FakeNet: URLProtocol {
    nonisolated(unsafe) static var status = 200
    nonisolated(unsafe) static var sent: [(URL, Data)] = []
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        var body = request.httpBody ?? Data()
        if body.isEmpty, let s = request.httpBodyStream {
            s.open(); var b = [UInt8](repeating: 0, count: 4096)
            while case let n = s.read(&b, maxLength: b.count), n > 0 { body.append(contentsOf: b[0 ..< n]) }
        }
        Self.sent.append((request.url!, body))
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: Self.status, httpVersion: nil, headerFields: nil)!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data())
        client?.urlProtocolDidFinishLoading(self)
    }
}
