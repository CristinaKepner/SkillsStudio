import Security
import UIKit

@MainActor
final class ChatGPTLogin: NSObject {
    // One Keychain record and one set of operations for all windows in this app.
    // Only one refresh can consume a rotating token, even across bridge instances.
    private static var login: Task<Void, Error>?
    private static var renewal: Task<Void, Error>?
    private static var logout: Task<Bool, Never>?
    private static var blocked = false

    // Retry a failed local sign-out after protected data becomes available. Do not
    // send a stale hint, or preserve a revoked session when signing into another account.
    private static func loadProfiles() throws -> Vault {
        var vault = try Vault.load()
        if blocked, logout == nil, vault.selected != nil { try vault.clearSession() }
        return vault
    }

    func accounts() -> [[String: String]] {
        guard let vault = try? Self.loadProfiles() else { return [] }
        return vault.profiles.enumerated().map { index, profile in
            let active = !Self.blocked && Self.logout == nil && vault.active == profile.id && profile.session?.enabled == true
            let label = profile.email ?? "ChatGPT"
            return ["id": profile.id, "label": "\(label) · \(index + 1)", "active": active ? "1" : "0"]
        }
    }

    func signIn(from window: UIWindow, id: String?) async throws {
        guard Self.login == nil, Self.logout == nil, Self.renewal == nil else { throw ChatGPTLoginError.busy }
        let operation = Task { try await Self.authorize(window: window, id: id) }
        Self.login = operation
        defer { Self.login = nil }
        try await withTaskCancellationHandler {
            try await operation.value
        } onCancel: {
            operation.cancel()
        }
    }

    private static func authorize(window: UIWindow, id: String?) async throws {
        var vault = try loadProfiles()
        let selected = vault.profiles.first { $0.id == id }
        guard id == nil || selected != nil else { throw ChatGPTLoginError.signInRequired }
        var client = selected?.clientID
        // A spent code is never retried. A single fresh flow can reuse the newly issued client.
        for attempt in 0...1 {
            let request = try ChatGPTAuthorization(
                clientID: client, hostID: vault.hostID, hint: selected?.session?.idToken,
                email: selected?.email, consent: selected?.session?.enabled == false
            )
            let grant = try await ChatGPTBrowser(window: window, authorization: request).run()
            guard !Task.isCancelled else { throw ChatGPTLoginError.cancelled }
            let tokens: ChatGPTOAuth.Tokens
            do {
                tokens = try await ChatGPTOAuth.exchange(grant, verifier: request.verifier)
            } catch ChatGPTLoginError.invalidCode where attempt == 0 {
                client = grant.clientID
                continue
            }
            guard let raw = tokens.id_token else { throw ChatGPTLoginError.identity }
            let session = try Session(tokens: tokens, idToken: raw)
            let identity = try await ChatGPTIdentity.verify(raw, clientID: grant.clientID, nonce: request.nonce)
            guard !Task.isCancelled, logout == nil else { throw ChatGPTLoginError.cancelled }
            let existing = vault.profiles.firstIndex { $0.clientID == grant.clientID }
            if let existing {
                let profile = vault.profiles[existing]
                guard profile.subject == identity.sub, id == nil || profile.id == id else {
                    throw ChatGPTLoginError.identity
                }
                vault.profiles[existing].session = session
                if let email = identity.email, !email.isEmpty { vault.profiles[existing].email = email }
                vault.active = profile.id
            } else {
                guard selected == nil else { throw ChatGPTLoginError.identity }
                let profile = Profile(clientID: grant.clientID, subject: identity.sub,
                                      email: identity.email, session: session)
                vault.profiles.append(profile)
                vault.active = profile.id
            }
            try vault.save()
            blocked = false
            // A verified login without plan consent remains available for explicit reauthorization.
            guard session.enabled else { throw ChatGPTLoginError.permission }
            return
        }
    }

    func accessToken() async throws -> String {
        guard !Task.isCancelled else { throw ChatGPTLoginError.cancelled }
        guard Self.logout == nil, Self.login == nil else { throw ChatGPTLoginError.busy }
        guard !Self.blocked else { throw ChatGPTLoginError.signInRequired }
        let vault = try Vault.load()
        guard let index = vault.selected, let session = vault.profiles[index].session else {
            throw ChatGPTLoginError.signInRequired
        }
        guard session.enabled else { throw ChatGPTLoginError.permission }
        if session.expiry.timeIntervalSinceNow > 60 { return session.access }

        let pending: Task<Void, Error>
        if let renewal = Self.renewal {
            pending = renewal
        } else {
            pending = Task {
                defer { Self.renewal = nil }
                try await Self.refresh(vault, index: index, session: session)
            }
            Self.renewal = pending
        }
        try await pending.value
        guard !Task.isCancelled, Self.logout == nil, !Self.blocked else { throw ChatGPTLoginError.cancelled }
        let updated = try Vault.load()
        guard updated.active == vault.active, let selected = updated.selected,
              let current = updated.profiles[selected].session, current.expiry > Date()
        else { throw ChatGPTLoginError.signInRequired }
        guard current.enabled else { throw ChatGPTLoginError.permission }
        return current.access
    }

