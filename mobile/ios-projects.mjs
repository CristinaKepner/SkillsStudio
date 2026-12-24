// Only the bundled iPhone editor opts in. Keep all native messages limited to
// two explicit user actions and serialise the validated 4D program, never a File.
export function connectProjects(host, { current, saved, replaceOK, open, toast }) {
  const bridge = host.webkit?.messageHandlers?.studio
  if (!bridge?.postMessage) return null
  let writing
  host.studioDidSave = ok => {
    if (!writing) return
    const { program, json } = writing
    writing = null
    if (current() !== program) return
    if (!ok) return toast('保存失败，请检查剩余空间后重试')
    if (JSON.stringify(program) === json) {
      saved()
      toast('已保存到「我的工程」')
    } else {
      toast('上一版已保存，新的调整尚未保存')
    }
  }
  host.studioOpenProject = json => {
    if (typeof json !== 'string' || writing) return false
    try {
      const project = JSON.parse(json)
      // The native sheet has closed. Ask only when actually replacing edits,
      // so sharing or deleting a different snapshot never blocks the library.
      if (!replaceOK()) return false
      open(project)
      return true
    } catch {
      toast('无法打开，请选择有效的场景工程')
      return false
    }
  }
  return {
    save() {
      if (writing) return toast('正在保存工程')
      const program = current()
      if (!program) return
      const json = JSON.stringify(program)
      writing = { program, json }
      try { bridge.postMessage({ action:'save', json }) }
      catch { host.studioDidSave(false) }
    },
    library() {
      if (writing) return toast('正在保存工程')
      try { bridge.postMessage({ action:'library' }) }
      catch { toast('无法打开本机工程') }
    },
  }
}
