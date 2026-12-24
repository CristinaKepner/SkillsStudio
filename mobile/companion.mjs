import { brief, planPrompt, readPlan } from './story-model.mjs'

function bridge() {
  return globalThis.webkit?.messageHandlers?.studioGPT
}

async function native(action,extra={}) {
  const port=bridge()
  if(!port) throw new Error('请用新版 iPhone 工程连接 ChatGPT。')
  try {
    const result=await port.postMessage({action,...extra})
    if(!result?.ok) throw new Error(result?.error||'连接失败，请稍后重试。')
    return result
  } catch(e) {
    throw new Error(e?.message||'连接失败，请稍后重试。')
  }
}

const symbols = {
  account:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM15.5 9a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM5 19c2-6 12-6 14 0',
  close:'M5 5l14 14M19 5 5 19',
  check:'M4 12l5 5L20 6',
  usage:'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
  logout:'M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5m6-14 5 5-5 5M9 12h12',
  copy:'M10 8h9q2 0 2 2v10q0 2-2 2h-9q-2 0-2-2V10q0-2 2-2ZM4 16q-1 0-1-2V4q0-2 2-2h9q2 0 2 2',
  external:'M13 4h7v7M20 4 10 14M9 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-4',
  read:'M12 2v13m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
}

function icon(node,name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  const path=document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d',symbols[name])
  svg.append(path)
  node.prepend(svg)
}

const sheetStyle = `
  dialog.companion {
    --accent:#a9ceff;
    position:fixed;inset:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    margin:auto;width:min(390px,92vw);max-width:calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right));
    max-height:calc(100dvh - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    overflow:auto;overscroll-behavior:contain;padding:clamp(14px,4vw,20px);
    border:1px solid #ffffff22;border-radius:24px;background:#191b21;color:#fcfbf7;
    font:inherit;font-size:1.14rem;line-height:1.45;text-align:left;overflow-wrap:anywhere;
  }
  @supports(font:-apple-system-body) { dialog.companion {font:-apple-system-body;line-height:1.45} }
  .companion .heading {display:flex;gap:8px;align-items:center;margin:-6px -6px 6px 0}
  .companion h2 {flex:1;min-width:0;font-size:1.22em;letter-spacing:normal;white-space:normal;overflow:visible}
  .companion svg {width:1.25em;height:1.25em}
  .companion .heading>svg {color:var(--accent);width:1.5em;height:1.5em}
  .companion p {margin:0 0 12px;font-size:.94em;line-height:1.5;color:#c4c6cd}
  .companion [role=status] {color:inherit;font-weight:550}
  .companion [role=status]:empty {margin:0}
  .companion :is(button,a) {
    display:flex;align-items:center;justify-content:center;gap:8px;min-width:44px;min-height:44px;
    width:100%;margin-top:8px;padding:10px;border-radius:14px;font:inherit;font-weight:550;
    text-align:center;white-space:normal;text-decoration:none;background:#2c2f36;color:inherit;
  }
  .companion .close {margin:0;width:44px;flex:none;background:none;padding:0}
  .companion .close svg {box-sizing:content-box;border-radius:50%;padding:7px;width:16px;height:16px;background:#2c2f36}
  .companion .login {background:#fcfbf7;color:#111216}
  .companion .read {background:#fcfbf7;color:#111216}
  .companion .logout {color:#ff9996}
  .companion :is(a,.usage) {color:var(--accent);background:none}
  .companion textarea {
    display:block;width:100%;min-height:76px;resize:vertical;border:1px solid #ffffff2f;
    background:#101116;color:inherit;padding:10px;border-radius:12px;font:inherit;font-size:max(16px,1em);
    user-select:text;-webkit-user-select:text;touch-action:auto;
  }
  .companion textarea::placeholder {color:#a9acb5}
  :root[data-mode=day] dialog.companion {color:#142039;--accent:#374fbe}
  :root[data-mode=day] .companion :is(button:not(.close),.close svg,textarea) {background:#e1e9f7}
  :root[data-mode=day] .companion .logout {color:#ae2826}
  :root[data-mode=day] .companion textarea::placeholder {color:#54627b}
  .companion :focus-visible {outline:2px solid var(--accent);outline-offset:1px}
`

