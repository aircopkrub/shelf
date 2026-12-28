import UIKit
import WebKit

/// Prints a book written in the app into an A5 PDF: the cover first, then numbered pages.
@MainActor
final class PdfMaker: NSObject, WKNavigationDelegate {
    private let web: WKWebView
    private let cover: UIImage?
    private var done: ((Data?, Int) -> Void)?

    init(html: String, cover: UIImage?, done: @escaping (Data?, Int) -> Void) {
        web = WKWebView(frame: CGRect(x: 0, y: 0, width: 420, height: 595))
        self.cover = cover
        self.done = done
        super.init()
        web.navigationDelegate = self
        web.loadHTMLString(html, baseURL: nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Task {
            try? await Task.sleep(for: .milliseconds(300)) // let the text settle before measuring pages
            let (data, pages) = render()
            finish(data, pages)
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish(nil, 0) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish(nil, 0) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { finish(nil, 0) }

    private func finish(_ data: Data?, _ pages: Int) {
        done?(data, pages)
        done = nil
    }

    private func render() -> (Data?, Int) {
        let paper = CGRect(x: 0, y: 0, width: 419.5, height: 595.3) // A5
        let printer = Pages()
        printer.footerHeight = 40
        printer.addPrintFormatter(web.viewPrintFormatter(), startingAtPageAt: 0)
        printer.setValue(paper, forKey: "paperRect")
        printer.setValue(paper.inset(by: UIEdgeInsets(top: 50, left: 48, bottom: 14, right: 48)), forKey: "printableRect")
        let count = printer.numberOfPages
        guard count > 0 else { return (nil, 0) }
        let out = NSMutableData()
        UIGraphicsBeginPDFContextToData(out, paper, nil)
        if let cover {
            UIGraphicsBeginPDFPage()
            let k = max(paper.width / cover.size.width, paper.height / cover.size.height)
            let size = CGSize(width: cover.size.width * k, height: cover.size.height * k)
            cover.draw(in: CGRect(x: (paper.width - size.width) / 2, y: (paper.height - size.height) / 2, width: size.width, height: size.height))
        }
        printer.prepare(forDrawingPages: NSRange(location: 0, length: count))
        for i in 0 ..< count {
            UIGraphicsBeginPDFPage()
            printer.drawPage(at: i, in: paper)
        }
        UIGraphicsEndPDFContext()
        return (out as Data, count + (cover == nil ? 0 : 1))
    }

    private final class Pages: UIPrintPageRenderer {
        override func drawFooterForPage(at index: Int, in rect: CGRect) {
            guard index > 0 else { return } // not on the title page
            let text = "\(index + 1)" as NSString
            let style: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: 9), .foregroundColor: UIColor.darkGray]
            let w = text.size(withAttributes: style).width
            text.draw(at: CGPoint(x: rect.midX - w / 2, y: rect.midY), withAttributes: style)
        }
    }
}
