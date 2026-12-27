import AVFoundation
import MediaPlayer
import UIKit

/// Reads aloud with the phone's own voices. The queue lives here, so it carries on with the screen locked,
/// and the lock screen shows the book with play, pause and skip.
@MainActor
final class Speaker: NSObject, AVSpeechSynthesizerDelegate {
    struct Piece { let block: Int; let chunk: Int; let text: String; let thai: Bool; let pause: Double }

    var send: ([String: Any]) -> Void = { _ in }

    private let synth = AVSpeechSynthesizer()
    private var pieces: [Piece] = []
    private var at = 0, gen = 0, more = false
    private var playing = false, waiting = false
    private var rate = 1.0, thaiVoice = "", englishVoice = ""
    private var spoken: AVSpeechUtterance?
    private var commandsReady = false

    override init() {
        super.init()
        synth.delegate = self
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            let began = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue
            if began { MainActor.assumeIsolated { self?.pause() } } // a call, Siri, another app
        }
        NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] note in
            let gone = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue
            if gone { MainActor.assumeIsolated { self?.pause() } } // headphones pulled out
        }
    }

    static func voices() -> [[String: Any]] {
        AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("th") || $0.language.hasPrefix("en") }.map {
            let q = $0.quality == .premium ? " (Premium)" : $0.quality == .enhanced ? " (Enhanced)" : ""
            return ["voiceURI": $0.identifier, "name": $0.name + ($0.name.contains("(") ? "" : q), "lang": $0.language, "localService": true]
        }
    }

    // MARK: from the page

    func start(_ a: [String: Any]) {
        gen = a["gen"] as? Int ?? 0
        pieces = Self.pieces(a["items"])
        more = a["more"] as? Bool ?? false
        rate = (a["rate"] as? NSNumber)?.doubleValue ?? 1
        thaiVoice = a["th"] as? String ?? ""; englishVoice = a["en"] as? String ?? ""
        at = 0
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
        try? AVAudioSession.sharedInstance().setActive(true)
        setUpCommands()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: a["title"] as? String ?? "Bookbao",
            MPMediaItemPropertyArtist: a["author"] as? String ?? "",
            MPNowPlayingInfoPropertyPlaybackRate: 1.0,
        ]
        play()
    }

    func add(_ a: [String: Any]) {
        guard a["gen"] as? Int == gen else { return }
        pieces += Self.pieces(a["items"])
        more = a["more"] as? Bool ?? false
        if waiting && playing { speak() }
    }

    func pause() {
        guard playing else { return }
        playing = false; waiting = false
        silence()
        changed()
    }

    func play() {
        guard !pieces.isEmpty || more else { finish(); return }
        playing = true
        silence()
        speak()
        changed()
    }

    func stop() {
        playing = false; waiting = false; pieces = []; more = false
        silence()
        UIApplication.shared.isIdleTimerDisabled = false
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    func test(text: String, voice: String, rate: Double) {
        if playing { pause() }
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
        silence()
        let u = AVSpeechUtterance(string: text)
        u.voice = AVSpeechSynthesisVoice(identifier: voice) ?? AVSpeechSynthesisVoice(language: "th-TH")
        u.rate = Self.speed(rate)
        synth.speak(u)
    }

    /// Tells the page where the voice is (also after the phone was locked).
    func report() {
        guard pieces.indices.contains(at) else { return }
        send(["type": "tts", "gen": gen, "b": pieces[at].block, "c": pieces[at].chunk, "playing": playing])
    }

    // MARK: speaking

    private func speak() {
        guard playing else { return }
        guard pieces.indices.contains(at) else {
            if more { waiting = true } else { finish() }
            return
        }
        waiting = false
        let p = pieces[at], u = AVSpeechUtterance(string: p.text)
        u.voice = (p.thai ? AVSpeechSynthesisVoice(identifier: thaiVoice) : AVSpeechSynthesisVoice(identifier: englishVoice))
            ?? AVSpeechSynthesisVoice(language: p.thai ? "th-TH" : "en-US")
        u.rate = Self.speed(rate)
        u.postUtteranceDelay = p.pause / 1000 / rate
        spoken = u
        synth.speak(u)
        report()
    }

    private func silence() {
        spoken = nil
        if synth.isSpeaking { synth.stopSpeaking(at: .immediate) }
    }

    private func finish() {
        let g = gen
        stop()
        send(["type": "ttsEnd", "gen": g])
    }

    private func changed() {
        UIApplication.shared.isIdleTimerDisabled = playing
        MPNowPlayingInfoCenter.default().nowPlayingInfo?[MPNowPlayingInfoPropertyPlaybackRate] = playing ? 1.0 : 0.0
        report()
    }

    /// Next or previous paragraph, from the lock screen.
    private func skip(_ dir: Int) {
        guard pieces.indices.contains(at) else { return }
        let now = pieces[at].block
        if dir > 0 { at = pieces[at...].firstIndex { $0.block > now } ?? pieces.count - 1 } else {
            let before = pieces[..<at].last { $0.block < now }?.block ?? now
            at = pieces.firstIndex { $0.block == before } ?? 0
        }
        play()
    }

    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        let id = ObjectIdentifier(u)
        DispatchQueue.main.async {
            MainActor.assumeIsolated {
                guard let now = self.spoken, ObjectIdentifier(now) == id else { return }
                self.at += 1
                self.speak()
            }
        }
    }

    private func setUpCommands() {
        guard !commandsReady else { return }
        commandsReady = true
        let c = MPRemoteCommandCenter.shared()
        func on(_ command: MPRemoteCommand, _ act: @escaping @MainActor (Speaker) -> Void) {
            command.addTarget { [weak self] _ in
                DispatchQueue.main.async { MainActor.assumeIsolated { if let self, !self.pieces.isEmpty { act(self) } } }
                return .success
            }
        }
        on(c.playCommand) { $0.play() }
        on(c.pauseCommand) { $0.pause() }
        on(c.togglePlayPauseCommand) { $0.playing ? $0.pause() : $0.play() }
        on(c.nextTrackCommand) { $0.skip(1) }
        on(c.previousTrackCommand) { $0.skip(-1) }
    }

    /// The page's 0.8x to 1.8x on Apple's scale, where 0.5 is normal and small steps matter.
    private static func speed(_ rate: Double) -> Float {
        Float(rate <= 1 ? 0.5 - (1 - rate) * 0.3 : 0.5 + (rate - 1) * 0.12)
    }

    private static func pieces(_ any: Any?) -> [Piece] {
        (any as? [[String: Any]] ?? []).compactMap {
            guard let t = $0["t"] as? String, let b = $0["b"] as? Int, let c = $0["c"] as? Int else { return nil }
            return Piece(block: b, chunk: c, text: t, thai: $0["th"] as? Bool ?? true, pause: ($0["p"] as? NSNumber)?.doubleValue ?? 180)
        }
    }
}
