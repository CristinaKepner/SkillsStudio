import AuthenticationServices
import Network
import UIKit

@MainActor
final class ChatGPTBrowser: NSObject, ASWebAuthenticationPresentationContextProviding {
    private let window: UIWindow
    private let authorization: ChatGPTAuthorization
    private var continuation: CheckedContinuation<ChatGPTAuthorization.Grant, Error>?
    private var session: ASWebAuthenticationSession?
    private var listener: NWListener?
    private var connections = [ObjectIdentifier: NWConnection]()
    private var timeout: Task<Void, Never>?

    init(window: UIWindow, authorization: ChatGPTAuthorization) {
        self.window = window
        self.authorization = authorization
        super.init()
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        window
    }

    func run() async throws -> ChatGPTAuthorization.Grant {
        try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { pending in
                continuation = pending
                guard !Task.isCancelled else { return finish(.failure(.cancelled)) }
                let parameters = NWParameters.tcp
                parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: .any)
                parameters.requiredInterfaceType = .loopback
                guard let server = try? NWListener(using: parameters) else {
                    return finish(.failure(.loopback))
                }
                listener = server
                server.stateUpdateHandler = { [weak self] state in
                    Task { @MainActor in
                        switch state {
                        case .ready: self?.openBrowser()
                        case .failed, .cancelled, .waiting: self?.finish(.failure(.loopback))
                        default: break
                        }
                    }
                }
                server.newConnectionHandler = { [weak self] connection in
                    Task { @MainActor in
                        guard let self else { return connection.cancel() }
                        self.accept(connection)
                    }
                }
                timeout = Task { [weak self] in
                    do { try await Task.sleep(nanoseconds: 300_000_000_000) }
                    catch { return }
                    self?.finish(.failure(.timeout))
                }
                server.start(queue: .main)
            }
        } onCancel: {
            Task { @MainActor in self.finish(.failure(.cancelled)) }
        }
    }

    private func openBrowser() {
        guard continuation != nil, session == nil else { return }
        guard let port = listener?.port?.rawValue, port > 0 else { return finish(.failure(.loopback)) }
        let redirect = "http://127.0.0.1:\(port)/auth/callback"
        guard let url = try? authorization.url(redirect: redirect) else { return finish(.failure(.browser)) }
        // The browser navigates normally to loopback. Only our listener can complete the grant.
        let browser = ASWebAuthenticationSession(url: url, callbackURLScheme: nil) { [weak self] _, error in
            let cancelled = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
            Task { @MainActor in self?.finish(.failure(cancelled ? .cancelled : .browser)) }
        }
        browser.presentationContextProvider = self
        session = browser
        if !browser.start() { finish(.failure(.browser)) }
    }

    private func accept(_ connection: NWConnection) {
        guard session != nil, connections.count < 8 else { return connection.cancel() }
        connections[ObjectIdentifier(connection)] = connection
        connection.start(queue: .main)
        receive(connection, header: Data())
        Task { [weak self, weak connection] in
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            if let connection { self?.close(connection) }
        }
    }

    private func close(_ connection: NWConnection) {
        connections.removeValue(forKey: ObjectIdentifier(connection))
        connection.cancel()
    }

    private func receive(_ connection: NWConnection, header: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) { [weak self] data, _, end, error in
            Task { @MainActor in
                guard let self, self.connections[ObjectIdentifier(connection)] != nil else { return }
                guard error == nil, let data, !data.isEmpty, header.count + data.count <= 16_384
                else { return self.close(connection) }
                let buffer = header + data
                if let boundary = buffer.range(of: Data("\r\n\r\n".utf8)) {
                    self.respond(connection, header: String(decoding: buffer[..<boundary.lowerBound], as: UTF8.self))
                } else if end {
                    self.close(connection)
                } else {
                    self.receive(connection, header: buffer)
                }
            }
        }
    }

    private func respond(_ connection: NWConnection, header: String) {
        let lines = header.components(separatedBy: "\r\n")
        let request = lines[0].components(separatedBy: " ")
        let hosts = lines.dropFirst().filter { $0.lowercased().hasPrefix("host:") }
        guard let port = listener?.port?.rawValue, request.count == 3, request[0] == "GET",
              request[2] == "HTTP/1.1", hosts.count == 1, let host = hosts.first,
              host.dropFirst(5).trimmingCharacters(in: .whitespaces) == "127.0.0.1:\(port)"
        else { return close(connection) }
        do {
            let redirect = "http://127.0.0.1:\(port)/auth/callback"
            guard let grant = try authorization.grant(target: request[1], redirect: redirect) else {
                return close(connection)
            }
            connections.removeValue(forKey: ObjectIdentifier(connection))
            let reply = "HTTP/1.1 204 No Content\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
            connection.send(content: Data(reply.utf8), completion: .contentProcessed { _ in connection.cancel() })
            finish(.success(grant))
        } catch {
            finish(.failure(error as? ChatGPTLoginError ?? .callback))
        }
    }

    private func finish(_ result: Result<ChatGPTAuthorization.Grant, ChatGPTLoginError>) {
        guard let pending = continuation else { return }
        continuation = nil
        timeout?.cancel()
        timeout = nil
        listener?.cancel()
        listener = nil
        for connection in connections.values { connection.cancel() }
        connections.removeAll()
        session?.cancel()
        session = nil
        switch result {
        case .success(let grant): pending.resume(returning: grant)
        case .failure(let error): pending.resume(throwing: error)
        }
    }
}
