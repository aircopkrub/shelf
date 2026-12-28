import SwiftUI

@main
struct BaomarkApp: App {
    @StateObject private var reader = Reader()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ReaderView(reader: reader)
                .ignoresSafeArea()
                .background(Color(reader.pageColor).ignoresSafeArea())
                .preferredColorScheme(reader.isDark ? .dark : .light)
                .onOpenURL { reader.open($0) } // "Open in Baomark" from LINE, Mail, Files…
        }
        .onChange(of: phase) { _, now in
            if now == .active { reader.importFromFolder(); reader.stats.track("App.opened") }
            if now == .background { reader.lastSave() }
            if now != .inactive { Task { await reader.stats.flush() } }
        }
    }
}
