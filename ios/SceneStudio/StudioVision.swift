import Foundation
import UIKit
import WebKit

struct VisionFailure: Error {
    let code: String
    init(_ code: String) { self.code = code }
}

@MainActor
final class StudioVision: NSObject, WKScriptMessageHandlerWithReply {
    var presenterForMessage: ((WKScriptMessage) -> UIViewController?)?

    private enum Service {
        case gpt(account: String)
        case gemini(revision: String)
    }

    private let planner: StudioPlanner
    private let gemini = GeminiVision()
    private var clipID: String?
    private var budget: VisionBudget?
    private var service: Service?
    private var task: Task<Void, Never>?
    private weak var prompt: VisionPrompt?

    init(planner: StudioPlanner) {
        self.planner = planner
    }

    // Both the page and this handler can outlive a WebKit content process.
    func shutdown() {
        task?.cancel()
        task = nil
        prompt?.cancel()
        prompt = nil
        clipID = nil
        budget = nil
        service = nil
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.name == "studioVision", presenterForMessage?(message) != nil,
              let body = message.body as? [String: Any], let action = body["action"] as? String else {
            replyHandler(["ok": false, "error": "auth"], nil)
            return
        }
        let id = body["id"] as? String
        if action == "end" {
            if let id, id == clipID { shutdown() }
            replyHandler(["ok": true], nil)
            return
        }
        guard task == nil else {
            replyHandler(["ok": false, "error": "busy"], nil)
            return
        }

        // Reserve the clip synchronously. An end arriving before Task starts
        // must cancel even a pending alert or a return from gateway setup.
        switch action {
        case "begin":
            guard let id, (1...64).contains(id.utf8.count),
                  id.utf8.allSatisfy({ $0 == 45 || (48...57).contains($0) }),
                  clipID == nil || clipID == id, service == nil, let info = VisionBudget(body) else {
                replyHandler(["ok": false, "error": "auth"], nil)
                return
            }
            clipID = id
            budget = info
        case "configure" where body.count == 1 && service == nil:
            break // Also available independently in Settings. Never grants permission.
        case "batch" where id != nil && id == clipID && service != nil:
            break
        default:
            replyHandler(["ok": false, "error": "auth"], nil)
            return
        }

        task = Task { [weak self] in
            guard let self, !Task.isCancelled else {
                replyHandler(["ok": false, "error": "failed"], nil)
                return
            }
            // A cancelled task may finish after the next import has started.
            defer { if !Task.isCancelled { self.task = nil } }
            do {
                var result: [String: Any] = ["ok": true]
                switch action {
                case "configure":
                    let controller = try await ready(message)
                    await gemini.configure(from: controller)
                    _ = try await ready(message)
                case "begin":
                    result["choice"] = try await begin(message)
                case "batch":
                    guard let payload = body["payload"] as? String, body.count == 3 else {
                        throw VisionFailure("failed")
                    }
                    result["text"] = try await batch(payload, message: message)
                default: throw VisionFailure("failed")
                }
                try Task.checkCancellation()
                replyHandler(result, nil)
            } catch {
                if !Task.isCancelled {
                    service = nil
                    budget = nil
                    clipID = nil
                }
                let code = (error as? VisionFailure)?.code ?? "failed"
                replyHandler(["ok": false, "error": code], nil)
            }
        }
    }

    // UIAlertAction fires before UIKit has necessarily detached the alert.
    // Wait for actual dismissal, including when returning from login/settings.
    private func ready(_ message: WKScriptMessage) async throws -> UIViewController {
        for _ in 0..<80 {
            try Task.checkCancellation()
            guard let controller = presenterForMessage?(message) else { throw VisionFailure("auth") }
            if controller.presentedViewController == nil && controller.transitionCoordinator == nil {
                return controller
            }
            try await Task.sleep(for: .milliseconds(25))
        }
        throw VisionFailure("busy")
    }

    private func begin(_ message: WKScriptMessage) async throws -> String {
        let controller = try await ready(message)
        try Task.checkCancellation()
        guard let budget else { throw VisionFailure("auth") }
        let account = planner.activeVisionAccount
        let revision = gemini.revision
        let host = gemini.host
        let choice: String = await withCheckedContinuation { continuation in
            let prompt = VisionPrompt(continuation)
            self.prompt = prompt
            prompt.present(from: controller, frames: budget.frames, signedIn: account != nil, host: host)
        }
        _ = try await ready(message)
        try Task.checkCancellation()
        switch choice {
        case "gpt":
            guard let account, planner.activeVisionAccount == account else { throw VisionFailure("auth") }
            service = .gpt(account: account)
        case "gemini":
            guard host != nil, gemini.revision == revision else { throw VisionFailure("config") }
            service = .gemini(revision: revision)
        case "login", "configure": break // JS will request a fresh confirmation.
        default:
            clipID = nil
            self.budget = nil
        }
        return choice
    }

    private func batch(_ payload: String, message: WKScriptMessage) async throws -> String {
        guard let budget, let service else { throw VisionFailure("auth") }
        let (body, spent) = try await budget.validate(payload)
        try Task.checkCancellation()
        guard presenterForMessage?(message) != nil else { throw VisionFailure("auth") }
        self.budget = spent
        let text: String
        switch service {
        case .gpt(let account):
            text = try await planner.vision(body: body, account: account)
        case .gemini(let revision):
            text = try await gemini.request(body: body, revision: revision)
        }
        guard text.utf16.count <= 160_000, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else { throw VisionFailure("failed") }
        return text
    }
}

// Only the alert's actions retain the prompt. External dismissal releases the
// continuation; explicit cancellation also dismisses the alert immediately.
@MainActor
private final class VisionPrompt {
    private var continuation: CheckedContinuation<String, Never>?
    private weak var alert: UIAlertController?

    init(_ continuation: CheckedContinuation<String, Never>) { self.continuation = continuation }
    deinit { continuation?.resume(returning: "cancel") }

    private func finish(_ choice: String) {
        continuation?.resume(returning: choice)
        continuation = nil
    }

    func cancel() {
        finish("cancel")
        alert?.dismiss(animated: false)
    }

    func present(from controller: UIViewController, frames: Int, signedIn: Bool, host: String?) {
        let gateway = host.map { "Gemini 3.8 Flash 网关为 \($0)。" } ?? "Gemini 需先设置网关。"
        let message = """
        仅向所选服务发送本片 \(frames) 帧抽样画面和匿名场景数据。画面可能有人。不发送音频、原片或文件名。
        最多 36 帧，长边不超过 768 像素。含复核和参考帧最多 6 次请求、80 张次。可能消耗额度或产生费用。
        GPT‑6.3 Astra 由 OpenAI 提供。\(gateway)
        """
        let alert = UIAlertController(title: "允许本片使用视觉重建？", message: message, preferredStyle: .alert)
        self.alert = alert
        func add(_ title: String, _ choice: String, _ style: UIAlertAction.Style = .default) {
            alert.addAction(UIAlertAction(title: title, style: style) { _ in self.finish(choice) })
        }
        add(signedIn ? "发送给 GPT‑6.3 Astra" : "登录 ChatGPT 后再确认", signedIn ? "gpt" : "login")
        add(host != nil ? "发送给 Gemini 3.8 Flash" : "设置 Gemini 后再确认", host != nil ? "gemini" : "configure")
        add("仅在本机重建", "local")
        add("取消重建", "cancel", .cancel)
        controller.present(alert, animated: true)
    }
}
