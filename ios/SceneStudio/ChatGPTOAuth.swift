import CryptoKit
import Foundation
import Security

enum ChatGPTLoginError: LocalizedError {
    case busy, cancelled, timeout, browser, loopback, denied, callback, invalidCode
    case identity, permission, client, response, network, storage, signInRequired

    var errorDescription: String? {
        switch self {
        case .busy: return "正在处理 ChatGPT 账号，请稍后再试。"
        case .cancelled: return "已取消 ChatGPT 登录。"
        case .timeout: return "等待 ChatGPT 登录超时，请重新登录。"
        case .browser: return "无法打开系统登录页面，请返回应用后重试。"
        case .loopback: return "无法在本机接收登录结果，请重试。"
        case .denied: return "未同意 ChatGPT 授权，已停止登录。"
        case .callback: return "ChatGPT 授权回调无效，请重新登录。"
        case .invalidCode: return "授权码已失效，请重新登录 ChatGPT。"
        case .identity: return "无法验证 ChatGPT 身份，请检查所选账号和设备时间后重试。"
        case .permission: return "此账号尚未授权使用 ChatGPT 套餐。请重新选择该账号并同意授权。"
        case .client: return "ChatGPT 未接受此应用注册，请检查注册信息。"
        case .response: return "ChatGPT 授权服务返回了无法使用的结果，请重试。"
        case .network: return "暂时无法连接 ChatGPT 授权服务，请检查网络后重试。"
        case .storage: return "无法访问本机钥匙串，请解锁设备后重试。"
        case .signInRequired: return "请重新登录 ChatGPT。"
        }
    }
}

extension Data {
    var chatGPTBase64URL: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

// The OSS client is public. Only the initial browser request uses the placeholder ID.
// https://developers.openai.com/siwc/token-sharing-open-source/sign-in
struct ChatGPTAuthorization {
    static let dynamicID = "dynamic_agent_client"
    let clientID: String?
    let hostID: String
    let hint: String?
    let email: String?
    let consent: Bool
    let state: String
    let nonce: String
    let verifier: String

    init(clientID: String?, hostID: String, hint: String?, email: String?, consent: Bool) throws {
        self.clientID = clientID
        self.hostID = hostID
        self.hint = hint
        self.email = email
        self.consent = consent
        state = try Self.random()
        nonce = try Self.random()
        verifier = try Self.random()
    }

    private static func random() throws -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
            throw ChatGPTLoginError.storage
        }
        return Data(bytes).chatGPTBase64URL
    }

    func url(redirect: String) throws -> URL {
        var query = [
            "client_id": clientID ?? Self.dynamicID, "ext_agent_host_id": hostID,
            "response_type": "code", "redirect_uri": redirect,
            "scope": "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
            "resource": ChatGPTOAuth.resource, "state": state, "nonce": nonce,
            "code_challenge_method": "S256",
            "code_challenge": Data(SHA256.hash(data: Data(verifier.utf8))).chatGPTBase64URL
        ]
        if clientID == nil {
            query["agent_name_hint"] = "SkillsLab Studio"
        } else {
            query["id_token_hint"] = hint
            query["login_hint"] = email
            if consent { query["prompt"] = "consent" }
        }
        let endpoint = ChatGPTOAuth.issuer + "/api/accounts/authorize"
        guard let url = URL(string: endpoint + "?" + ChatGPTOAuth.encode(query)) else {
            throw ChatGPTLoginError.browser
        }
        return url
    }

    struct Grant {
        let code: String
        let clientID: String
        let redirect: String
    }

    // Ignore unrelated requests, including wrong-state errors, without consuming the attempt.
    func grant(target: String, redirect: String) throws -> Grant? {
        guard target.hasPrefix("/auth/callback?"), !target.contains("#"),
              let items = URLComponents(string: target)?.queryItems else { return nil }
        let states = items.filter { $0.name == "state" }
        guard states.count == 1, states[0].value == state else { return nil }
        var values = [String: String]()
        for item in items {
            guard values[item.name] == nil else { throw ChatGPTLoginError.callback }
            values[item.name] = item.value ?? ""
        }
        if let issuer = values["iss"], issuer != ChatGPTOAuth.issuer { throw ChatGPTLoginError.callback }
        if let error = values["error"] {
            throw error == "access_denied" ? ChatGPTLoginError.denied : .callback
        }
        guard let code = values["code"], !code.isEmpty,
              let issued = values["client_id"] ?? clientID, !issued.isEmpty,
              issued != Self.dynamicID, clientID == nil || issued == clientID else {
            throw ChatGPTLoginError.callback
        }
        return Grant(code: code, clientID: issued, redirect: redirect)
    }
}

