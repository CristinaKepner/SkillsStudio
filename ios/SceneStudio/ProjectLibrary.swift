import SwiftUI

struct ProjectLibrary: View {
    let store: ProjectStore
    let open: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var projects: [SavedProject] = []
    @State private var busy = true
    @State private var pendingDeletion: SavedProject?
    @State private var failure: String?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(projects) { project in
                        row(project)
                            .listRowBackground(Color.black)
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                deleteButton(project)
                            }
                    }
                } footer: {
                    if !projects.isEmpty {
                        Text("每次保存都会保留一份独立的工程。分享的 JSON 包含场景和机位，不含原视频。")
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(Color.black)
            .disabled(busy)
            .overlay {
                if busy {
                    ProgressView()
                } else if projects.isEmpty {
                    ContentUnavailableView {
                        Label("还没有本机工程", systemImage: "folder")
                    } description: {
                        Text("在项目菜单中选择“存到本机工程”，即可在这里重新打开或分享场景。原视频不会复制。")
                    }
                }
            }
            .navigationTitle("我的工程")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("完成") { dismiss() }.disabled(busy)
                }
            }
            .task {
                do { projects = try await store.list() }
                catch { failure = "无法读取工程列表。请关闭后重试。" }
                busy = false
            }
            .alert("删除本机工程？", isPresented: Binding(
                get: { pendingDeletion != nil },
                set: { if !$0 { pendingDeletion = nil } }
            ), presenting: pendingDeletion) { project in
                Button("删除", role: .destructive) { remove(project) }
                Button("取消", role: .cancel) {}
            } message: { project in
                Text("“\(project.title)”这份工程将永久删除。原视频不受影响。")
            }
            .alert("操作失败", isPresented: Binding(
                get: { failure != nil },
                set: { if !$0 { failure = nil } }
            )) {
                Button("好", role: .cancel) {}
            } message: {
                Text(failure ?? "")
            }
        }
        .preferredColorScheme(.dark)
        .tint(Color(red: 1, green: 0.6, blue: 0.36))
        .interactiveDismissDisabled(busy)
    }

    private func row(_ project: SavedProject) -> some View {
        HStack(spacing: 0) {
            Button {
                load(project)
            } label: {
                HStack(spacing: 12) {
                    Image(systemName: "film.stack")
                        .font(.title2)
                        .foregroundStyle(.tint)
                    VStack(alignment: .leading, spacing: 5) {
                        Text(project.title)
                            .font(.headline)
                            .lineLimit(2)
                        Text("\(project.savedAt.formatted(date: .numeric, time: .standard)) · \(ByteCountFormatter.string(fromByteCount: project.size, countStyle: .file))")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("打开工程")
            ShareLink(item: project.url) {
                Image(systemName: "square.and.arrow.up").frame(width: 44, height: 44)
            }
            .buttonStyle(.borderless)
            .accessibilityLabel("分享 \(project.title) 的 JSON")
            deleteButton(project)
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
                .accessibilityLabel("删除 \(project.title)")
        }
    }

    private func deleteButton(_ project: SavedProject) -> some View {
        Button(role: .destructive) {
            pendingDeletion = project
        } label: {
            Label("删除", systemImage: "trash").frame(minWidth: 44, minHeight: 44)
        }
    }

    private func load(_ project: SavedProject) {
        busy = true
        Task {
            do { open(try await store.read(project)) }
            catch {
                busy = false
                failure = "无法打开这份工程，请检查文件是否完整。"
            }
        }
    }

    private func remove(_ project: SavedProject) {
        busy = true
        Task {
            do {
                try await store.delete(project)
                projects.removeAll { $0.id == project.id }
            } catch {
                failure = "工程删除失败，请重试。"
            }
            busy = false
        }
    }
}
