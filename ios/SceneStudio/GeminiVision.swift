import Foundation
import Security
import UIKit

@MainActor
final class GeminiVision {
    // All windows share one device-local record and one in-memory authorization epoch.
    private static var currentRevision = UUID().uuidString
    private static var requests: [UUID: Task<String, Error>] = [:]
    private static weak var prompt: GatewayPrompt?

    var host: String? { Gateway.load()?.host }
    var revision: String { Self.currentRevision }

    func configure(from controller: UIViewController) async {
        guard Self.prompt == nil, controller.viewIfLoaded?.window != nil,
              controller.presentedViewController == nil else { return }
        let id = UUID()
        let edit: GatewayPrompt.Edit = await withTaskCancellationHandler {
            await withCheckedContinuation { continuation in
                guard !Task.isCancelled else { return continuation.resume(returning: .cancel) }
                let prompt = GatewayPrompt(id: id, continuation: continuation)
                Self.prompt = prompt
                prompt.present(from: controller, address: Gateway.load()?.address)
            }
        } onCancel: {
            Task { @MainActor in
                if let prompt = Self.prompt, prompt.id == id { prompt.cancel() }
            }
        }
        guard !Task.isCancelled else { return }
        let success: Bool
        switch edit {
        case .cancel: return
        case .remove: success = Gateway.remove()
        case .save(let gateway): success = gateway.save()
        }
        guard success else {
            let notify = {
                guard controller.viewIfLoaded?.window != nil, controller.presentedViewController == nil else { return }
                let alert = UIAlertController(title: "配置未更改", message: "请解锁设备后重试。更换地址时请使用新的专用 Key。", preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: "好", style: .default))
                controller.present(alert, animated: true)
            }
            if let transition = controller.presentedViewController?.transitionCoordinator,
               transition.animate(alongsideTransition: nil, completion: { _ in notify() }) { return }
            notify()
            return
        }
        Self.currentRevision = UUID().uuidString
        for task in Self.requests.values { task.cancel() }
    }

    func request(body: Data, revision: String) async throws -> String {
        guard revision == self.revision, let gateway = Gateway.load() else { throw VisionFailure("config") }
        guard !Task.isCancelled else { throw VisionFailure("failed") }
        let id = UUID()
        let task = Task { try await GatewayHTTP.send(body, to: gateway) }
        Self.requests[id] = task
        defer { Self.requests[id] = nil }
        do {
            let result = try await withTaskCancellationHandler {
                try await task.value
            } onCancel: {
                task.cancel()
            }
            guard revision == self.revision else { throw VisionFailure("config") }
            try Task.checkCancellation()
            return result
        } catch {
            guard revision == self.revision else { throw VisionFailure("config") }
            if let failure = error as? VisionFailure { throw failure }
            switch (error as? URLError)?.code {
            case .timedOut: throw VisionFailure("timeout")
            case .notConnectedToInternet, .networkConnectionLost, .cannotFindHost,
                 .cannotConnectToHost, .dnsLookupFailed, .dataNotAllowed: throw VisionFailure("offline")
            default: throw VisionFailure("failed")
            }
        }
    }
}

private struct Gateway: Sendable {
    let url: URL
    let host: String
    let key: String
    var address: String { url.absoluteString }

    init?(address: String, key: String) {
        let address = address.trimmingCharacters(in: .whitespacesAndNewlines)
        let key = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (1...4096).contains(key.utf8.count), key.utf8.allSatisfy({ (33...126).contains($0) }),
              address.utf8.count <= 4096,
              let url = URL(string: address, encodingInvalidCharacters: false),
              url.scheme?.lowercased() == "https", url.user == nil, url.password == nil,
              url.query == nil, url.fragment == nil,
              let name = url.host(percentEncoded: true), Self.validHost(name),
              (1...65535).contains(url.port ?? 443),
              url.path(percentEncoded: true).hasSuffix("/chat/completions") else { return nil }
        let authority = name + (url.port.map { ":\($0)" } ?? "")
        // Reject ambiguous authorities, including empty ports and encoded user info.
        guard address.lowercased().hasPrefix("https://\(authority.lowercased())/") else { return nil }
        self.url = url
        self.host = authority
        self.key = key
    }

