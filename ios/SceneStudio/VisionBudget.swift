import Foundation
import CoreFoundation
import CryptoKit

// Mirror mobile/vision-batch.mjs at the native egress boundary. Persist only
// fingerprints and anonymous frame coordinates between requests.
struct VisionBudget: Sendable {
    private typealias Object = [String: Any]
    private static let limit = 7 * 1024 * 1024
    // SHA-256 of the UTF-8 system export in vision-observations.mjs.
    private static let instructions = "f13d919c41a77dae65e1496c8f6af51e47e9881624fae0620a50f4ff5bb959a3"
    private static let kinds: Set<String> = [
        "vehicle", "bag", "ball", "bottle", "cup", "phone", "prop", "chair", "table", "sofa", "bed",
        "wall", "door", "window", "column", "tree", "set", "shelf", "cabinet", "bookcase", "fridge",
        "bowl", "stool", "monitor", "lamp", "rug", "stairs", "plant"
    ]
    private static let errors: Set<String> = [
        "missing-frame-or-excess-items", "invalid-or-duplicate-id", "invalid-type-or-confidence",
        "identity-type-conflict", "invalid-box", "check-id-or-box", "projection-error", "expected-complete-frames-json"
    ]

    private struct Frame: Sendable, Equatable {
        let hash: Data
        let shot: Int
        let main: Bool
        let seconds: Double
    }

    let frames: Int
    private let shots: Int
    private let duration: Double
    private var sent: [Int: Frame] = [:]
    private var requests = 0
    private var images = 0

    init?(_ body: [String: Any]) {
        guard body.count == 5, let shots = Self.integer(body["shots"], 1...12),
              let frames = Self.integer(body["frames"], shots...(3 * shots)),
              let seconds = Self.number(body["duration"]), seconds > 0, seconds <= 120 else { return nil }
        self.shots = shots
        self.frames = frames
        duration = seconds
    }

    private static func number(_ value: Any?) -> Double? {
        guard let n = value as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(), n.doubleValue.isFinite
        else { return nil }
        return n.doubleValue
    }

    private static func integer(_ value: Any?, _ range: ClosedRange<Int> = 1...9999) -> Int? {
        guard let n = number(value), let i = Int(exactly: n), range.contains(i) else { return nil }
        return i
    }

    private static func items(_ raw: Any?) -> Bool {
        guard let items = raw as? [Object], items.count <= 24 else { return false }
        return items.allSatisfy { item in
            guard Set(item.keys).isSubset(of: ["id", "type", "box_2d", "confidence", "layer", "on"]),
                  integer(item["id"]) != nil, let kind = item["type"] as? String, kinds.contains(kind),
                  let box = item["box_2d"] as? [Any], box.count == 4,
                  box.allSatisfy({ integer($0, 0...1000) != nil }),
                  let confidence = number(item["confidence"]), (0...1).contains(confidence),
                  item["on"] == nil || integer(item["on"]) != nil else { return false }
            return item["layer"] == nil || ["near", "mid", "far", "back"].contains(item["layer"] as? String ?? "")
        }
    }

    private func context(_ meta: Object) -> Bool {
        guard Set(meta.keys).isSubset(of: ["known", "correction"]),
              let known = meta["known"] as? [String: String], known.count <= 864 else { return false }
        for (key, type) in known {
            guard let id = Int(key), (1...9999).contains(id), String(id) == key, Self.kinds.contains(type)
            else { return false }
        }
        guard let raw = meta["correction"] else { return true }
        guard let correction = raw as? Object, correction.count == 2,
              let issues = correction["issues"] as? [Object], issues.count <= 24,
              let prior = correction["prior"] as? [Object], prior.count <= 12 else { return false }
        for issue in issues {
            guard Set(issue.keys).isSubset(of: ["code", "f", "id", "metresPerSecond", "fractionOfHeight"]),
                  let code = issue["code"] as? String, Self.errors.contains(code),
                  issue["f"] == nil || Self.integer(issue["f"], 1...frames) != nil,
                  issue["id"] == nil || Self.integer(issue["id"]) != nil,
                  issue["metresPerSecond"] == nil || Self.number(issue["metresPerSecond"]) != nil,
                  issue["fractionOfHeight"] == nil || Self.number(issue["fractionOfHeight"]) != nil
            else { return false }
        }
        return prior.allSatisfy { row in
            Set(row.keys).isSubset(of: ["f", "location", "items"]) &&
            Self.integer(row["f"], 1...frames) != nil &&
            (row["location"] == nil || Self.integer(row["location"]) != nil) && Self.items(row["items"])
        }
    }

