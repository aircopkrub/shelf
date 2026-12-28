import UniformTypeIdentifiers
import WebKit

/// Serves the reading page (the Web folder) and the books to it, as bao://app/… Nothing touches the network.
final class PageFiles: NSObject, WKURLSchemeHandler {
    private let store: Store
    private let queue = DispatchQueue(label: "page-files", qos: .userInitiated, attributes: .concurrent)
    // Main thread only, and the only place that holds a task: WebKit stops the app if a task is let go on another thread.
    private var live: [ObjectIdentifier: WKURLSchemeTask] = [:]
    private let web = Bundle.main.bundleURL.appendingPathComponent("Web").standardizedFileURL

    init(store: Store) { self.store = store }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let key = ObjectIdentifier(task)
        live[key] = task
        queue.async { [self] in
            let file = locate(url), data = file.flatMap { try? Data(contentsOf: $0, options: .mappedIfSafe) }
            let type = url.path.hasPrefix("/_") ? "application/octet-stream" : Self.mime(url.pathExtension)
            DispatchQueue.main.async { [self] in
                guard let task = live.removeValue(forKey: key) else { return } // the page moved on
                let head = ["Content-Type": type, "Content-Length": String(data?.count ?? 0), "Cache-Control": "no-store"]
                task.didReceive(HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: head)!)
                task.didReceive(data ?? Data())
                task.didFinish()
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { live[ObjectIdentifier(task)] = nil }

    private func locate(_ url: URL) -> URL? {
        let parts = url.pathComponents.filter { $0 != "/" }
        if parts.count == 2 {
            switch parts[0] {
            case "_book": return store.url(.books, parts[1])
            case "_cover": return store.url(.covers, parts[1])
            case "_inbox": return store.incoming(parts[1])?.url
            default: break
            }
        }
        let file = web.appendingPathComponent(parts.isEmpty ? "index.html" : parts.joined(separator: "/")).standardizedFileURL
        return file.path.hasPrefix(web.path + "/") ? file : nil
    }

    private static func mime(_ ext: String) -> String {
        switch ext.lowercased() {
        case "", "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "woff2": return "font/woff2"
        default: return UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
        }
    }
}