// The hosted editor only allows same-origin stylesheets. Keep the dialog
// rules local to this module without adding an inline <style> or changing CSP.
let styles
function installStyles() {
  if(styles) return
  if('adoptedStyleSheets' in document) {
    styles=new CSSStyleSheet()
    styles.replaceSync(sheetStyle)
    document.adoptedStyleSheets=[...document.adoptedStyleSheets,styles]
  } else {
    // Safari 16.0–16.3 uses the editor's existing stylesheet.
    styles=document.styleSheets[0]
    styles.insertRule('@media all {'+sheetStyle+'}',styles.cssRules.length)
  }
}

function sheet(title,symbol,{cancel=false}={}) {
  installStyles()
  const dialog=document.createElement('dialog')
  dialog.className='companion'
  dialog.setAttribute('aria-label',title)
  const add=(tag,label,parent=dialog)=>{
    const el=document.createElement(tag)
    el.textContent=label
    parent.append(el)
    return el
  }
  const button=(label,act,name,parent)=>{
    const b=add('button',label,parent)
    if(name) icon(b,name)
    b.onclick=act
    return b
  }
  const heading=add('div','')
  heading.className='heading'
  icon(heading,symbol)
  add('h2',title,heading)
  const close=button('',()=>dialog.close(),cancel?'close':'check',heading)
  close.className='close'
  close.setAttribute('aria-label',cancel?'取消':'完成')
  document.body.append(dialog)
  const closed=new Promise(resolve=>dialog.onclose=()=>{dialog.remove();resolve()})
  dialog.showModal()
  return {dialog,add,button,close,closed}
}

export async function openConnection() {
  const {dialog,add,button,close,closed}=sheet(bridge()?'连接 ChatGPT':'使用 ChatGPT','account')
  if (!bridge()) {
    add('p','网页不连接账号。点 GPT 规划，复制要求到 ChatGPT，再粘贴 JSON 方案。')
    return closed
  }
  add('p','在系统浏览器授权。GPT‑6.3 Astra 需账号支持，消耗套餐额度或点数。每次发送前都会确认。')
  const accountName=add('p','')
  accountName.setAttribute('role','status')
  const status=add('p','')
  status.setAttribute('role','status')
  const profiles=add('div','')
  const login=button('Continue with ChatGPT',()=>refresh('login'))
  login.className='login'
  login.lang='en'
  const manage=button('管理用量',()=>native('usage').catch(e=>status.textContent=e.message),'usage')
  manage.className='usage'
  let busy=false
  dialog.oncancel=e=>{if(busy)e.preventDefault()}

  function showAccounts(result) {
    profiles.replaceChildren()
    const account=result.accounts.find(a=>a.active==='1')
    accountName.textContent=account?'已连接 · '+account.label:''
    status.textContent=result.message || (account?'':'未连接')
    if(account) {
      const logout=button('退出并撤销授权',()=>{
        if(confirm('退出 '+account.label+'？\n\n将清除本机登录状态，保留账号标签，并尝试撤销授权。')) refresh('logout',account.id)
      },'logout',profiles)
      logout.className='logout'
    }
    for(const a of result.accounts) {
      if(a.active!=='1') button('登录 '+a.label,()=>refresh('login',a.id),'account',profiles)
    }
  }

  async function refresh(action,id='') {
    if(busy)return
    busy=true
    for(const el of dialog.querySelectorAll('button')) el.disabled=true
    status.textContent=action==='login'?'请在系统浏览器登录…':action==='logout'?'正在退出…':'正在检查账号…'
    try{
      const result=await native(action,{id})
      if(dialog.open) showAccounts(result)
    } catch(e) {
      // A failed authorization can still leave a profile available for re-login.
      if(action==='login') await native('accounts').then(showAccounts).catch(()=>{})
      status.textContent=e.message
    } finally {
      busy=false
      for(const el of dialog.querySelectorAll('button')) el.disabled=false
      dialog.scrollTop=0
      close.focus({preventScroll:true})
    }
  }
  await refresh('accounts')
  return closed
}