    private static func metadata(_ block: Object) throws -> Object {
        guard block.count == 2, block["type"] as? String == "text",
              let text = block["text"] as? String, text.utf8.count <= 102_400,
              let value = try JSONSerialization.jsonObject(with: Data(text.utf8)) as? Object
        else { throw VisionFailure("failed") }
        return value
    }

    private static func text(_ meta: Object) throws -> Object {
        let bytes = try JSONSerialization.data(withJSONObject: meta, options: .withoutEscapingSlashes)
        return ["type": "text", "text": String(decoding: bytes, as: UTF8.self)]
    }

    // Run parsing and JPEG checks off the main actor. Commit the returned
    // counters only after the entire batch passes, before calling a provider.
    func validate(_ payload: String) async throws -> (Data, VisionBudget) {
        try Task.checkCancellation()
        guard requests < 6, payload.utf8.count <= Self.limit,
              let root = try JSONSerialization.jsonObject(with: Data(payload.utf8)) as? Object,
              root.count == 3, root["model"] as? String == "gemini-3.8-flash",
              Self.integer(root["max_tokens"], 16384...16384) != nil,
              let messages = root["messages"] as? [Object], messages.count == 2,
              messages[0].count == 2, messages[0]["role"] as? String == "system",
              let system = messages[0]["content"] as? String,
              SHA256.hash(data: Data(system.utf8)).map({ String(format: "%02x", $0) }).joined() == Self.instructions,
              messages[1].count == 2, messages[1]["role"] as? String == "user",
              let blocks = messages[1]["content"] as? [Object], (3...29).contains(blocks.count),
              blocks.count % 2 == 1, images + blocks.count / 2 <= 80 else { throw VisionFailure("failed") }

        let header = try Self.metadata(blocks[0])
        guard context(header) else { throw VisionFailure("failed") }
        var clean = [try Self.text(header)]
        var next = self
        var seen = Set<Int>()
        var targets = Set<Int>()
        var mains = Set<Int>()
        for i in stride(from: 1, to: blocks.count, by: 2) {
            try Task.checkCancellation()
            let meta = try Self.metadata(blocks[i])
            guard let f = Self.integer(meta["reference"] ?? meta["target"], 1...frames),
                  seen.insert(f).inserted else { throw VisionFailure("failed") }
            let jpeg = try Self.jpeg(blocks[i + 1])
            let hash = Data(SHA256.hash(data: jpeg))
            if meta["reference"] != nil {
                guard targets.isEmpty, seen.count <= 2, sent[f]?.hash == hash,
                      Set(meta.keys).isSubset(of: ["reference", "location", "items"]),
                      meta["location"] == nil || Self.integer(meta["location"]) != nil,
                      Self.items(meta["items"]) else { throw VisionFailure("failed") }
            } else {
                guard meta.count == 4, let shot = Self.integer(meta["shot"], 1...shots),
                      let seconds = Self.number(meta["seconds"]), seconds >= 0,
                      seconds <= min(120, duration + 0.000001),
                      let mode = meta["mode"] as? String, mode == "MAIN" || mode == "TRACK"
                else { throw VisionFailure("failed") }
                let frame = Frame(hash: hash, shot: shot, main: mode == "MAIN", seconds: seconds)
                if let previous = sent[f], previous != frame { throw VisionFailure("failed") }
                next.sent[f] = frame
                targets.insert(shot)
                if frame.main && !mains.insert(shot).inserted { throw VisionFailure("failed") }
                guard targets.count <= 4, next.sent.values.filter({ $0.shot == shot }).count <= 3
                else { throw VisionFailure("failed") }
            }
            clean.append(try Self.text(meta))
            clean.append(["type": "image_url", "image_url": ["url": "data:image/jpeg;base64," + jpeg.base64EncodedString()]])
        }
        guard !targets.isEmpty, targets == mains, next.sent.count <= frames else { throw VisionFailure("failed") }
        next.requests += 1
        next.images += seen.count

        // Never forward raw JSON, including duplicate keys hidden by a parser.
        let user: Object = ["role": "user", "content": clean]
        let output: Object = ["model": "gemini-3.8-flash", "max_tokens": 16384, "messages": [messages[0], user]]
        let data = try JSONSerialization.data(withJSONObject: output, options: .withoutEscapingSlashes)
        guard data.count <= Self.limit else { throw VisionFailure("failed") }
        return (data, next)
    }

