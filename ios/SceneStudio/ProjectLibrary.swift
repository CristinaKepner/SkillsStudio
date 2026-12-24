import SwiftUI

struct ProjectLibrary: View {
    let store: ProjectStore
    let open: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var projects: [SavedProject] = []
    @State private var busy = true
    @State private var pendingDeletion: SavedProject?
    @State private var failure: String?

    var body: some View {
        NavigationStack {
            List {
                if !busy && projects.isEmpty {
                    ContentUnavailableView {
                        Label("暂无工程", systemImage: "folder")
                            .symbolRenderingMode(.hierarchical)
                    } description: {
                        Text("在工程菜单中选“保存到本机”。原视频不会复制。")
                    }
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
                }
                Section {
                    ForEach(projects) { project in
                        row(project)
                            .listRowBackground(Color(.systemBackground))
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                deleteButton(project)
                            }
                    }
                } footer: {
                    if !projects.isEmpty {
                        Text("每次另存一份。分享的 JSON 含场景和机位，可能含原文件名，不含视频。")
                    }
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(Color(.systemBackground))
            .disabled(busy)
            .overlay {
                if busy {
                    ProgressView()
                        .accessibilityLabel("正在处理工程")
                }
            }
            .navigationTitle("我的工程")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button { dismiss() } label: {
                        Label("完成", systemImage: "checkmark")
                            .labelStyle(.iconOnly)
                            .frame(minWidth: 44, minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .disabled(busy)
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
                Text("将永久删除“\(project.title)”（\(project.savedAt.formatted(date: .numeric, time: .standard))）。原视频不受影响。")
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
        .preferredColorScheme(.light)
        .tint(Color(red: 0.85, green: 0.25, blue: 0.14))
        .interactiveDismissDisabled(busy)
    }

    private func row(_ project: SavedProject) -> some View {
        let layout = typeSize >= .xxLarge
            ? AnyLayout(VStackLayout(alignment: .trailing, spacing: 0))
            : AnyLayout(HStackLayout(spacing: 0))
        let date = project.savedAt.formatted(date: .numeric, time: .standard)
        return layout {
            Button {
                load(project)
            } label: {
                HStack(spacing: 10) {
                    if !typeSize.isAccessibilitySize {
                        Image(systemName: "film.stack")
                            .font(.title3.weight(.regular))
                            .foregroundStyle(.tint)
                            .accessibilityHidden(true)
                    }
                    VStack(alignment: .leading, spacing: 5) {
                        Text(project.title)
                            .font(.headline)
                            .lineLimit(typeSize.isAccessibilitySize ? nil : 2)
                        Text("\(date) · \(ByteCountFormatter.string(fromByteCount: project.size, countStyle: .file))")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("打开工程")
            HStack(spacing: 4) {
                ShareLink(item: project.url) {
                    Label("分享", systemImage: "square.and.arrow.up")
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("分享 \(project.title) 的 JSON，\(date)")
                .accessibilityHint("可能含原文件名，不含视频")
                deleteButton(project)
                    .accessibilityLabel("删除 \(project.title)，\(date)")
            }
            .labelStyle(.iconOnly)
            .buttonStyle(.borderless)
        }
    }

    private func deleteButton(_ project: SavedProject) -> some View {
        Button(role: .destructive) {
            pendingDeletion = project
        } label: {
            Label("删除", systemImage: "trash")
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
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
