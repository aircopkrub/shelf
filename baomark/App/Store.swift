import Foundation

/// The library on disk. Everything stays inside the app:
///   Library/books/<id>   the original file (and <id>-text, the words of a PDF)
///   Library/meta/<id>    title, progress, notes (JSON written by the page)
///   Library/covers/<id>  the book's own cover, and <id>-own for one the reader chose
/// Books written in the app are kept the same way; their file is JSON with the chapters.
/// New files wait in a temporary inbox until the page has read their title and cover.
final class Store {
    enum Folder: String { case books, meta, covers }
    struct Incoming { let url: URL; let name: String; let original: URL? }

    static let types: Set<String> = ["epub", "docx", "txt", "text", "md", "pdf"]
    private let files = FileManager.default
    private let root: URL
    private let inbox: URL
    private let lock = NSLock()
    private var waiting: [String: Incoming] = [:]

    init() {
        root = files.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Library")
        inbox = files.temporaryDirectory.appendingPathComponent("inbox")
        try? files.removeItem(at: inbox)
        try? files.createDirectory(at: inbox, withIntermediateDirectories: true)
        for f in ["books", "meta", "covers"] {
            try? files.createDirectory(at: root.appendingPathComponent(f), withIntermediateDirectories: true)
        }
    }

    /// Ids come from the page. Only plain letters, digits and dashes may become file names.
    static func safe(_ id: String) -> String? {
        let ok = !id.isEmpty && id.count <= 64 && id.unicodeScalars.allSatisfy { $0.isASCII && (CharacterSet.alphanumerics.contains($0) || $0 == "-") }
        return ok ? id : nil
    }

    func url(_ folder: Folder, _ id: String) -> URL? {
        Store.safe(id).map { root.appendingPathComponent(folder.rawValue).appendingPathComponent($0) }
    }

    // MARK: library

    func allMeta() -> String {
        let urls = (try? files.contentsOfDirectory(at: root.appendingPathComponent("meta"), includingPropertiesForKeys: nil)) ?? []
        return "[" + urls.compactMap { try? String(contentsOf: $0, encoding: .utf8) }.joined(separator: ",") + "]"
    }

    func meta(_ id: String) -> String {
        url(.meta, id).flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? "null"
    }

    /// `creating` is false for ordinary saves, so a late save can't bring back a deleted book.
    func putMeta(_ id: String, json: String, creating: Bool = false) throws {
        guard let u = url(.meta, id) else { throw CocoaError(.fileWriteInvalidFileName) }
        guard creating || files.fileExists(atPath: u.path) else { return }
        try Data(json.utf8).write(to: u, options: .atomic)
    }

    func add(_ id: String, token: String, json: String, cover: Data?) throws {
        guard let item = incoming(token), let book = url(.books, id), let c = url(.covers, id) else { throw CocoaError(.fileNoSuchFile) }
        try files.copyItem(at: item.url, to: book)
        do {
            if let cover, !cover.isEmpty { try cover.write(to: c, options: .atomic) }
            try putMeta(id, json: json, creating: true)
        } catch {
            remove(id)
            throw error
        }
        drop(token, done: true)
    }

    func create(_ id: String, json: String, text: String) throws {
        guard let book = url(.books, id) else { throw CocoaError(.fileWriteInvalidFileName) }
        try Data(text.utf8).write(to: book, options: .atomic)
        try putMeta(id, json: json, creating: true)
    }

    /// Only for books that exist, so a late save can't bring back a deleted one.
    func save(_ id: String, text: String) throws {
        guard let book = url(.books, id), files.fileExists(atPath: book.path) else { throw CocoaError(.fileNoSuchFile) }
        try Data(text.utf8).write(to: book, options: .atomic)
    }

    /// The words of a PDF, worked out by the page once.
    func putText(_ id: String, text: String) throws {
        guard let book = url(.books, id), files.fileExists(atPath: book.path), let words = url(.books, id + "-text") else { return }
        try Data(text.utf8).write(to: words, options: .atomic)
    }

    /// Deletes the file of a finished book. Its cover and title stay for the finished shelf.
    func retire(_ id: String) {
        for name in [id, id + "-text"] { if let u = url(.books, name) { try? files.removeItem(at: u) } }
    }

    func setCover(_ id: String, _ data: Data?) throws {
        guard let c = url(.covers, id + "-own") else { throw CocoaError(.fileWriteInvalidFileName) }
        if let data, !data.isEmpty { try data.write(to: c, options: .atomic) } else { try? files.removeItem(at: c) }
    }

    func remove(_ id: String) {
        retire(id)
        if let own = url(.covers, id + "-own") { try? files.removeItem(at: own) }
        for f in [Folder.meta, .books, .covers] { if let u = url(f, id) { try? files.removeItem(at: u) } }
    }

    // MARK: inbox

    func incoming(_ token: String) -> Incoming? {
        lock.lock(); defer { lock.unlock() }
        return waiting[token]
    }

    /// Copies a file in and returns what the page needs to fetch it.
    func receive(_ source: URL, removeOriginal: Bool) -> [String: Any]? {
        let scoped = source.startAccessingSecurityScopedResource()
        defer { if scoped { source.stopAccessingSecurityScopedResource() } }
        let token = UUID().uuidString, copy = inbox.appendingPathComponent(token)
        var failure: NSError?, copied = false
        NSFileCoordinator().coordinate(readingItemAt: source, options: .withoutChanges, error: &failure) { url in
            copied = (try? files.copyItem(at: url, to: copy)) != nil
        }
        guard copied else { return nil }
        lock.lock(); defer { lock.unlock() }
        waiting[token] = Incoming(url: copy, name: source.lastPathComponent, original: removeOriginal ? source : nil)
        return ["token": token, "name": source.lastPathComponent]
    }

    /// done = it is in the library now. Otherwise the original in the Baomark folder is left alone and not tried again.
    func drop(_ token: String, done: Bool) {
        lock.lock()
        let item = waiting.removeValue(forKey: token)
        lock.unlock()
        guard let item else { return }
        try? files.removeItem(at: item.url)
        guard let original = item.original else { return }
        if done { try? files.removeItem(at: original) } else {
            var skip = UserDefaults.standard.stringArray(forKey: "skip") ?? []
            skip.append(item.name)
            UserDefaults.standard.set(skip, forKey: "skip")
        }
    }

    /// Books put into "On My iPhone > Baomark" with the Files app. They move into the library.
    func folderFiles() -> [URL] {
        let docs = files.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let skip = Set(UserDefaults.standard.stringArray(forKey: "skip") ?? [])
        lock.lock(); let busy = Set(waiting.values.compactMap { $0.original?.lastPathComponent }); lock.unlock()
        let all = (try? files.contentsOfDirectory(at: docs, includingPropertiesForKeys: nil, options: .skipsHiddenFiles)) ?? []
        return all.filter { Store.types.contains($0.pathExtension.lowercased()) && !skip.contains($0.lastPathComponent) && !busy.contains($0.lastPathComponent) }
    }
}
