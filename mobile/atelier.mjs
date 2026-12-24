const { PI, sin, cos, hypot } = Math
const roll = a => [0, 0, sin(a / 2), cos(a / 2)]
const turn = (yaw, pitch = 0) => {
  const x = pitch / 2, y = yaw / 2
  return [cos(y)*sin(x), sin(y)*cos(x), -sin(y)*sin(x), cos(y)*cos(x)]
}
const camera = (t, position, target, fov) => ({ t, position, target, fov })

function shots() {
  // Level opening lens. At the arch, 1 metre spans 211 pixels on the reference.
  const wide = 2 * Math.atan(688 / 1290) * 180 / PI
  const arc = Array.from({ length: 9 }, (_, i) => {
    const a = .27 - i * .069
    return camera(4 + i/2, [.035 + 3.35*sin(a), 1.23-i*.023, 1.55+3.35*cos(a)],
      [.035, .97, 1.55], 53)
  })
  return [
    { id:'window', name:'拱窗全景 · 缓推', start:0, end:4, camera:[
      camera(0, [0,1.35,6.1], [0,1.35,0], wide),
      camera(4, [.05,1.29,5.74], [0,1.26,0], wide)
    ] },
    { id:'lounge', name:'橘椅与海 · 弧移', start:4, end:8, camera:arc },
    { id:'still', name:'花与书页 · 特写', start:8, end:12, camera:[
      camera(8, [-.12,1.01,2.98], [-.526,.49,1.66], 46),
      camera(12, [-.44,.765,2.71], [-.664,.525,1.65], 39)
    ] }
  ]
}

const nightSky = ['a28fba','9289b9','807fb5','6e78b0','5b70ac','4669a7','3362a0','235c9c',
  '175696','104f90','0b498a','094382','093d79','093770','0a3167','0a2b5d','0b2655','0b214e']
const nightSea = ['063459','093c65','104470','164977','20517d','315887','49679a']
const nightFinishes = new Map([
  ...nightSky.map((color,i) => ['晚霞 '+(i+1), {name:'夜空 '+(i+1),color:'#'+color}]),
  ...nightSea.map((color,i) => ['海面 '+(i+1), {color:'#'+color}]),
  ['夕阳光晕', {name:'月晕',color:'#adb7e6'}],
  ['落日', {name:'月亮',color:'#fffbe6'}],
  ['海岬', {color:'#485084'}],
  ['山城小屋', {color:'#9088ae'}],
  ['红瓦屋顶', {color:'#704769'}],
  ['小帆船 · 风帆', {color:'#c4d5ff'}],
  ['星光', {visible:true}],
  ['山城窗灯', {visible:true}],
  ['落地灯 · 柔光片', {color:'#fff0a9',unlit:true}],
  ['落地灯 · 罩裙', {color:'#ffb657'}]
])

export function setAtelierNight(scene, night) {
  if (scene?.id !== 'atelier' || !!scene.night === night) return
  for (const o of scene.objects) {
    if (!o.id?.startsWith('atelier-')) continue
    // Save only the finish fields we override, even across a JSON save/load.
    // Null represents an absent property (e.g. the diffuser's unlit flag).
    if (night) {
      const finish = o.name === '碎金波光'
        ? {name:'银色波光',color:o.color === '#fff1c4' ? '#edf6ff' : '#95bfe7'}
        : nightFinishes.get(o.name)
      if (!finish) continue
      o.daylight = Object.fromEntries(Object.keys(finish).map(k => [k,o[k] ?? null]))
      Object.assign(o,finish)
    } else if (o.daylight) {
      for (const k of ['name','color','visible','unlit']) {
        if (o.daylight[k] === null) delete o[k]
        else if (Object.hasOwn(o.daylight,k)) o[k] = o.daylight[k]
      }
      delete o.daylight
    }
  }
  if (night) scene.night = true
  else delete scene.night
}

