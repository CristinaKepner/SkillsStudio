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

function sheet(title) {
  const dialog=document.createElement('dialog')
  dialog.style.cssText='position:fixed;inset:0;box-sizing:border-box;margin:auto;padding:20px;width:min(92vw,380px);height:fit-content;max-height:86dvh;overflow:auto;overscroll-behavior:contain;border:1px solid #484848;border-radius:22px;background:#1d1f21;color:white;text-align:left;box-shadow:0 14px 60px #000a'
  const add=(tag,label,style='')=>{
    const el=document.createElement(tag)
    el.textContent=label
    el.style.cssText=style
    dialog.append(el)
    return el
  }
  const paragraph=label=>add('p',label,'font-size:14px;line-height:1.6;color:#d2d4d9;margin:10px 0;overflow-wrap:anywhere')
  const button=(label,act,primary=false)=>{
    const b=add('button',label,'display:block;width:100%;margin:10px 0 0;padding:10px;min-height:44px;height:auto;font-size:15px;line-height:1.4;border-radius:14px;white-space:normal;overflow-wrap:anywhere;'+(primary?'background:#fff;color:#121212':'background:#33363b;color:white'))
    b.onclick=act
    return b
  }
  add('h2',title,'font-size:20px;line-height:1.5;margin:0;font-weight:650')
  document.body.append(dialog)
  const closed=new Promise(resolve=>dialog.onclose=()=>{dialog.remove();resolve()})
  dialog.showModal()
  return {dialog,add,paragraph,button,closed}
}

export async function openConnection() {
  const {dialog,paragraph,button,closed}=sheet('连接 ChatGPT')
  if (!bridge()) {
    paragraph('点「用 GPT 6.3 Astra 规划」复制拍摄要求，在 ChatGPT 里生成后粘贴方案。iPhone 本机构建支持通过系统浏览器登录，模型取决于账号权限。')
    button('知道了',()=>dialog.close())
    return closed
  }
  const intro=paragraph('登录后可用 GPT‑6.3 Astra 规划机位。需要账号支持此模型，使用量计入你的 ChatGPT 套餐或点数。')
  const status=paragraph('正在检查本机账号…')
  status.setAttribute('role','status')
  const controls=[]
  let busy=false
  dialog.oncancel=e=>{if(busy)e.preventDefault()}
  const manage=button('管理用量',()=>native('usage').catch(e=>status.textContent=e.message))
  const done=button('完成',()=>dialog.close())
  const refresh=async(action,id)=>{
    if(busy)return
    busy=true
    for (const el of [...controls,manage,done]) el.disabled=true
    status.textContent=action==='login'?'请在系统浏览器完成登录…':'正在检查账号…'
    try{
      const result=await native(action,{id:id||''})
      if(!dialog.open)return
      for(const control of controls.splice(0)) control.remove()
      const account=result.accounts.find(a=>a.active==='1')
      status.textContent=(account?'当前使用 ChatGPT 套餐 · '+account.label:'尚未连接。也可以继续使用本机方案。')+(result.message?' '+result.message:'')
      if(result.welcome) intro.textContent='已启用 ChatGPT 套餐。每次使用前都会确认发送内容，可在「管理用量」中查看和调整额度。'
      for(const a of result.accounts) {
        const active=a.active==='1'
        controls.push(button(active?'退出 '+a.label:'继续使用 '+a.label,()=>refresh(active?'logout':'login',a.id)))
      }
      controls.push(button('Continue with ChatGPT',()=>refresh('login'),true))
      if (result.accounts.length) controls.push(paragraph('如要添加其他账号，请选择 Continue with ChatGPT。'))
    } catch(e) {
      if(action==='login') await native('accounts').then(result=>{
        for(const a of result.accounts.filter(a=>a.active!=='1'&&!controls.some(c=>c.textContent.endsWith(a.label)))) {
          controls.push(button('继续使用 '+a.label,()=>refresh('login',a.id)))
        }
      }).catch(()=>{})
      status.textContent=e.message
    } finally {
      busy=false
      dialog.append(manage,done)
      for (const el of [...controls,manage,done]) el.disabled=false
    }
  }
  await refresh('accounts')
  return closed
}

// Static deployments never collect ChatGPT logins. Let the owner carry a prompt across explicitly.
async function carry(prompt,signal) {
  const {dialog,paragraph,button,add,closed}=sheet('带回 ChatGPT 拍摄方案')
  paragraph('复制下方文字，在 ChatGPT 中选择 GPT‑6.3 Astra，发送后把完整 JSON 答复粘回。这里只有文字和机位摘要，网页无法验证你使用的模型。')
  const style='box-sizing:border-box;width:100%;min-height:78px;background:#121416;color:white;padding:10px;border-radius:10px;font-size:16px;user-select:text;-webkit-user-select:text;touch-action:auto'
  const text=add('textarea',prompt,style)
  text.readOnly=true
  text.setAttribute('aria-label','拍摄要求')
  const copy=button('复制拍摄要求',async()=>{
    try {await navigator.clipboard.writeText(prompt);copy.textContent='已复制'}
    catch {text.focus();text.select();copy.textContent='请长按选中文字复制'}
  })
  const link=add('a','打开 ChatGPT','display:block;padding:14px 0;color:#ffbf88;')
  link.href='https://chatgpt.com/';link.target='_blank';link.rel='noopener noreferrer'
  const box=add('textarea','',style)
  box.placeholder='粘贴 ChatGPT 的 JSON 答复'
  const stop=()=>dialog.close()
  button('读取拍摄方案',()=>dialog.close('read'),true)
  button('取消',stop)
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
  if(!confirm('使用 '+active.label+' 的 ChatGPT 套餐，请 GPT‑6.3 Astra 规划？\n\n发送给 OpenAI 的内容包括「'+context.goal+'」、文字要求和 '+context.shots.length+' 个镜头的编号、时长、场次序号及机位摘要。不会发送画面、声音、文件名或工程。\n\n'+context.note))throw new DOMException('取消','AbortError')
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
