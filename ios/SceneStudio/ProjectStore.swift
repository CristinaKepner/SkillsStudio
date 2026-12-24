import Foundation

struct SavedProject: Identifiable, Sendable {
    let url: URL
    let savedAt: Date
    let size: Int64

    var id: URL { url }
    var title: String { url.deletingPathExtension().lastPathComponent }
}

/// Each save is a snapshot. Only the exported JSON crosses the WebKit bridge.
actor ProjectStore {
    private let root = URL.applicationSupportDirectory.appending(path: "SceneProjects", directoryHint: .isDirectory)
    private let limit = 96 * 1024 * 1024  // Same as the web importer.
    private let files = FileManager.default

    private enum ProjectError: Error {
        case tooLarge, unsupportedVersion
    }

    private struct Header: Decodable {
        let version: Int
        let title: String
    }

    private func filename(for title: String) -> String {
        let forbidden = CharacterSet.controlCharacters.union(.newlines)
            .union(CharacterSet(charactersIn: "/\\:"))
        let clean = String(title.prefix(180)).components(separatedBy: forbidden).joined(separator: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines.union(CharacterSet(charactersIn: ".")))
        // Limit bytes, including for multi-scalar characters. Keep the original title in the JSON.
        var name = ""
        for character in clean {
            let next = String(character)
            guard name.utf8.count + next.utf8.count <= 180 else { break }
            name += next
        }
        return (name.isEmpty ? "未命名工程" : name) + ".json"
    }

    func save(_ json: String) throws {
        guard json.utf8.count <= limit else { throw ProjectError.tooLarge }
        let data = Data(json.utf8)
        let header = try JSONDecoder().decode(Header.self, from: data)
        guard header.version == 1 else { throw ProjectError.unsupportedVersion }

        // A private folder per snapshot lets ShareLink export a readable filename,
        // even when two projects have the same title.
        let folder = root.appending(path: UUID().uuidString, directoryHint: .isDirectory)
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        do {
            try data.write(to: folder.appending(component: filename(for: header.title)), options: .atomic)
        } catch {
            try? files.removeItem(at: folder)
            throw error
        }
    }

    func list() throws -> [SavedProject] {
        try files.createDirectory(at: root, withIntermediateDirectories: true)
        let folders = try files.contentsOfDirectory(
            at: root, includingPropertiesForKeys: [.isDirectoryKey, .isSymbolicLinkKey], options: .skipsHiddenFiles
        )
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey, .contentModificationDateKey, .fileSizeKey]
        var results: [SavedProject] = []
        for folder in folders where UUID(uuidString: folder.lastPathComponent) != nil {
            let info = try folder.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
            guard info.isDirectory == true, info.isSymbolicLink != true else { continue }
            let contents = try files.contentsOfDirectory(
                at: folder, includingPropertiesForKeys: Array(keys), options: .skipsHiddenFiles
            )
            for url in contents where url.pathExtension == "json" {
                let metadata = try url.resourceValues(forKeys: keys)
                guard metadata.isRegularFile == true, metadata.isSymbolicLink != true else { continue }
                results.append(SavedProject(
                    url: url, savedAt: metadata.contentModificationDate ?? .distantPast,
                    size: Int64(metadata.fileSize ?? 0)
                ))
            }
        }
        return results.sorted { $0.savedAt > $1.savedAt }
    }

    func read(_ project: SavedProject) throws -> String {
        guard project.size <= Int64(limit) else { throw ProjectError.tooLarge }
        return try String(contentsOf: project.url, encoding: .utf8)
    }

    func delete(_ project: SavedProject) throws {
        try files.removeItem(at: project.url)
        // Only remove an empty snapshot directory.
        let folder = project.url.deletingLastPathComponent()
        if (try? files.contentsOfDirectory(atPath: folder.path).isEmpty) == true {
            try? files.removeItem(at: folder)
        }
    }
}
