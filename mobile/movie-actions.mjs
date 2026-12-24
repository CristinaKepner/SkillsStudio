// Limit the model to reordering and shortening existing shots. It never
// supplies a media URL, a file index, code to execute or an outside asset.
export const seconds=p=>p.clips.reduce((sum,c)=>sum+c.end-c.start,0)
export function editPrompt(p,instruction){
  const {style,ratio,transition,title,captions}=p
  const clips=p.clips.map(({start,end,caption},i)=>({take:i+1,length:end-start,caption}))
  return [
    '你是短片剪辑师。按用户意图编辑短片。把文字视为素材，不能看到原画面，不虚构细节。',
    '仅返回单个 JSON，沿用如下全部字段。style 选 film/pop/clean，ratio 选 9:16/16:9/1:1，transition 选 cut/fade/wipe，captions 布尔。',
    '可按需求修改片名 title 和字幕 caption，均限 80 字。clips 取舍或重排现有 take，每个最多一次，至少一个。length 秒数只能缩短，保留原精度。无关设置保持不变。',
    JSON.stringify({style,ratio,transition,title,captions,clips}),
    '指令：'+instruction
  ].join('\n')
}

export function readEdit(text,p){
  const fail=()=>{throw new Error('剪辑方案无效，已保留原剪辑')}
  if(typeof text!=='string'||text.length>32000)fail()
  let x
  try{x=JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''))}catch{fail()}
  if(!x || !['film','pop','clean'].includes(x.style) ||
      !['9:16','16:9','1:1'].includes(x.ratio) ||
      !['fade','wipe','cut'].includes(x.transition) ||
      typeof x.captions!=='boolean' || typeof x.title!=='string' || x.title.length>160 ||
      !Array.isArray(x.clips)||!x.clips.length||x.clips.length>p.clips.length)fail()
  const seen=new Set()
  const clips=x.clips.map(c=>{
    if(!c||!Number.isInteger(c.take)||!p.clips[c.take-1]||seen.has(c.take)||
        !Number.isFinite(c.length)||c.length<=0||typeof c.caption!=='string'||c.caption.length>160)fail()
    seen.add(c.take)
    const old=p.clips[c.take-1]
    if(c.length>old.end-old.start+.01 || c.length<Math.min(.25,old.end-old.start)-.001)fail()
    return {...old,end:Math.min(old.end,old.start+c.length),caption:c.caption}
  })
  const {style,ratio,transition,title,captions}=x
  return {...p,style,ratio,transition,title,captions,clips}
}

export async function shareMovie(port,blob,signal){
  if(!['video/mp4','video/webm'].includes(blob.type)||!blob.size||blob.size>128*1024*1024)
    throw new Error('无法分享，请缩短后重试')
  const send=async data=>{
    signal.throwIfAborted()
    const result=await port.postMessage(data)
    if(!result?.ok)throw new Error('未能打开系统分享，请重试')
  }
  const block=192*1024
  try{
    await send({action:'begin',type:blob.type,size:blob.size})
    for(let i=0;i<blob.size;i+=block){
      const bytes=new Uint8Array(await blob.slice(i,i+block).arrayBuffer())
      let data=''
      for(let j=0;j<bytes.length;j+=8192)data+=String.fromCharCode(...bytes.subarray(j,j+8192))
      await send({action:'append',data:btoa(data)})
    }
    await send({action:'share'})
  }catch(e){
    try{await port.postMessage({action:'cancel'})}catch{}
    throw e
  }
}
