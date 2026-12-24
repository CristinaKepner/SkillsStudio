import Foundation
import UIKit
import WebKit

// This handler is installed only on the packaged editor. OAuth and all bearer
// tokens stay in native code. No JavaScript-supplied URL is ever requested.
@MainActor
final class StudioPlanner: NSObject, WKScriptMessageHandlerWithReply {
    var windowForMessage: ((WKScriptMessage) -> UIWindow?)?
    private let login = ChatGPTLogin()
    private var task: Task<Void, Never>?
    private var requestID = ""

    // ChatGPTLogin shares a single selected profile across all windows. Reserve
    // it on the main actor before the first suspension, including token refresh.
    private static var accountBusy = false

    var activeVisionAccount: String? {
        login.accounts().first { $0["active"] == "1" }?["id"]
    }

    func vision(body: Data, account: String) async throws -> String {
        guard !Self.accountBusy else { throw VisionFailure("busy") }
        Self.accountBusy = true
        defer { Self.accountBusy = false }
        do {
            try Task.checkCancellation()
            guard !account.isEmpty, activeVisionAccount == account else { throw VisionFailure("auth") }
            let token = try await login.accessToken()
            try Task.checkCancellation()
            guard !token.isEmpty, activeVisionAccount == account else { throw VisionFailure("auth") }
            let text = try await AstraResponses.generate(.vision(body), token: token) {
                self.activeVisionAccount == account
            }
            try Task.checkCancellation()
            guard activeVisionAccount == account else { throw VisionFailure("auth") }
            return text
        } catch let failure as VisionFailure {
            throw failure
        } catch let error as ChatGPTLoginError {
            switch error {
            case .busy: throw VisionFailure("busy")
            case .network: throw VisionFailure("offline")
            case .timeout: throw VisionFailure("timeout")
            case .cancelled: throw VisionFailure("failed")
            default: throw VisionFailure("auth")
            }
        } catch let error as URLError {
            switch error.code {
            case .timedOut: throw VisionFailure("timeout")
            case .notConnectedToInternet, .networkConnectionLost, .cannotFindHost, .cannotConnectToHost,
                 .dnsLookupFailed, .dataNotAllowed: throw VisionFailure("offline")
            default: throw VisionFailure("failed")
            }
        } catch {
            throw VisionFailure((error as? PlanningError)?.visionCode ?? "failed")
        }
    }

    func stop() {
        task?.cancel()
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.name == "studioGPT", let window = windowForMessage?(message),
              let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(nil, "无效的操作")
            return
        }
        let id = body["id"] as? String ?? ""
        if action == "cancel" {
            if !id.isEmpty && requestID == id { stop() }
            replyHandler(["ok": true], nil)
            return
        }
        let needsAccount = action == "login" || action == "logout" || action == "plan"
        guard task == nil, !needsAccount || !Self.accountBusy else {
            replyHandler(["ok": false, "error": "请先完成上一次操作。"], nil)
            return
        }
        if needsAccount { Self.accountBusy = true }
        requestID = action == "plan" ? id : ""
        task = Task { [weak self] in
            defer { if needsAccount { Self.accountBusy = false } }
            guard let self else { replyHandler(nil, "已取消"); return }
            defer { self.task = nil; self.requestID = "" }
            var result: [String: Any] = [:]
            do {
                try Task.checkCancellation()
                switch action {
                case "accounts": break
                case "usage":
                    await UIApplication.shared.open(URL(string: "https://chatgpt.com/settings/usage")!)
                case "login":
                    let first = login.accounts().isEmpty
                    try await login.signIn(from: window, id: id.isEmpty ? nil : id)
                    result["welcome"] = first
                case "logout":
                    if !(await login.signOut()) {
                        result["message"] = "本机已退出，未确认远端撤销，可在 ChatGPT 设置断开。"
                    }
                case "plan":
                    guard !id.isEmpty, let account = body["account"] as? String,
                          activeVisionAccount == account,
                          let prompt = body["prompt"] as? String, (1...16000).contains(prompt.utf8.count)
                    else { throw PlanningError("请检查账号和文字要求后重试。") }
                    let token = try await login.accessToken()
                    result["text"] = try await AstraResponses.generate(.plan(prompt), token: token) {
                        self.activeVisionAccount == account
                    }
                default: throw PlanningError("无法识别此操作。")
                }
                try Task.checkCancellation()
                result["accounts"] = login.accounts()
                result["ok"] = true
            } catch {
                let safe = (error as? LocalizedError)?.errorDescription
                result = ["ok": false, "error": Task.isCancelled ? "已取消" : (safe ?? "未能连接 ChatGPT，请检查网络和登录状态。")]
            }
            replyHandler(result, nil)
        }
    }
}

