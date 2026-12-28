# Bookbao

A friendly, ad-free book reader for iPhone. Reads EPUB, Word, text and PDF files. Books stay on the phone and it works with no internet. It grew out of the Shelf web app, which is unchanged on the `gh-pages` branch.

## Put it on your iPhone

Needs a Mac with Xcode 26 or later. The paid Apple account is not needed.

1. Open `bookbao/Bookbao.xcodeproj`.
2. In Xcode, Settings, Accounts, add your Apple Account.
3. Click the blue Bookbao icon in the left list, then Signing & Capabilities, and choose your name as the Team.
4. Plug in the iPhone, choose it at the top of the window, and press Run (Cmd+R). The first time, the phone asks you to turn on Developer Mode and to trust yourself in Settings, General, VPN & Device Management.

With a free Apple Account the app stops opening after 7 days. Press Run again to renew it. Your books stay, as long as you don't delete the app.

To just look at it, choose any iPhone simulator at the top and press Run.

## Getting books in

- **Add a book** in the app
- Share or "Open in" from LINE, Mail or Files, then choose Bookbao
- Files app, On My iPhone, Bookbao: files put here move into the app

## PDFs

A PDF opens as pages. **Read as text** turns it into a normal book with chapters, Listen, Look and Notes. Scans, and PDFs whose letters are scrambled inside, are read off the page pictures on the phone (`App/TextScanner.swift`).

## Selling it

The first 5 books are free (`FREE_BOOKS` in `Web/upgrade.js`) and nothing about paying shows before that. After that every new book needs the unlock, also when some are deleted. Books written in the app don't count. Running from Xcode uses a pretend shop (`Config/Bookbao.storekit`), so the button can be tried without paying. Before the App Store: create a non-consumable product with the id `com.aircopkrub.bookbao.unlimited` in App Store Connect, sign the Paid Apps agreement and join the Small Business Program.

## Counting what people use

`App/Stats.swift` sends anonymous counts to telemetrydeck.com: books added and finished, features used, and each step of the payment screen. Only the names listed in that file can leave the phone; never titles, text or notes. Readers can turn it off at the bottom of the home screen. It starts once `STATS_APP` and `STATS_NAMESPACE` in `Config/Base.xcconfig` are filled in. Runs from Xcode are marked as tests.

## Writing a book

Tap **Write**. Add chapters, change the cover, then Export: Word, EPUB, PDF (A5) or plain text. The writing is kept only on this phone, so export a copy now and then.

## Chapter words

`Web/chapters.js` holds the words that mark a chapter in each language (บทที่, Chapter, 第…章, Capítulo…). Add a word there, then run `node tools/test_chapters.mjs`.

## How it's made

| Folder | What it is |
| --- | --- |
| `App` | The iPhone side (Swift): book storage, file picking, sharing, reading aloud with the screen locked, haptics |
| `Web` | The screens and the reading engine from Shelf. `bao.js` draws Bao |
| `Config` | App id and file types |
| `tools` | `project.py` writes the Xcode project, `samples.py` makes sample books, `simulator.sh` takes the pictures |

The screens also run in a normal browser for quick checks: `python3 -m http.server` inside `Web`.

Each push to a `claude/` branch builds the app on GitHub and keeps simulator pictures with the run.

## The optional account

Signing in is only for people who want it. It saves the place in every book, highlights and notes, and the finished books,
so a new phone can carry on. Books written in the app are saved as a whole, chapter by chapter (`Web/drafts.js`). Uploaded files
and their covers are never stored. A new phone recognises a
book by its file: add the same file and the place and notes are back.

It stays hidden until these three are filled in at the bottom of `Config/Base.xcconfig`:

1. At [console.firebase.google.com](https://console.firebase.google.com) create a project "Bookbao" (Analytics can stay off).
2. **Build > Authentication > Get started > Google > Enable**.
3. **Build > Firestore Database > Create database**, location `asia-southeast1` (Singapore), production mode. In the
   **Rules** tab paste `firebase/firestore.rules` and publish. The rules are what keeps everyone's data apart.
4. **Project settings > Add app > iOS**, bundle id `com.aircopkrub.bookbao.dev`. Download `GoogleService-Info.plist`; it has
   `API_KEY`, `PROJECT_ID` and `CLIENT_ID` for `FIREBASE_KEY`, `FIREBASE_PROJECT` and `GOOGLE_CLIENT`. The final app id needs its own iOS app in the same project.

Before the App Store: Apple wants a private way to sign in next to Google (guideline 4.8), so add Sign in with Apple once the
paid account is approved. Deleting the account inside the app is already there.

How it works: `App/Account.swift` talks to Google and Firebase, `Web/account.js` decides when to save, `Web/merge.js` combines
two phones. Tests: `node tools/test_merge.mjs`, and with Firebase's test servers running `tools/test_rules.mjs`,
`tools/test_two_phones.cjs`, `tools/test_writing.cjs` and `Tests/AccountTests.swift`.
