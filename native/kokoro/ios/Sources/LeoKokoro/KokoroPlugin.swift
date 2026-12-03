import Foundation
import Capacitor
import AVFoundation
import CryptoKit
import SherpaOnnxC

// The Kokoro narrator: an open-source voice that runs on the phone, offline.
//
// - install({url}) downloads the voice files once (about 150 MB) from the
//   game's website: url/manifest.json lists every file, its pieces and its
//   SHA-256. Progress comes back as "progress" events {done, total}.
// - speak({id, text, sid, lang, british, speed, volume}) queues one line.
//   Lines are made and played one after another; the next line is made
//   while the current one plays. Each line sends "start" and "end" events
//   with its id. stop() empties the queue and goes quiet at once.
// - status() tells whether the voice is installed; remove() deletes it.
@objc(KokoroPlugin)
public class KokoroPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KokoroPlugin"
    public let jsName = "Kokoro"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "install", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    // ---------- files ----------
    private lazy var dir: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        var d = base.appendingPathComponent("kokoro", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true      // big, and it can be downloaded again
        try? d.setResourceValues(values)
        return d
    }()
    // two versions of the voice: "small" (model.int8.onnx, about 150 MB) and "hq" (model.onnx, about 370 MB)
    private func readyFile(_ q: String) -> URL { dir.appendingPathComponent("ready-\(q).json") }
    private func has(_ q: String) -> Bool {
        if FileManager.default.fileExists(atPath: readyFile(q).path) { return true }
        return q == "small" && FileManager.default.fileExists(atPath: dir.appendingPathComponent("ready.json").path)
    }
    private var installed: Bool { has("small") || has("hq") }
    private var installing = false

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(["installed": installed, "small": has("small"), "hq": has("hq"), "installing": installing])
    }

    @objc func remove(_ call: CAPPluginCall) {
        work.async {
            self.epoch += 1
            self.queue.removeAll()
            self.tts = nil
            self.ttsKey = ""
            try? FileManager.default.removeItem(at: self.dir)
            call.resolve()
        }
    }

    @objc func install(_ call: CAPPluginCall) {
        guard let base = call.getString("url"), let manifestURL = URL(string: base + "manifest.json") else {
            call.reject("missing url"); return
        }
        let quality = call.getString("quality") == "hq" ? "hq" : "small"
        if installing { call.reject("already downloading"); return }
        installing = true
        Task {
            defer { self.installing = false }
            do {
                let (mdata, _) = try await URLSession.shared.data(from: manifestURL)
                guard let manifest = try JSONSerialization.jsonObject(with: mdata) as? [String: Any],
                      let files = manifest["files"] as? [[String: Any]] else {
                    throw NSError(domain: "Kokoro", code: 1, userInfo: [NSLocalizedDescriptionKey: "bad manifest"])
                }
                let total = files.reduce(0) { $0 + (($1["size"] as? Int) ?? 0) }
                var done = 0
                for f in files {
                    guard let path = f["path"] as? String, let size = f["size"] as? Int,
                          let sha = f["sha256"] as? String, let parts = f["parts"] as? [String],
                          !path.contains("..") else { continue }
                    let dest = self.dir.appendingPathComponent(path)
                    // already here from an earlier, interrupted download?
                    if let a = try? FileManager.default.attributesOfItem(atPath: dest.path),
                       (a[.size] as? Int) == size, self.sha256(of: dest) == sha {
                        done += size
                        self.notifyListeners("progress", data: ["done": done, "total": total])
                        continue
                    }
                    try FileManager.default.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
                    let tmp = dest.appendingPathExtension("part")
                    try? FileManager.default.removeItem(at: tmp)
                    FileManager.default.createFile(atPath: tmp.path, contents: nil)
                    let out = try FileHandle(forWritingTo: tmp)
                    for p in parts {
                        guard let u = URL(string: base + p) else { continue }
                        let (chunk, resp) = try await URLSession.shared.data(from: u)
                        if let h = resp as? HTTPURLResponse, h.statusCode != 200 {
                            throw NSError(domain: "Kokoro", code: 2, userInfo: [NSLocalizedDescriptionKey: "download failed (\(h.statusCode))"])
                        }
                        try out.write(contentsOf: chunk)
                        done += chunk.count
                        self.notifyListeners("progress", data: ["done": done, "total": total])
                    }
                    try out.close()
                    guard self.sha256(of: tmp) == sha else {
                        try? FileManager.default.removeItem(at: tmp)
                        throw NSError(domain: "Kokoro", code: 3, userInfo: [NSLocalizedDescriptionKey: "a file was damaged while downloading, please try again"])
                    }
                    try? FileManager.default.removeItem(at: dest)
                    try FileManager.default.moveItem(at: tmp, to: dest)
                }
                try Data("{}".utf8).write(to: self.readyFile(quality))
                call.resolve(["installed": true, quality: true])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    private func sha256(of url: URL) -> String? {
        guard let h = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? h.close() }
        var hasher = SHA256()
        while true {
            let d = (try? h.read(upToCount: 1 << 20)) ?? Data()
            if d.isEmpty { break }
            hasher.update(data: d)
        }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }

    // ---------- the voice ----------
    private let work = DispatchQueue(label: "kokoro.work", qos: .userInitiated)
    private var tts: SherpaOnnxOfflineTtsWrapper?
    private var ttsKey = ""
    private let lock = NSLock()
    private var _epoch = 0                 // bumped by stop(): anything older is dropped
    private var epoch: Int {
        get { lock.lock(); defer { lock.unlock() }; return _epoch }
        set { lock.lock(); _epoch = newValue; lock.unlock() }
    }
    private var queue: [[String: Any]] = []
    private var busy = false

    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private var format: AVAudioFormat?

    // one engine at a time (the model is big): English needs its word list, Portuguese uses pt-br rules
    private func engineFor(lang: String, british: Bool, hq: Bool) -> SherpaOnnxOfflineTtsWrapper? {
        let useHQ = (hq && has("hq")) || !has("small")
        let modelFile = useHQ ? "model.onnx" : "model.int8.onnx"
        let key = lang == "pt" ? "pt" : (british ? "en-gb" : "en-us")
        if key + modelFile == ttsKey, let t = tts { return t }
        tts = nil
        let d = dir.path
        let lexicon = key == "pt" ? "" : "\(d)/lexicon-\(key == "en-gb" ? "gb" : "us")-en.txt"
        let langCode = key == "pt" ? "pt-br" : (key == "en-gb" ? "en" : "en-us")
        let kokoro = sherpaOnnxOfflineTtsKokoroModelConfig(
            model: "\(d)/\(modelFile)", voices: "\(d)/voices.bin", tokens: "\(d)/tokens.txt",
            dataDir: "\(d)/espeak-ng-data", lexicon: lexicon, lang: langCode)
        let model = sherpaOnnxOfflineTtsModelConfig(kokoro: kokoro, numThreads: 2, debug: 0)
        var config = sherpaOnnxOfflineTtsConfig(model: model, maxNumSentences: 1)
        let t = SherpaOnnxOfflineTtsWrapper(config: &config)
        guard t.tts != nil else { return nil }
        tts = t
        ttsKey = key + modelFile
        return t
    }

    private func startAudio(sampleRate: Int32) -> Bool {
        if format == nil || format!.sampleRate != Double(sampleRate) {
            format = AVAudioFormat(standardFormatWithSampleRate: Double(sampleRate), channels: 1)
            if engine.attachedNodes.contains(player) {
                engine.disconnectNodeOutput(player)
            } else {
                engine.attach(player)
            }
            engine.connect(player, to: engine.mainMixerNode, format: format)
        }
        if !engine.isRunning {
            do { try engine.start() } catch { return false }
        }
        if !player.isPlaying { player.play() }
        return true
    }

    @objc func prepare(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "en"
        let british = call.getBool("british") ?? false
        let hq = call.getBool("hq") ?? false
        work.async {
            guard self.installed else { call.reject("not installed"); return }
            let ok = self.engineFor(lang: lang, british: british, hq: hq) != nil
            ok ? call.resolve() : call.reject("could not start the voice")
        }
    }

    @objc func speak(_ call: CAPPluginCall) {
        guard installed else { call.reject("not installed"); return }
        let item: [String: Any] = [
            "id": call.getInt("id") ?? 0,
            "text": call.getString("text") ?? "",
            "sid": call.getInt("sid") ?? 27,
            "lang": call.getString("lang") ?? "en",
            "british": call.getBool("british") ?? false,
            "hq": call.getBool("hq") ?? false,
            "speed": call.getFloat("speed") ?? 1.0,
            "volume": call.getFloat("volume") ?? 1.0
        ]
        work.async {
            self.queue.append(item)
            self.next()
        }
        call.resolve()
    }

    @objc func stop(_ call: CAPPluginCall) {
        // go quiet right away, even while a line is still being made
        epoch += 1
        player.stop()
        work.async {
            self.queue.removeAll()
            self.busy = false
        }
        call.resolve()
    }

    // runs on `work`: make the next line and schedule it to play
    private func next() {
        if busy || queue.isEmpty { return }
        busy = true
        let item = queue.removeFirst()
        let myEpoch = epoch
        let id = item["id"] as? Int ?? 0
        let text = (item["text"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, let t = engineFor(lang: item["lang"] as? String ?? "en", british: item["british"] as? Bool ?? false, hq: item["hq"] as? Bool ?? false),
              startAudio(sampleRate: t.sampleRate) else {
            busy = false
            notifyListeners("end", data: ["id": id, "failed": true])
            next()
            return
        }
        // up to 2x: above 1 the samples themselves are made louder (kept from clipping)
        let vol = max(0, min(2, item["volume"] as? Float ?? 1))
        player.volume = min(1, vol)
        let gain = max(1, vol)
        let sid = item["sid"] as? Int ?? 27
        let speed = max(0.5, min(2.0, item["speed"] as? Float ?? 1))
        let audio = t.generate(text: text, sid: sid, speed: speed)
        if myEpoch != epoch { busy = false; next(); return }       // stopped while making it
        let n = Int(audio.n)
        guard n > 0, let fmt = format, let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: AVAudioFrameCount(n)) else {
            busy = false
            notifyListeners("end", data: ["id": id, "failed": true])
            next()
            return
        }
        buf.frameLength = AVAudioFrameCount(n)
        let samples = audio.samples
        if let ch = buf.floatChannelData?[0] {
            for i in 0..<n { ch[i] = max(-1, min(1, samples[i] * gain)) }
        }
        notifyListeners("start", data: ["id": id])
        player.scheduleBuffer(buf, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            guard let self = self else { return }
            self.work.async {
                if myEpoch == self.epoch { self.notifyListeners("end", data: ["id": id]) }
            }
        }
        // make the following line while this one plays
        busy = false
        next()
    }
}