private struct PlanningError: LocalizedError {
    let errorDescription: String?
    let visionCode: String
    init(_ reason: String, _ code: String = "failed") {
        errorDescription = reason
        visionCode = code
    }
}

private final class AstraResponses: NSObject, URLSessionTaskDelegate, Sendable {
    static let model = "gpt-6.3-astra"

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    enum Input: Sendable {
        case plan(String)
        case vision(Data)

        var isVision: Bool {
            if case .vision = self { return true }
            return false
        }

        // OSS ChatGPT plan usage accepts inline images and instructions, but
        // rejects explicit system messages. Never forward other caller fields.
        // https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
        func encoded() throws -> Data {
            var body: [String: Any] = ["model": AstraResponses.model, "store": false, "stream": true]
            switch self {
            case .plan(let prompt):
                body["input"] = [["role": "user", "content": prompt]]
            case .vision(let data):
                guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let messages = root["messages"] as? [[String: Any]], messages.count == 2,
                      messages[0]["role"] as? String == "system",
                      let instructions = messages[0]["content"] as? String,
                      messages[1]["role"] as? String == "user",
                      let parts = messages[1]["content"] as? [[String: Any]]
                else { throw VisionFailure("failed") }
                var content = [[String: String]]()
                var hasImage = false
                for part in parts {
                    try Task.checkCancellation()
                    switch part["type"] as? String {
                    case "text":
                        guard let text = part["text"] as? String else { throw VisionFailure("failed") }
                        content.append(["type": "input_text", "text": text])
                    case "image_url":
                        guard let image = part["image_url"] as? [String: Any],
                              let url = image["url"] as? String, url.hasPrefix("data:image/jpeg;base64,")
                        else { throw VisionFailure("failed") }
                        content.append(["type": "input_image", "image_url": url, "detail": "auto"])
                        hasImage = true
                    default: throw VisionFailure("failed")
                    }
                }
                guard hasImage else { throw VisionFailure("failed") }
                body["instructions"] = instructions
                body["input"] = [["role": "user", "content": content]]
            }
            return try JSONSerialization.data(withJSONObject: body, options: .withoutEscapingSlashes)
        }
    }

    static func requireSuccess(_ response: URLResponse) throws {
        switch (response as? HTTPURLResponse)?.statusCode {
        case 200: return
        case 401: throw PlanningError("登录已失效，请重新登录 ChatGPT。", "auth")
        case 403: throw PlanningError("此账号未授权本应用使用 GPT‑6.3 Astra。", "auth")
        case 404: throw PlanningError("无法使用 GPT‑6.3 Astra。", "model")
        case 408, 504: throw PlanningError("GPT‑6.3 Astra 请求超时。", "timeout")
        case 429: throw PlanningError("用量已达上限或请求过快，请在「管理用量」中查看。", "rate")
        case 503: throw PlanningError("GPT‑6.3 Astra 暂不可用，请稍后重试。", "busy")
        default: throw PlanningError("GPT‑6.3 Astra 请求失败，已保留原方案。")
        }
    }

