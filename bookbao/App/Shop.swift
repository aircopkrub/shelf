import StoreKit

/// The one thing for sale: unlimited books, paid once. Apple handles the money and remembers who bought it.
@MainActor
final class Shop {
    static let unlimited = "com.aircopkrub.bookbao.unlimited"
    var send: ([String: Any]) -> Void = { _ in }
    private(set) var owned = false
    private(set) var product: Product?
    private var watcher: Task<Void, Never>?

    init() {
        // purchases approved later by a parent, made on another device, or refunded
        watcher = Task { [weak self] in
            for await update in Transaction.updates {
                if case .verified(let t) = update { await t.finish() }
                await self?.check()
                self?.report()
            }
        }
    }

    deinit { watcher?.cancel() }

    /// Works with no internet: the phone keeps the signed receipt.
    func check() async {
        #if DEBUG
        if ProcessInfo.processInfo.environment["BAO_PLUS"] != nil { owned = true; return }
        #endif
        var found = false
        for await item in Transaction.currentEntitlements {
            if case .verified(let t) = item, t.productID == Shop.unlimited, t.revocationDate == nil { found = true }
        }
        owned = found
    }

    func load() async {
        await check()
        report()
        if product == nil { product = try? await Product.products(for: [Shop.unlimited]).first }
        report(loaded: true)
    }

    @discardableResult
    func buy() async -> String {
        if product == nil { product = try? await Product.products(for: [Shop.unlimited]).first }
        guard let product else { report("unavailable"); return "unavailable" }
        var result = "failed"
        do {
            switch try await product.purchase() {
            case .success(.verified(let t)): await t.finish(); await check(); result = owned ? "bought" : "failed"
            case .success(.unverified): result = "failed"
            case .userCancelled: result = "cancelled"
            case .pending: result = "pending"
            @unknown default: result = "failed"
            }
        } catch { print("Purchase:", error) }
        report(result)
        return result
    }

    func restore() async {
        do { try await AppStore.sync() } catch { return report("cancelled") }
        await check()
        report(owned ? "restored" : "nothing")
    }

    private func report(_ result: String = "", loaded: Bool = false) {
        send(["type": "shop", "owned": owned, "price": product?.displayPrice ?? "", "result": result, "loaded": loaded, "used": UserDefaults.standard.bool(forKey: "freeUsed")])
    }
}
