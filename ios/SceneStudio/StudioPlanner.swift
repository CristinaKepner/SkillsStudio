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
        guard task == nil else {
            replyHandler(["ok": false, "error": "请先完成上一次操作。"], nil)
            return
        }
        requestID = action == "plan" ? id : ""
        task = Task { [weak self] in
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
                          login.accounts().contains(where: { $0["active"] == "1" && $0["id"] == account }),
                          let prompt = body["prompt"] as? String, (1...16000).contains(prompt.utf8.count)
                    else { throw PlanningError("请检查账号和文字要求后重试。") }
                    let token = try await login.accessToken()
                    result["text"] = try await AstraResponses.generate(prompt, token: token)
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
    init(_ reason: String) { errorDescription = reason }
}

private final class AstraResponses: NSObject, URLSessionTaskDelegate, Sendable {
    static let model = "gpt-6.3-astra"

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    static func requireSuccess(_ response: URLResponse) throws {
        switch (response as? HTTPURLResponse)?.statusCode {
        case 200: return
        case 401: throw PlanningError("登录已失效，请重新登录 ChatGPT。")
        case 403: throw PlanningError("此账号未授权本应用使用 GPT‑6.3 Astra。")
        case 429: throw PlanningError("用量已达上限或请求过快，请在「管理用量」中查看。")
        default: throw PlanningError("GPT‑6.3 Astra 请求失败，已保留原方案。")
        }
    }

    static func generate(_ prompt: String, token: String) async throws -> String {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 90
        config.timeoutIntervalForResource = 180
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        let session = URLSession(configuration: config, delegate: AstraResponses(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        var catalog = URLRequest(url: URL(string: "https://api.openai.com/v1/models")!)
        catalog.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        let (data, response) = try await session.data(for: catalog)
        try requireSuccess(response)
        let root = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        let models = root?["models"] as? [[String: Any]] ?? []
        guard models.contains(where: { $0["slug"] as? String == model && $0["visibility"] as? String == "list" }) else {
            throw PlanningError("当前 ChatGPT 账号的模型列表没有 GPT‑6.3 Astra。可切换账号或使用本机方案。")
        }
        try Task.checkCancellation()
        var request = URLRequest(url: URL(string: "https://api.openai.com/v1/responses")!)
        request.httpMethod = "POST"
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let body: [String: Any] = ["model":model, "store":false, "stream":true,
                                  "input":[["role":"user", "content":prompt]]]
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (stream, result) = try await session.bytes(for: request)
        try requireSuccess(result)
        var text = ""
        for try await line in stream.lines {
            try Task.checkCancellation()
            guard line.hasPrefix("data:") else { continue }
            let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
            if payload == "[DONE]" { break }
            guard let event = try JSONSerialization.jsonObject(with: Data(payload.utf8)) as? [String: Any] else { continue }
            switch event["type"] as? String {
            case "response.output_text.delta":
                text += event["delta"] as? String ?? ""
                if text.utf8.count > 48000 { throw PlanningError("拍摄方案过长，请简化要求。") }
            case "response.completed":
                if !text.isEmpty { return text }
            case "error", "response.failed", "response.incomplete":
                throw PlanningError("模型没有完成拍摄方案，已保留当前内容。")
            default: break
            }
        }
        throw PlanningError("未收到完整方案，请重试。")
    }
}