// Static deployments never collect ChatGPT logins. Let the owner carry a prompt across explicitly.
async function carry(prompt,signal) {
  const {dialog,button,add,closed}=sheet('导入拍摄方案','read',{cancel:true})
  add('p','复制要求发给 GPT‑6.3 Astra，再粘贴完整 JSON。仅含文字和机位摘要，网页无法验证模型。')
  const text=add('textarea',prompt)
  text.readOnly=true
  text.setAttribute('aria-label','拍摄要求')
  const copy=button('复制拍摄要求',async()=>{
    try {
      await navigator.clipboard.writeText(prompt)
      copy.textContent='已复制'
      icon(copy,'check')
    } catch {
      text.focus()
      text.select()
      copy.textContent='请手动复制选中文字'
      icon(copy,'copy')
    }
  },'copy')
  copy.setAttribute('aria-live','polite')
  const link=add('a','打开 ChatGPT')
  icon(link,'external')
  link.href='https://chatgpt.com/';link.target='_blank';link.rel='noopener noreferrer'
  link.setAttribute('aria-label','打开 ChatGPT，新窗口')
  const box=add('textarea','')
  box.placeholder='粘贴 ChatGPT 的 JSON 答复'
  box.setAttribute('aria-label',box.placeholder)
  const stop=()=>dialog.close()
  button('读取拍摄方案',()=>dialog.close('read'),'read').className='read'
  signal?.addEventListener('abort',stop,{once:true})
  await closed
  signal?.removeEventListener('abort',stop)
  if(dialog.returnValue!=='read')throw new DOMException('取消','AbortError')
  return box.value
}

export async function askGPT(program,plan,{signal}={}) {
  const context=brief(program,plan),prompt=planPrompt(context)
  signal?.throwIfAborted()
  if(!bridge()){
    const raw=await carry(prompt,signal)
    signal?.throwIfAborted()
    return {...readPlan(raw,program,plan),source:'imported'}
  }
  let state=await native('accounts')
  if (!state.accounts.some(a=>a.active==='1')){
    await openConnection()
    state=await native('accounts')
  }
  signal?.throwIfAborted()
  const active=state.accounts.find(a=>a.active==='1')
  if(!active)throw new DOMException('取消','AbortError')
  const fields=['「'+context.goal+'」']
  if(context.note) fields.push('下方文字要求')
  if(context.shots.length) fields.push(context.shots.length+' 个镜头的编号、场次序号、时长、视场角、投影类型和机位位移量')
  const consent=[
    '使用 '+active.label+' 的 ChatGPT 套餐，请 GPT‑6.3 Astra 规划？',
    '将向 OpenAI 发送'+fields.join('、')+'。不发送画面、声音、文件名或工程。发送后无法撤回。',
    context.note,
  ].filter(Boolean).join('\n\n')
  if(!confirm(consent))throw new DOMException('取消','AbortError')
  const id=crypto.randomUUID()
  const cancel=()=>native('cancel',{id}).catch(()=>{})
  signal?.addEventListener('abort',cancel,{once:true})
  try {
    const {text}=await native('plan',{id,prompt,account:active.id})
    signal?.throwIfAborted()
    return readPlan(text,program,plan)
  } finally {
    signal?.removeEventListener('abort',cancel)
  }
}

export async function askEditor(project,instruction,signal){
  const { editPrompt, readEdit }=await import('./movie-actions.mjs')
  let state=await native('accounts')
  if(!state.accounts.some(a=>a.active==='1')){
    await openConnection()
    state=await native('accounts')
  }
  signal.throwIfAborted()
  const active=state.accounts.find(a=>a.active==='1')
  if(!active || !confirm('使用 '+active.label+' 的 GPT‑6.3 Astra 剪辑？\n\n将向 OpenAI 发送片名、字幕、片段顺序和时长、版式与下列要求。不会发送视频、声音或文件名。发送后无法撤回。\n\n'+instruction))
    throw new DOMException('取消','AbortError')
  const id=crypto.randomUUID()
  const cancel=()=>native('cancel',{id}).catch(()=>{})
  signal.addEventListener('abort',cancel,{once:true})
  try{
    const prompt=editPrompt(project,instruction)
    const {text}=await native('plan',{id,prompt,account:active.id})
    signal.throwIfAborted()
    return readEdit(text,project)
  }finally{signal.removeEventListener('abort',cancel)}
}
