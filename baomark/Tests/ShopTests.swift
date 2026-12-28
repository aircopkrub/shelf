import StoreKitTest
import XCTest
@testable import Baomark

/// Buys, forgets and refunds the unlock in Apple's pretend shop. No real money.
@MainActor
final class ShopTests: XCTestCase {
    /// A clean shop. Clearing an earlier test's purchase takes the phone a moment, so wait until it is really gone.
    private func session() async throws -> SKTestSession {
        let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("Config/Baomark.storekit")
        let s = try SKTestSession(contentsOf: file)
        s.resetToDefaultState()
        s.clearTransactions()
        s.disableDialogs = true
        let probe = Shop()
        await probe.check()
        for _ in 0 ..< 40 where probe.owned { try await Task.sleep(for: .milliseconds(250)); await probe.check() }
        XCTAssertFalse(probe.owned, "an earlier test's purchase is still there")
        return s
    }

    func testBuyingUnlocksAndStaysUnlocked() async throws {
        let s = try await session()
        let shop = Shop()
        await shop.load()
        XCTAssertFalse(shop.owned)
        XCTAssertNotNil(shop.product, "the product was not found")
        print("PRICE", shop.product?.displayPrice ?? "-")
        let result = await shop.buy()
        XCTAssertEqual(result, "bought")
        XCTAssertTrue(shop.owned)
        let later = Shop() // the app opened again
        await later.check()
        XCTAssertTrue(later.owned)
        withExtendedLifetime(s) {}
    }

    func testRefundLocksAgain() async throws {
        let s = try await session()
        let shop = Shop()
        await shop.buy()
        XCTAssertTrue(shop.owned)
        let t = try XCTUnwrap(s.allTransactions().first)
        try s.refundTransaction(identifier: t.identifier)
        for _ in 0 ..< 20 where shop.owned { try await Task.sleep(for: .milliseconds(250)); await shop.check() }
        XCTAssertFalse(shop.owned)
    }

    func testFailedPaymentUnlocksNothing() async throws {
        let s = try await session()
        let shop = Shop()
        await shop.load()
        XCTAssertFalse(shop.owned, "owned before paying")
        s.failTransactionsEnabled = true
        let result = await shop.buy()
        XCTAssertNotEqual(result, "bought")
        XCTAssertFalse(shop.owned, "a failed payment unlocked the app")
        await shop.check()
        XCTAssertFalse(shop.owned, "a failed payment left a purchase behind")
    }
}