    // Walk the whole JPEG, including progressive scans. Reject EXIF, comments,
    // extra frames and trailing data. Drop all other application metadata.
    private static func jpeg(_ part: Object) throws -> Data {
        let prefix = "data:image/jpeg;base64,"
        guard part.count == 2, part["type"] as? String == "image_url",
              let image = part["image_url"] as? [String: String], image.count == 1,
              let url = image["url"], url.hasPrefix(prefix), url.utf8.count <= prefix.utf8.count + 550_000,
              let data = Data(base64Encoded: String(url.dropFirst(prefix.count))),
              data.starts(with: [0xff, 0xd8, 0xff]) else { throw VisionFailure("failed") }
        func word(_ i: Int) -> Int { Int(data[i]) * 256 + Int(data[i + 1]) }
        var out = Data([0xff, 0xd8])
        var i = 2, start = 2
        var frame = false, scanned = false
        while i < data.count {
            let markerStart = i
            guard data[i] == 0xff else { throw VisionFailure("failed") }
            while i < data.count && data[i] == 0xff { i += 1 }
            guard i < data.count else { throw VisionFailure("failed") }
            let marker = data[i]
            i += 1
            if marker == 0xd9 {
                guard scanned, i == data.count else { throw VisionFailure("failed") }
                out.append(data[start..<i])
                return out
            }
            guard i + 2 <= data.count else { throw VisionFailure("failed") }
            let length = word(i)
            guard length >= 2, i + length <= data.count else { throw VisionFailure("failed") }
            switch marker {
            case 0xe1, 0xfe: throw VisionFailure("failed")
            case 0xe0...0xef:
                out.append(data[start..<markerStart])
                start = i + length
            case 0xc0, 0xc1, 0xc2:
                guard !frame, length >= 11, length == 8 + 3 * Int(data[i + 7]),
                      (1...768).contains(word(i + 3)), (1...768).contains(word(i + 5))
                else { throw VisionFailure("failed") }
                frame = true
            case 0xda:
                guard frame, length >= 8, length == 6 + 2 * Int(data[i + 2]) else { throw VisionFailure("failed") }
                scanned = true
                i += length
                // Byte stuffing and restart markers are part of the scan.
                while let j = data[i...].firstIndex(of: 0xff) {
                    i = j
                    guard j + 1 < data.count else { throw VisionFailure("failed") }
                    if data[j + 1] != 0 && !(0xd0...0xd7).contains(data[j + 1]) { break }
                    i += 2
                }
                continue
            case 0xc4, 0xdb, 0xdd: break // Huffman, quantization, restart interval
            default: throw VisionFailure("failed")
            }
            i += length
        }
        throw VisionFailure("failed")
    }
}
