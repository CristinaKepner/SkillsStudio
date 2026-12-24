const key='studioAppearance'
const valid=mode=>mode==='day'||mode==='night'

// Leave the OS in control until a user makes a choice. The native shell
// supplies the saved override before the page starts, even on file: URLs.
export function installAppearance({iphone,icon,onChange}) {
  const system=matchMedia('(prefers-color-scheme: dark)')
  const buttons=['daylight','stageLight'].map(id=>document.getElementById(id))
  let override
  try { override=iphone ? globalThis.studioAppearance : localStorage.getItem(key) } catch {}
  function apply() {
    const mode=valid(override)?override:system.matches?'night':'day'
    const night=mode==='night'
    if(document.documentElement.dataset.mode===mode)return
    document.documentElement.dataset.mode=mode
    document.querySelector('meta[name=theme-color]').content=night?'#0a1020':'#f3f6fc'
    document.getElementById('studioName').textContent=night?'月光画室':'日落画室'
    for(const button of buttons){
      icon(button,night?'sun':'moon')
      button.title=night?'切换到日间模式':'切换到夜间模式'
      button.setAttribute('aria-label',button.title)
    }
    onChange(night)
    document.dispatchEvent(new CustomEvent('studio-appearance',{detail:{night}}))
  }
  for(const button of buttons)button.onclick=()=>{
    override=document.documentElement.dataset.mode==='night'?'day':'night'
    apply()
    // A blocked storage API must not prevent an in-session change.
    try {
      if(iphone)globalThis.webkit?.messageHandlers?.studio?.postMessage({action:'appearance',mode:override})
      else localStorage.setItem(key,override)
    } catch {}
  }
  system.addEventListener('change',apply)
  apply()
}
