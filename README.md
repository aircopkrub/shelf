# Shelf — local, ad-free reader

Static PWA (HTML + JS, no build step, no server code). Reads **EPUB**, **Word .docx**, **.txt** and stores/reads **PDF**.
Files are kept in the browser's IndexedDB on the device. Nothing is uploaded: the page's Content-Security-Policy
blocks every network request outside its own origin, so no ads, analytics or trackers can load even by accident.

**Live:** https://aircopkrub.github.io/shelf/ — served by GitHub Pages from the `gh-pages` branch of the public
`aircopkrub/shelf` repo (formerly `twittertest`; its old files remain on `master`). To update: copy this folder onto
that branch, bump `VERSION` in `sw.js`, push.

## Review notes (Lily House editors)

- Select text → highlight (4 colours), 💬 comment, or ✎ suggest an edit. Tap a note in the text to see / change / delete it.
- 🖍 button: all notes for the book, filter by type or colour, tap to jump.
- **Send back as Word**: for a .docx, the original file comes back with real Word comments, Word highlights and
  Track Changes (accept/reject in Word); formatting is kept. EPUB/.txt books export to a new Word file.
  Thai rules applied (U+200B between Thai words, th-TH tags, compatibilityMode 15; new files TH SarabunPSK 16 + thaiDistribute).
- **Highlights → Word / Copy highlights**: highlighted passages with chapter names, for marketing material.
- Notes live on the device with the book (IndexedDB). Code: notes.js (UI, anchors), docxout.js (Word output).

## Features
- **EPUB / DOCX / TXT → one continuous scroll** (MEB-style), whole book in one flow, no page breaks
- Font size (A−/A+ or slider in Aa; pinch on the text does nothing, so you never lose your place), line spacing, margins, font (Sans / Serif / Thai looped / Mono)
- Themes: Light, Sepia, Green, Dark, Black, plus a screen-dimming "Light" slider
- Tap the middle to show/hide controls; tap the left/right side to scroll a screen up/down (can be turned off)
- Remembers your exact position per book, and keeps your place when you change font size or rotate
- Table of contents (EPUB nav/NCX; DOCX headings; TXT lines like `บทที่ / ตอนที่ / Chapter`)
- Position slider + % + current chapter name
- Thai legacy text files (TIS-620 / Windows-874) are detected automatically
- Read aloud (▶︎ in the top bar): phone's own Thai voice, offline; highlights + follows the paragraph, speed, prev/next, keeps the screen awake
- PDF: continuous vertical pages, zoom (buttons, pinch, Ctrl+scroll), remembers page and zoom, "save a copy"
- Shelf: covers (EPUB cover / PDF first page), progress bars, search, sort, rename, mark unread, delete
- Works offline after the first load (service worker); installable to the home screen

Not supported: old `.doc` (save as .docx), DRM-protected EPUBs (e.g. books bought on MEB), highlights/bookmarks (not built yet).

## Run it
It has to be served over `http://localhost` or `https://` (browsers block modules/workers/IndexedDB-persistence on `file://`).

PC:
```
cd projects/personal/reader
python -m http.server 8000      # then open http://localhost:8000
```

### iPhone (iOS 16.4+)
1. Host this folder on any HTTPS static host (Cloudflare Pages / Netlify: drag-and-drop the folder, no build settings).
2. Open the URL in **Safari** → Share → **Add to Home Screen** → open Shelf from the Home Screen icon.
   This step matters: Safari can delete a plain website's storage after 7 days without a visit; Home Screen apps keep it.
   The app shows this hint on iPhone until it's installed (or dismissed).
3. Add file → pick from the Files app (iCloud Drive, Downloads, On My iPhone…). To get a file from LINE/Mail, first "Save to Files".
4. "Save a copy" opens the iOS share sheet (Save to Files, Books, AirDrop).

iPhone-specific handling: PNG Home Screen icons, pinch on text disabled (no font change, Safari page zoom blocked while reading),
no double-tap zoom, Thai fonts use iOS's Sukhumvit Set (sans) / Thonburi (looped), file picker unrestricted
(iOS greys out .epub for some type filters). Not possible on iOS web apps: "Open in Shelf" from other apps.

Each person's browser keeps its own library, so hosting the app doesn't expose anyone's files.

## Files
- `index.html`, `styles.css` — UI
- `app.js` — shelf, reader, settings, position memory
- `formats.js` — EPUB/DOCX/TXT → sanitised HTML + TOC
- `pdfview.js` — pdf.js continuous viewer
- `db.js` — IndexedDB storage
- `sw.js` — offline cache (bump `VERSION` when files change)
- `vendor/` — JSZip 3.10, mammoth 1.x, pdf.js 4.x (legacy build) with cmaps + standard fonts; licenses alongside
