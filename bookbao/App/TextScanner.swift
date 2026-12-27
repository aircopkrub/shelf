import CoreGraphics
import Vision

/// Reads the letters off a PDF page picture, on the phone, for scans and for files whose text is scrambled inside.
enum TextScanner {
    enum Problem: LocalizedError {
        case page
        var errorDescription: String? { "This page can't be opened" }
    }

    /// Lines from top to bottom, in points from the top left corner of the page.
    static func read(_ url: URL, page number: Int, languages: [String]) throws -> [String: Any] {
        guard let doc = CGPDFDocument(url as CFURL), let page = doc.page(at: number) else { throw Problem.page }
        let box = page.getBoxRect(.cropBox), turned = page.rotationAngle % 180 != 0
        let size = turned ? CGSize(width: box.height, height: box.width) : box.size
        guard size.width > 0, size.height > 0 else { throw Problem.page }
        let k = 2000 / max(size.width, size.height), w = Int(size.width * k), h = Int(size.height * k)
        guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { throw Problem.page }
        ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
        ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
        ctx.scaleBy(x: k, y: k)
        // getDrawingTransform never enlarges, so the page is drawn at its own size on a scaled canvas
        ctx.concatenate(page.getDrawingTransform(.cropBox, rect: CGRect(origin: .zero, size: size), rotate: 0, preserveAspectRatio: true))
        ctx.drawPDFPage(page)
        guard let image = ctx.makeImage() else { throw Problem.page }

        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        let known = try request.supportedRecognitionLanguages()
        let wanted = languages.compactMap { l in known.first { $0 == l } ?? known.first { $0.hasPrefix(l.prefix(2) + "-") } }
        if wanted.isEmpty { request.automaticallyDetectsLanguage = true } else { request.recognitionLanguages = wanted }
        try VNImageRequestHandler(cgImage: image).perform([request])
        var score = 0.0 // how much was read, and how surely: tells which language fits a page
        let lines: [[String: Any]] = (request.results ?? []).compactMap { r in
            guard let t = r.topCandidates(1).first, t.confidence > 0.2 else { return nil }
            score += Double(t.confidence) * Double(t.string.count)
            let b = r.boundingBox
            return ["s": t.string, "x": b.minX * size.width, "x1": b.maxX * size.width, "y": (1 - b.minY) * size.height, "size": b.height * size.height]
        }
        return ["w": size.width, "h": size.height, "lines": lines, "languages": wanted, "score": score]
    }
}