export function atelierProgram() {
  const objects = []
  function part(kind, name, color, position, size, rotation) {
    objects.push({ id:'atelier-' + (objects.length+1), name, kind, color:'#'+color,
      position, size, shared:true, ...(rotation && { rotation }) })
  }
  const box = (name, ...args) => part('box', name, ...args)
  const oval = (name, ...args) => part('sphere', name, ...args)
  const tube = (name, ...args) => part('cylinder', name, ...args)
  function rod(name, color, a, b, diameter) {
    const [x,y,z] = b.map((v,i) => v-a[i])
    const length = hypot(x,y,z)
    // Rotate the cylinder's local Y axis onto the link.
    const q = [z,0,-x,length+y], norm = hypot(...q)
    tube(name, color, a.map((v,i) => (v+b[i])/2), [diameter,length,diameter],
      norm ? q.map(v => v/norm) : roll(PI))
  }

  const plaster = 'ffdfb5'
  box('砂岩地板','bf9f83',[0,-.075,1.56],[4.8,.15,4.76])
  box('黄麻地毯','d6a971',[0,.009,1.81],[3.48,.018,2.43])
  for (const side of [-1,1]) {
    for (let i=0;i<3;i++) {
      box('地毯织边',i===1?'f5d8a0':'a57247',[0,.019,1.81+side*(1.19-i*.025)],[3.48,.002,.013])
    }
    box('拱窗侧墙',plaster,[side*1.945,1.32,-.21],[.91,2.64,.42])
    box('拱肩',plaster,[side*2.14,3.73,-.21],[.52,2.18,.42])
  }
  // Tangent blocks make a smooth soffit. Infill starts within the masonry
  // so each arch joint remains closed from the oblique second camera too.
  for (let i=0;i<24;i++) {
    const a = PI*(i+.5)/24
    box('拱券石 '+(i+1),plaster,[1.69*cos(a),2.64+1.69*sin(a),-.208+i*.00024],
      [.25,.4,.423],roll(a-PI/2))
  }
  // Wider infill at the crown leaves room for night details under 240 parts.
  const edges = [0,.96,1.32,1.56,1.88]
  for (let i=1;i<edges.length;i++) {
    const a = edges[i-1], b = edges[i]
    const h = 2.64+Math.sqrt(Math.max(0,1.54**2-a*a))
    for (const side of [-1,1]) {
      box('拱顶墙砖',plaster,[side*(a+b)/2,(4.82+h)/2,-.21],[b-a,4.82-h,.42])
    }
  }

  const lights = objects.length
  for (const [x,y,d] of [[-.82,2.52,.017],[-.49,3.59,.023],[-.22,3.24,.012],
    [.31,3.98,.016],[.64,2.76,.022],[1.17,3.18,.014]]) {
    oval('星光',d>.018?'fffbe2':'c5d9ff',[x,y,-.78],[d,d,d])
  }
  for (let i=0;i<4;i++) {
    box('山城窗灯',i%2?'ffb352':'ffe194',[.75+i*.37,1.28+i*.135,-.602],[.037,.046,.008])
  }
  for (const piece of objects.slice(lights)) {
    piece.unlit = true
    piece.visible = false
  }

  // A shallow miniature seascape, with narrow horizontal bands of sunset colour.
  const backdrop = objects.length
  const sky = ['ffb46d','ffc77e','ffd493','ffdea6','ffe7ba','ffebca','ffebd5','f7e9dc',
    'ece7e1','e0e6e6','cfe3e9','bfe0ec','b2dcee','a6d9ef','9ad6ef','8cd1ec','7bcae9','72c5e9']
  sky.forEach((c,i) => box('晚霞 '+(i+1),c,[0,1.1+.205*(i+.5),-.82],[4.8,.205,.04]))
  oval('夕阳光晕','ffde85',[0,1.45,-.774],[.455,.455,.026])
  oval('落日','fffbd2',[0,1.45,-.738],[.274,.274,.034])
  const sea = ['007b8c','058297','09899e','228ba1','328ba5','518da8','7398b5']
  sea.forEach((c,i) => box('海面 '+(i+1),c,[0,(i+.5)*1.1/7,-.82],[4.8,1.1/7,.04]))
  for (let i=0;i<18;i++) {
    const y = .04+i*.06
    oval('碎金波光',i%3?'ffe197':'fff1c4',[.05*sin(i*4),y,-.776],
      [(.13+.36*(1-y))*(.78+.22*cos(i*3)),.018+.01*sin(i),.022])
  }
  // Painted sky, ocean and reflections carry their own light.
  for (const piece of objects.slice(backdrop)) piece.unlit = true
  for (let i=0;i<4;i++) {
    const x = .69+i*.37
    oval('海岬','b47a56',[x,1.08+i*.09,-.698],[.7,.32+i*.07,.15],roll(.26))
    box('山城小屋','ffddb0',[x+.08,1.265+i*.135,-.66],[.14,.13,.11])
    box('红瓦屋顶','c7592a',[x+.08,1.34+i*.135,-.66],[.16,.028,.13])
  }
  const boatStart = objects.length
  oval('小帆船 · 船身','6a4233',[-.49,1,-.738],[.254,.048,.061])
  rod('小帆船 · 桅杆','77442c',[-.48,1,-.738],[-.48,1.35,-.738],.009)
  for (let i=0;i<6;i++) {
    box('小帆船 · 风帆', 'ffebba',[-.495,1.053+i*.05,-.738],[.204-i*.034,.05,.013])
  }

  // Key the boat parts together. The room stays editable across every shot.
  for (const piece of objects.slice(boatStart)) {
    const [x,y,z] = piece.position
    delete piece.shared
    piece.keys = Array.from({ length:13 }, (_,t) => ({
      t, position:[x+.009*t,y+.008*sin(t*PI/2),z]
    }))
  }

  const folds = ['ba390e','ee5215','ff7931','de4511']
  for (let i=0;i<11;i++) {
    const u=i/10, z=.22+.065*cos(i*2.8)
    const foot=[-2.08+.55*u,.015,z], waist=[-2.04+.69*u,1.39,z+.12]
    const top=[-2.13+1.68*u,4.82,z]
    rod('橘帘 · 垂褶 '+(i+1),folds[i%4],foot,waist,.144)
    rod('橘帘 · 扇褶 '+(i+1),folds[i%4],waist,top,.215)
  }

  rod('帘边 · 流苏绳','eba044',[-1.49,1.33,.465],[-1.26,1.41,.452],.026)
  rod('帘边 · 吊绳','eba044',[-1.26,1.41,.452],[-1.275,1.19,.45],.012)
  oval('帘边 · 流苏','ffb537',[-1.275,1.15,.45],[.042,.1,.043])

  const walnut='824221', oak='ac602e', brass='b77a38'
  tube('圆茶几 · 胡桃木桌面',walnut,[-.51,.272,1.67],[.9,.04,.9])
  tube('圆茶几 · 木皮',oak,[-.51,.296,1.67],[.897,.008,.897])
  for (let i=0;i<3;i++) {
    const a = 2*PI*i/3
    box('圆茶几 · 榫脚',walnut,[-.51+.31*sin(a),.135,1.67+.31*cos(a)],[.052,.234,.123],turn(a))
  }
  for (const side of [-1,1]) {
    const p = [-.287+side*.083,.308,1.69-side*.033]
    box('随笔集 · 书封','813929',p,[.18,.016,.234],turn(.38))
    box('随笔集 · 书页','fff0d6',[p[0],.324,p[2]],[.174,.016,.226],turn(.38))
    for (let i=0;i<5;i++) {
      box('随笔集 · 字行','a08770',[p[0]+(i-2)*.007,.333,p[2]+(i-2)*.017],[.115,.001,.003],turn(.38))
    }
  }
  const blue='153b89'
  tube('花器 · 圈足',blue,[-.67,.31,1.66],[.104,.02,.104])
  oval('花器 · 钴蓝釉',blue,[-.67,.398,1.66],[.166,.206,.166])
  tube('花器 · 瓶颈','204599',[-.67,.506,1.66],[.075,.075,.075])
  tube('花器 · 金沿',brass,[-.67,.548,1.66],[.09,.01,.09])
  tube('花器 · 金线',brass,[-.67,.52,1.66],[.076,.004,.076])
  tube('花器 · 底金线',brass,[-.67,.314,1.66],[.106,.004,.106])
  for (let i=0;i<7;i++) {
    const x = -.67+(i-3)*.04, y = .655+.055*cos(i*2)+.044*sin(i*.52), z=1.66+.061*sin(i*4)
    rod('花枝','476831',[-.67,.542,1.66],[x,y,z],.006)
    oval('花叶','5c8437',[(x-.67)/2+.017,(y+.542)/2,(z+1.66)/2],[.026,.077,.016],roll(i%2?.9:-.9))
    for (let j=-1;j<=1;j++) {
      oval('金盏花瓣', ['ff6b11','ffae1d','f4420c'][(i+j+1)%3],
        [x+j*.018,y+.017,z+(j===0?.014:0)],[.036,.068,.039],roll(-j*.73))
    }
  }

  // The chair faces the sea. All timber joints use the same local frame.
  const yaw=.84
  const chair = (x,y,z) => [.534+x*cos(yaw)+z*sin(yaw),y,1.62-x*sin(yaw)+z*cos(yaw)]
  box('躺椅 · 座框',walnut,chair(0,.244,0),[.68,.05,.62],turn(yaw,.08))
  box('躺椅 · 橘色坐垫','ff7118',chair(0,.329,-.022),[.65,.133,.651],turn(yaw,.08))
  box('躺椅 · 斜靠背','ee540d',chair(0,.57,.353),[.65,.62,.111],turn(yaw,.29))
  rod('躺椅 · 靠背滚边','ff8632',chair(-.323,.861,.44),chair(.323,.861,.44),.057)
  rod('躺椅 · 座垫滚边','ff812a',chair(-.323,.356,-.33),chair(.323,.356,-.33),.104)
  for (const s of [-1,1]) {
    const x = s*.351
    rod('躺椅 · 前脚',walnut,chair(x,.023,-.391),chair(x,.505,-.241),.043)
    rod('躺椅 · 后脚',walnut,chair(x,.023,.383),chair(x,.505,.232),.043)
    rod('躺椅 · 横撑',oak,chair(x,.188,-.34),chair(x,.188,.334),.039)
    oval('躺椅 · 扶手',oak,chair(x,.511,0),[.081,.048,.702],turn(yaw,-.025))
    for (const z of [-.28,.28]) oval('躺椅 · 铜钉',brass,chair(x+s*.02,.379,z),[.013,.022,.022],turn(yaw))
  }

  const bronze='795532'
  tube('落地灯 · 底盘',bronze,[1.39,.038,.98],[.31,.04,.31])
  rod('落地灯 · 立柱',bronze,[1.39,.058,.98],[1.39,1.21,.98],.026)
  const bend = a => [.81+.58*cos(a),1.21+.735*sin(a),.98+.40*(1-cos(a))]
  for (let i=0;i<13;i++) {
    rod('落地灯 · 弧杆 '+(i+1),bronze,bend(i*.15),bend((i+1)*.15),.014)
  }
  const [lx,ly,lz]=bend(1.95)
  tube('落地灯 · 灯头',bronze,[lx,ly-.024,lz],[.059,.057,.059])
  oval('落地灯 · 黄铜灯罩','e3a04c',[lx,ly-.139,lz],[.392,.212,.392])
  tube('落地灯 · 罩裙','e3a04c',[lx,ly-.193,lz],[.392,.096,.392])
  tube('落地灯 · 柔光片','fff3c0',[lx,ly-.2455,lz],[.383,.009,.383])

  return {
    version:1, title:'日落画室', width:720, height:1280, duration:12, fps:24,
    provenance:{mode:'example',description:'海边画室 · 原创竖屏布景与三段运镜'},
    scenes:[{id:'atelier',name:'海边画室',objects,shots:shots()}]
  }
}
