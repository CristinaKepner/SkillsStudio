import Foundation
import Security

// Verify only OpenAI RS256 ID tokens. The bearer access token stays opaque.
struct ChatGPTIdentity: Decodable {
    let sub: String
    let email: String?
    private let iss: String
    private let aud: Audience
    private let azp: String?
    private let exp: TimeInterval
    private let iat: TimeInterval
    private let nbf: TimeInterval?
    private let nonce: String
    private let sid: String?

    private struct Audience: Decodable {
        let values: [String]
        init(from decoder: Decoder) throws {
            let field = try decoder.singleValueContainer()
            if let single = try? field.decode(String.self) { values = [single] }
            else { values = try field.decode([String].self) }
        }
    }

    private struct Header: Decodable {
        let alg: String
        let kid: String
        let crit: [String]?
        let b64: Bool?
    }

    private struct KeySet: Decodable {
        let keys: [JWK]
    }

    private struct JWK: Decodable {
        let kid: String?
        let kty: String
        let alg: String?
        let use: String?
        let key_ops: [String]?
        let n: String?
        let e: String?
    }

    static func verify(_ token: String, clientID: String, nonce: String) async throws -> ChatGPTIdentity {
        let parts = token.split(separator: ".", omittingEmptySubsequences: false)
        guard token.utf8.count <= 65_536, parts.count == 3,
              let headerData = decode(String(parts[0])),
              let header = try? JSONDecoder().decode(Header.self, from: headerData),
              header.alg == "RS256", header.crit == nil, header.b64 != false,
              !header.kid.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              let signature = decode(String(parts[2])) else { throw ChatGPTLoginError.identity }

        let keys = try await ChatGPTOAuth.jwks()
        let key = try publicKey(keys, kid: header.kid)
        let message = Data((parts[0] + "." + parts[1]).utf8)
        guard SecKeyVerifySignature(key, .rsaSignatureMessagePKCS1v15SHA256,
                                    message as CFData, signature as CFData, nil),
              let payload = decode(String(parts[1])),
              let identity = try? JSONDecoder().decode(Self.self, from: payload),
              identity.matches(clientID: clientID, nonce: nonce, now: Date().timeIntervalSince1970)
        else { throw ChatGPTLoginError.identity }
        return identity
    }

    private func matches(clientID: String, nonce expected: String, now: TimeInterval) -> Bool {
        guard iss == ChatGPTOAuth.issuer, aud.values.contains(clientID),
              azp == nil || azp == clientID, aud.values.count == 1 || azp == clientID,
              exp > now, iat <= now + 5, exp > iat, (nbf ?? iat) <= now + 5,
              !sub.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              sid?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty != true,
              !expected.isEmpty, nonce.utf8.count == expected.utf8.count else { return false }
        var difference: UInt8 = 0
        for (lhs, rhs) in zip(nonce.utf8, expected.utf8) { difference |= lhs ^ rhs }
        return difference == 0
    }

    private static func decode(_ encoded: String) -> Data? {
        let raw = encoded.replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        let padded = raw + String(repeating: "=", count: (4 - raw.utf8.count % 4) % 4)
        guard !raw.isEmpty, let data = Data(base64Encoded: padded),
              data.chatGPTBase64URL == encoded else { return nil }
        return data
    }

    private static func publicKey(_ data: Data, kid: String) throws -> SecKey {
        guard let set = try? JSONDecoder().decode(KeySet.self, from: data) else {
            throw ChatGPTLoginError.identity
        }
        let matching = set.keys.filter { $0.kid == kid }
        guard matching.count == 1, let key = matching.first, key.kty == "RSA",
              key.alg == nil || key.alg == "RS256", key.use == nil || key.use == "sig",
              key.key_ops?.contains("verify") != false,
              let n = key.n, let modulus = decode(n), (256...1024).contains(modulus.count),
              modulus[0] != 0, modulus.count > 256 || modulus[0] >= 0x80,
              let e = key.e, let exponent = decode(e), exponent.count <= 4, exponent[0] != 0
        else { throw ChatGPTLoginError.identity }
        let value = exponent.reduce(UInt32(0)) { ($0 << 8) | UInt32($1) }
        guard value >= 3, value <= 0x7fff_ffff, value % 2 == 1 else { throw ChatGPTLoginError.identity }

        // SecKey imports RSA public keys as a PKCS#1 DER sequence of two positive INTEGERs.
        let der = field(0x30, integer(modulus) + integer(exponent))
        let attributes: [CFString: Any] = [
            kSecAttrKeyType: kSecAttrKeyTypeRSA, kSecAttrKeyClass: kSecAttrKeyClassPublic
        ]
        guard let result = SecKeyCreateWithData(der as CFData, attributes as CFDictionary, nil)
        else { throw ChatGPTLoginError.identity }
        return result
    }

    private static func integer(_ bytes: Data) -> Data {
        field(0x02, bytes[0] >= 0x80 ? Data([0]) + bytes : bytes)
    }

    // Inputs are bounded above to a 1024-byte modulus and a four-byte exponent.
    private static func field(_ tag: UInt8, _ bytes: Data) -> Data {
        let length = bytes.count
        let low = UInt8(truncatingIfNeeded: length)
        if length < 128 { return Data([tag, low]) + bytes }
        if length < 256 { return Data([tag, 0x81, low]) + bytes }
        return Data([tag, 0x82, UInt8(length >> 8), low]) + bytes
    }
}