    private static func refresh(_ original: Vault, index: Int, session: Session) async throws {
        var vault = original
        guard let refresh = session.refresh else { throw ChatGPTLoginError.signInRequired }
        do {
            let tokens = try await ChatGPTOAuth.refresh(clientID: vault.profiles[index].clientID, token: refresh)
            // Keep only the ID token verified in the interactive nonce-bound flow as the future hint.
            // A refresh may omit scope when it is unchanged (RFC 6749 §6).
            vault.profiles[index].session = try Session(tokens: tokens, idToken: session.idToken,
                                                        previousScopes: session.scopes)
            do { try vault.save() }
            catch {
                // The server has spent the previous refresh token. Never retry it.
                blocked = true
                throw ChatGPTLoginError.storage
            }
        } catch ChatGPTLoginError.signInRequired {
            blocked = true
            try vault.clearSession()
            throw ChatGPTLoginError.signInRequired
        }
    }

    func signOut() async -> Bool {
        if let pending = Self.logout { return await pending.value }
        let pending = Task {
            Self.blocked = true
            Self.login?.cancel()
            _ = await Self.login?.result
            // Let a rotation finish first so revocation uses the replacement refresh token.
            _ = await Self.renewal?.result
            guard var vault = try? Vault.load(), let index = vault.selected else { return false }
            let profile = vault.profiles[index]
            var revoked = false
            if let refresh = profile.session?.refresh {
                revoked = await ChatGPTOAuth.revoke(clientID: profile.clientID, token: refresh)
            }
            do { try vault.clearSession() }
            catch { return false }
            return revoked
        }
        Self.logout = pending
        defer { Self.logout = nil }
        return await pending.value
    }
}

private struct Profile: Codable {
    var id = UUID().uuidString
    let clientID: String
    let subject: String
    var email: String?
    var session: Session?
}

private struct Session: Codable {
    let access: String
    let refresh: String?
    let idToken: String
    let expiry: Date
    let scopes: Set<String>

    var enabled: Bool {
        scopes.isSuperset(of: ["openid", "offline_access", "resource.invoke", "chatgpt.tokens.use.direct"])
    }

    init(tokens: ChatGPTOAuth.Tokens, idToken: String, previousScopes: Set<String>? = nil) throws {
        access = tokens.access_token
        refresh = tokens.refresh_token
        self.idToken = idToken
        expiry = Date().addingTimeInterval(TimeInterval(tokens.expires_in))
        scopes = tokens.scope.map { Set($0.split(separator: " ").map(String.init)) } ?? previousScopes ?? []
        guard scopes.contains("openid"),
              !scopes.contains("offline_access") || refresh?.isEmpty == false,
              previousScopes == nil || refresh?.isEmpty == false
        else { throw ChatGPTLoginError.response }
    }
}

// This device only. A single SecItemUpdate commits selection, identities and token rotation together.
private struct Vault: Codable {
    var hostID = "urn:uuid:" + UUID().uuidString.lowercased()
    var profiles: [Profile] = []
    var active: String?
    var selected: Int? { profiles.firstIndex { $0.id == active } }

    private static var key: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword,
         kSecAttrService: (Bundle.main.bundleIdentifier ?? "studio.skillslab.scene") + ".chatgpt",
         kSecAttrAccount: "registrations-v1",
         kSecAttrSynchronizable: false]
    }

    static func load() throws -> Vault {
        var query = key
        query[kSecReturnData] = true
        query[kSecMatchLimit] = kSecMatchLimitOne
        var item: CFTypeRef?
        let result = SecItemCopyMatching(query as CFDictionary, &item)
        if result == errSecItemNotFound {
            let empty = Vault()
            try empty.save()
            return empty
        }
        guard result == errSecSuccess, let data = item as? Data,
              let vault = try? JSONDecoder().decode(Self.self, from: data) else {
            throw ChatGPTLoginError.storage
        }
        return vault
    }

    mutating func clearSession() throws {
        if let selected { profiles[selected].session = nil }
        active = nil
        try save()
    }

    func save() throws {
        guard let data = try? JSONEncoder().encode(self) else { throw ChatGPTLoginError.storage }
        let change: [CFString: Any] = [
            kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        var result = SecItemUpdate(Self.key as CFDictionary, change as CFDictionary)
        if result == errSecItemNotFound {
            let record = Self.key.merging(change) { _, value in value }
            result = SecItemAdd(record as CFDictionary, nil)
        }
        guard result == errSecSuccess else { throw ChatGPTLoginError.storage }
    }
}