private final class ChatGPTNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

enum ChatGPTOAuth {
    static let issuer = "https://auth.openai.com"
    static let resource = "https://api.openai.com/v1"
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        config.timeoutIntervalForRequest = 12
        config.timeoutIntervalForResource = 20
        return URLSession(configuration: config, delegate: ChatGPTNoRedirect(), delegateQueue: nil)
    }()

    static func encode(_ fields: [String: String]) -> String {
        let allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
        return fields.map { key, value in
            // Field names are fixed ASCII constants throughout this client.
            key + "=" + (value.addingPercentEncoding(withAllowedCharacters: allowed) ?? "")
        }.joined(separator: "&")
    }

    private static func request(_ path: String, form: [String: String]? = nil) async throws -> (Int, Data) {
        guard let url = URL(string: issuer + path) else { throw ChatGPTLoginError.response }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        if let form {
            request.httpMethod = "POST"
            request.httpBody = Data(encode(form).utf8)
            request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        }
        do {
            let (bytes, response) = try await session.bytes(for: request)
            guard let http = response as? HTTPURLResponse, http.url == url else {
                throw ChatGPTLoginError.response
            }
            if http.statusCode >= 500 { throw ChatGPTLoginError.network }
            var data = Data()
            for try await byte in bytes {
                guard data.count < 1_048_576 else { throw ChatGPTLoginError.response }
                data.append(byte)
            }
            return (http.statusCode, data)
        } catch let error as ChatGPTLoginError {
            throw error
        } catch {
            throw Task.isCancelled ? ChatGPTLoginError.cancelled : .network
        }
    }

    static func jwks() async throws -> Data {
        let (status, data) = try await request("/.well-known/jwks.json")
        guard status == 200 else { throw ChatGPTLoginError.identity }
        return data
    }

    struct Tokens: Decodable {
        let access_token: String
        let refresh_token: String?
        let token_type: String
        let expires_in: Int
        let scope: String?
        let id_token: String?
    }

    private static func token(_ form: [String: String]) async throws -> Tokens {
        let (status, data) = try await request("/api/accounts/oauth/token", form: form)
        guard status == 200 else {
            let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            let code = json?["error"] as? String ?? (json?["error"] as? [String: Any])?["code"] as? String
            switch code {
            case "invalid_client": throw ChatGPTLoginError.client
            case "invalid_grant" where form["grant_type"] == "authorization_code":
                throw ChatGPTLoginError.invalidCode
            case "invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired",
                 "refresh_token_invalidated", "refresh_token_reused":
                throw ChatGPTLoginError.signInRequired
            default: throw ChatGPTLoginError.response
            }
        }
        guard let tokens = try? JSONDecoder().decode(Tokens.self, from: data),
              tokens.token_type.lowercased() == "bearer", tokens.expires_in > 0,
              !tokens.access_token.isEmpty, tokens.access_token.utf8.allSatisfy({ (33...126).contains($0) })
        else { throw ChatGPTLoginError.response }
        return tokens
    }

    static func exchange(_ grant: ChatGPTAuthorization.Grant, verifier: String) async throws -> Tokens {
        try await token([
            "grant_type": "authorization_code", "client_id": grant.clientID, "code": grant.code,
            "redirect_uri": grant.redirect, "code_verifier": verifier, "resource": resource
        ])
    }

    static func refresh(clientID: String, token refresh: String) async throws -> Tokens {
        try await token([
            "grant_type": "refresh_token", "client_id": clientID,
            "refresh_token": refresh, "resource": resource
        ])
    }

    // Pin discovery and the permitted origin. Never follow a redirect with a refresh token.
    static func revoke(clientID: String, token: String) async -> Bool {
        struct Metadata: Decodable {
            let issuer: String
            let revocation_endpoint: String
        }
        let path = "/api/accounts/oauth/revoke"
        for attempt in 0..<3 {
            do {
                let (status, data) = try await request("/.well-known/openid-configuration")
                guard status == 200, let metadata = try? JSONDecoder().decode(Metadata.self, from: data),
                      metadata.issuer == issuer, metadata.revocation_endpoint == issuer + path else { return false }
                let (result, body) = try await request(path, form: [
                    "token": token, "token_type_hint": "refresh_token", "client_id": clientID
                ])
                return result == 200 && body.isEmpty
            } catch ChatGPTLoginError.network where attempt < 2 {
                try? await Task.sleep(nanoseconds: UInt64(attempt + 1) * 500_000_000)
            } catch {
                return false
            }
        }
        return false
    }
}