    static func generate(_ input: Input, token: String,
                         isCurrent: @MainActor @Sendable () -> Bool) async throws -> String {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 90
        config.timeoutIntervalForResource = 180
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        let session = URLSession(configuration: config, delegate: AstraResponses(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        try Task.checkCancellation()
        var catalog = URLRequest(url: URL(string: "https://api.openai.com/v1/models")!)
        catalog.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        catalog.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        let (data, response) = try await session.data(for: catalog)
        try Task.checkCancellation()
        try requireSuccess(response)
        let root = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        let models = root?["models"] as? [[String: Any]] ?? []
        guard let entry = models.first(where: {
            $0["slug"] as? String == model && $0["visibility"] as? String == "list"
        }), !input.isVision || entry["input_modalities"] == nil ||
            (entry["input_modalities"] as? [String])?.contains("image") == true else {
            throw PlanningError("当前 ChatGPT 账号的模型列表没有可用的 GPT‑6.3 Astra。可切换账号或使用本机方案。", "model")
        }
        try Task.checkCancellation()
        var request = URLRequest(url: URL(string: "https://api.openai.com/v1/responses")!)
        request.httpMethod = "POST"
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        request.httpBody = try input.encoded()
        try Task.checkCancellation()
        guard await isCurrent() else { throw PlanningError("请检查账号后重试。", "auth") }
        try Task.checkCancellation()
        let (stream, result) = try await session.bytes(for: request)
        try requireSuccess(result)
        if input.isVision && result.mimeType?.lowercased() != "text/event-stream" {
            throw VisionFailure("failed")
        }
        // data(for:) and bytes(for:) already propagate task cancellation. Once
        // headers arrive, explicitly interrupt a stalled read of the stream.
        return try await withTaskCancellationHandler {
            try Task.checkCancellation()
            var output = Output()
            for try await line in stream.lines {
                try Task.checkCancellation()
                if let text = try output.consume(line, vision: input.isVision) { return text }
            }
            throw PlanningError("未收到完整方案，请重试。")
        } onCancel: {
            session.invalidateAndCancel()
        }
    }

    struct Output {
        private var text = ""
        private var characterBound = 0

        mutating func consume(_ line: String, vision: Bool) throws -> String? {
            guard line.hasPrefix("data:") else { return nil }
            let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
            guard payload != "[DONE]",
                  let event = try JSONSerialization.jsonObject(with: Data(payload.utf8)) as? [String: Any],
                  let type = event["type"] as? String else { throw PlanningError("未收到完整方案，请重试。") }
            switch type {
            case "response.output_text.delta":
                guard let delta = event["delta"] as? String else { throw PlanningError("未收到完整方案，请重试。") }
                text += delta
                if vision {
                    // Avoid recounting the entire string on every token. A
                    // grapheme may be split across adjacent deltas.
                    characterBound += delta.count
                    if characterBound > 160_000 {
                        characterBound = text.count
                        if characterBound > 160_000 { throw VisionFailure("failed") }
                    }
                } else if text.utf8.count > 48_000 {
                    throw PlanningError("拍摄方案过长，请简化要求。")
                }
            case "response.completed":
                let response = event["response"] as? [String: Any]
                guard response?["error"] == nil || response?["error"] is NSNull,
                      response?["status"] == nil || response?["status"] as? String == "completed",
                      !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                else { throw PlanningError("未收到完整方案，请重试。") }
                return text
            case "error", "response.failed", "response.incomplete", "response.cancelled":
                let response = event["response"] as? [String: Any]
                let error = (response?["error"] ?? event["error"]) as? [String: Any]
                let code = (error?["code"] ?? event["code"]) as? String
                let failure: String
                switch code {
                case "rate_limit_exceeded", "subscription_sharing_usage_limit_exceeded": failure = "rate"
                case "model_not_found", "subscription_sharing_unsupported_capability": failure = "model"
                case "subscription_sharing_invalid_user", "subscription_sharing_user_not_eligible": failure = "auth"
                default: failure = "failed"
                }
                throw PlanningError("模型没有完成拍摄方案，已保留当前内容。", failure)
            default: break
            }
            return nil
        }
    }
}
