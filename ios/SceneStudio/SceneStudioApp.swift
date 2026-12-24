import SwiftUI
import WebKit

@main
struct SceneStudioApp: App {
    @AppStorage("studioAppearance") private var appearance = ""
    private var preferred: ColorScheme? {
        switch appearance {
        case "day": return .light
        case "night": return .dark
        default: return nil
        }
    }
    var body: some Scene {
        WindowGroup {
            StudioHost()
                .ignoresSafeArea(.container, edges: .vertical)
                .background(Color(.systemBackground).ignoresSafeArea())
                .preferredColorScheme(preferred)
        }
    }
}

private struct StudioHost: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> StudioController { StudioController() }
    func updateUIViewController(_ controller: StudioController, context: Context) {}

    static func dismantleUIViewController(_ controller: StudioController, coordinator: ()) {
        controller.tearDown()
    }
}

private final class StudioController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private let store = ProjectStore()
    private let planner = StudioPlanner()
    private lazy var vision = StudioVision(planner: planner)
    private let entry = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "Web")
    private let browser: WKWebView = {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.websiteDataStore = .nonPersistent()
        if let mode = UserDefaults.standard.string(forKey: "studioAppearance"), mode == "night" || mode == "day" {
            config.userContentController.addUserScript(WKUserScript(
                source: "window.studioAppearance = '\(mode)'",
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        // Leave the file input panel to WebKit for both Photos and Files.
        return WKWebView(frame: .zero, configuration: config)
    }()
    private let retryButton = UIButton(type: .system)
    private var confirm: ((Bool) -> Void)?
    private var declinedReplacement = false
    private var saveTask: Task<Void, Never>?
    private var active = true

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        view.tintColor = .systemIndigo
        browser.navigationDelegate = self
        browser.uiDelegate = self
        browser.configuration.userContentController.add(self, name: "studio")
        planner.windowForMessage = { [weak self] message in
            guard let self, message.webView === self.browser, self.trusted(message.frameInfo) else { return nil }
            return self.view.window
        }
        browser.configuration.userContentController.addScriptMessageHandler(planner, contentWorld: .page, name: "studioGPT")
        vision.presenterForMessage = { [weak self] message in
            guard let self, message.webView === self.browser, self.trusted(message.frameInfo),
                  self.viewIfLoaded?.window != nil else { return nil }
            return self
        }
        browser.configuration.userContentController.addScriptMessageHandler(vision, contentWorld: .page, name: "studioVision")
        browser.isOpaque = false
        browser.backgroundColor = .systemBackground
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.scrollView.bounces = false
        browser.allowsLinkPreview = false
        browser.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(browser)

        retryButton.configuration = .tinted()
        retryButton.addTarget(self, action: #selector(loadStudio), for: .touchUpInside)
        retryButton.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(retryButton)

        // WebKit handles the vertical safe insets. Keep landscape controls clear of the cutout.
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            browser.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
            browser.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
            browser.topAnchor.constraint(equalTo: view.topAnchor),
            browser.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            retryButton.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            retryButton.centerYAnchor.constraint(equalTo: safe.centerYAnchor),
            retryButton.widthAnchor.constraint(lessThanOrEqualTo: safe.widthAnchor, constant: -32)
        ])
        loadStudio()
    }

    func tearDown() {
        active = false
        finishConfirm(false)
        saveTask?.cancel()
        browser.configuration.userContentController.removeScriptMessageHandler(forName: "studio")
        vision.shutdown()
        browser.configuration.userContentController.removeScriptMessageHandler(forName: "studioVision", contentWorld: .page)
        planner.stop()
        browser.configuration.userContentController.removeScriptMessageHandler(forName: "studioGPT", contentWorld: .page)
        browser.navigationDelegate = nil
        browser.uiDelegate = nil
        browser.stopLoading()
    }

    @objc private func loadStudio() {
        retryButton.isHidden = true
        browser.isHidden = false
        guard let entry else {
            showRetry("缺少内置页面")
            return
        }
        browser.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
    }

    private func showRetry(_ reason: String) {
        vision.shutdown()
        planner.stop()
        finishConfirm(false)
        saveTask?.cancel()
        saveTask = nil
        presentedViewController?.dismiss(animated: false)
        browser.isHidden = true
        retryButton.configuration?.title = reason + "，点按重试"
        retryButton.isHidden = false
    }

    private func isEntry(_ url: URL?) -> Bool {
        guard let entry, let url, url.isFileURL, (url.host ?? "").isEmpty else { return false }
        return url.resolvingSymlinksInPath().path == entry.resolvingSymlinksInPath().path
    }

    private func trusted(_ frame: WKFrameInfo) -> Bool {
        active && !browser.isHidden && frame.isMainFrame && isEntry(frame.request.url) && isEntry(browser.url)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        let allowed = action.targetFrame?.isMainFrame == true && isEntry(action.request.url)
        if allowed { vision.shutdown() }
        return allowed ? .allow : .cancel
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        navigationFailed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        navigationFailed(error)
    }

    private func navigationFailed(_ error: Error) {
        if (error as? URLError)?.code != .cancelled {
            showRetry("页面加载失败")
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        showRetry("页面已停止运行")
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard trusted(frame), view.window != nil, presentedViewController == nil, confirm == nil else {
            completionHandler(false)
            return
        }
        confirm = completionHandler
        let alert = UIAlertController(title: "请确认", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { [weak self] _ in
            self?.declinedReplacement = true
            self?.finishConfirm(false)
        })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { [weak self] _ in
            self?.finishConfirm(true)
        })
        present(alert, animated: true)
    }

    private func finishConfirm(_ accepted: Bool) {
        let callback = confirm
        confirm = nil
        callback?(accepted)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "studio", message.webView === browser, trusted(message.frameInfo),
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "appearance":
            guard let mode = body["mode"] as? String, mode == "night" || mode == "day" else { return }
            UserDefaults.standard.set(mode, forKey: "studioAppearance")
        case "save":
            guard let json = body["json"] as? String, saveTask == nil else {
                didSave(false)
                return
            }
            saveTask = Task { [weak self, store] in
                let saved: Bool
                do {
                    try await store.save(json)
                    saved = true
                } catch {
                    saved = false
                }
                guard !Task.isCancelled else { return }
                self?.saveTask = nil
                self?.didSave(saved)
            }
        case "library":
            guard view.window != nil, presentedViewController == nil else { return }
            let library = ProjectLibrary(store: store) { [weak self] json in
                // Let the web app present its unsaved-edits confirm after the sheet is gone.
                self?.dismiss(animated: true) { [weak self] in self?.open(json) }
            }
            present(UIHostingController(rootView: library), animated: true)
        default:
            break
        }
    }

    private func didSave(_ saved: Bool) {
        guard active, !browser.isHidden, isEntry(browser.url) else { return }
        browser.callAsyncJavaScript("window.studioDidSave(ok); return true;",
                                    arguments: ["ok": saved], in: nil, in: .page) { [weak self] result in
            if case .failure = result {
                self?.notify(saved ? "已存到本机工程" : "保存失败，请检查可用空间后重试。")
            }
        }
    }

    private func open(_ json: String) {
        guard active, !browser.isHidden, isEntry(browser.url) else { return }
        declinedReplacement = false
        browser.callAsyncJavaScript("return window.studioOpenProject(json);",
                                    arguments: ["json": json], in: nil, in: .page) { [weak self] result in
            guard let self, !self.declinedReplacement else { return }
            guard case .success(let value) = result, value as? Bool == true else {
                self.notify("无法打开工程，请检查场景 JSON 是否完整。")
                return
            }
        }
    }

    private func notify(_ message: String) {
        guard active, !browser.isHidden, view.window != nil, presentedViewController == nil else { return }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "好", style: .default))
        present(alert, animated: true)
    }
}