    private static func validHost(_ name: String) -> Bool {
        if name.hasPrefix("[") && name.hasSuffix("]") {
            return name.contains(":") && !name.contains("%")
        }
        let labels = name.split(separator: ".", omittingEmptySubsequences: false)
        return !name.isEmpty && name.utf8.count <= 253 && labels.allSatisfy { label in
            (1...63).contains(label.utf8.count) && label.first != "-" && label.last != "-" &&
                label.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }
        }
    }

    private struct Record: Codable {
        let address: String
        let key: String
    }

    private static var query: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword,
         kSecAttrService: (Bundle.main.bundleIdentifier ?? "studio.skillslab.scene") + ".gemini-vision",
         kSecAttrAccount: "gateway-v1",
         kSecAttrSynchronizable: false]
    }

    static func load() -> Gateway? {
        var query = Self.query
        query[kSecMatchLimit] = kSecMatchLimitOne
        query[kSecReturnData] = true
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data, let record = try? JSONDecoder().decode(Record.self, from: data)
        else { return nil }
        return Gateway(address: record.address, key: record.key)
    }

    func save() -> Bool {
        if let previous = Self.load(), previous.address != address, previous.key == key { return false }
        guard let data = try? JSONEncoder().encode(Record(address: address, key: key)) else { return false }
        let values: [CFString: Any] = [
            kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        let status = SecItemUpdate(Self.query as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            let item = Self.query.merging(values) { _, new in new }
            return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
        }
        return status == errSecSuccess
    }

    static func remove() -> Bool {
        let status = SecItemDelete(query as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound
    }
}

// Only the alert's actions retain this object. External dismissal also unblocks configure().
@MainActor
private final class GatewayPrompt {
    enum Edit { case save(Gateway), remove, cancel }
    let id: UUID
    private weak var alert: UIAlertController?
    private var continuation: CheckedContinuation<Edit, Never>?

    init(id: UUID, continuation: CheckedContinuation<Edit, Never>) {
        self.id = id
        self.continuation = continuation
    }

    deinit { continuation?.resume(returning: .cancel) }

    private func finish(_ edit: Edit) {
        alert?.textFields?.last?.text = nil
        continuation?.resume(returning: edit)
        continuation = nil
    }

    func cancel() {
        finish(.cancel)
        alert?.dismiss(animated: true)
    }

    private var input: Gateway? {
        guard let fields = alert?.textFields, fields.count == 2 else { return nil }
        return Gateway(address: fields[0].text ?? "", key: fields[1].text ?? "")
    }

    func present(from controller: UIViewController, address: String?) {
        let alert = UIAlertController(title: "Gemini 3.8 Flash",
            message: "仅填写你信任的 HTTPS 网关。地址须以 /chat/completions 结尾，不含查询参数或片段。每次保存需输入专用 Key，仅存于本机钥匙串。",
            preferredStyle: .alert)
        self.alert = alert
        alert.addTextField { field in
            field.placeholder = "HTTPS 网关完整地址"
            field.keyboardType = .URL
            field.text = address
        }
        alert.addTextField { field in
            field.placeholder = "专用 API Key"
            field.keyboardType = .asciiCapable
            field.isSecureTextEntry = true
        }
        let save = UIAlertAction(title: "保存", style: .default) { _ in
            guard let gateway = self.input else { return self.finish(.cancel) }
            self.finish(.save(gateway))
        }
        save.isEnabled = false
        for field in alert.textFields ?? [] {
            field.autocapitalizationType = .none
            field.autocorrectionType = .no
            field.spellCheckingType = .no
            field.smartQuotesType = .no
            field.smartDashesType = .no
            field.addAction(UIAction { _ in save.isEnabled = self.input != nil }, for: .editingChanged)
        }
        alert.addAction(save)
        if address != nil {
            alert.addAction(UIAlertAction(title: "移除配置", style: .destructive) { _ in self.finish(.remove) })
        }
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in self.finish(.cancel) })
        controller.present(alert, animated: true)
    }
}

private final class GatewayHTTP: NSObject, URLSessionTaskDelegate, Sendable {
    private static let responseLimit = 2 * 1024 * 1024
    private struct Selection: Decodable { let model: String }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    private static func makeSession() -> URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 300
        config.timeoutIntervalForResource = 300
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        return URLSession(configuration: config, delegate: GatewayHTTP(), delegateQueue: nil)
    }

    static func send(_ body: Data, to gateway: Gateway) async throws -> String {
        try Task.checkCancellation()
        guard try JSONDecoder().decode(Selection.self, from: body).model == "gemini-3.8-flash"
        else { throw VisionFailure("failed") }
        var request = URLRequest(url: gateway.url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 300)
        request.httpMethod = "POST"
        request.setValue("Bearer " + gateway.key, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.httpBody = body
        try Task.checkCancellation()
        let session = makeSession()
        defer { session.invalidateAndCancel() }
        let (bytes, response) = try await session.bytes(for: request)
        switch (response as? HTTPURLResponse)?.statusCode {
        case 200: break
        case 401, 403: throw VisionFailure("auth")
        case 429: throw VisionFailure("rate")
        case 408, 504: throw VisionFailure("timeout")
        case 500, 502, 503, 529: throw VisionFailure("busy")
        default: throw VisionFailure("failed")
        }
        guard response.expectedContentLength <= Int64(responseLimit) else { throw VisionFailure("failed") }
        let transfer = bytes.task
        let data = try await withTaskCancellationHandler {
            var data = Data()
            for try await byte in bytes {
                try Task.checkCancellation()
                guard data.count < responseLimit else { throw VisionFailure("failed") }
                data.append(byte)
            }
            return data
        } onCancel: {
            transfer.cancel()
        }
        try Task.checkCancellation()
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              object["error"] == nil || object["error"] is NSNull,
              let choices = object["choices"] as? [[String: Any]], let first = choices.first,
              first["error"] == nil || first["error"] is NSNull,
              first["finish_reason"] as? String == "stop",
              let message = first["message"] as? [String: Any],
              message["error"] == nil || message["error"] is NSNull,
              message["refusal"] == nil || message["refusal"] is NSNull,
              let text = message["content"] as? String,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else { throw VisionFailure("failed") }
        return text
    }
}
