// Small optical instruments, drawn in a 40 pt square. The same paths work
// on the compact toolbar and at the larger touch targets on the viewfinder.
const ns='http://www.w3.org/2000/svg'
function add(parent,type,attributes){
  const el=document.createElementNS(ns,type)
  for(const [key,value] of Object.entries(attributes))el.setAttribute(key,value)
  parent.append(el)
  return el
}
const path=(el,d,c='')=>add(el,'path',{d,class:c})
const disc=(el,cx,cy,r,c='')=>add(el,'circle',{cx,cy,r,class:c})
const layer=(el,c)=>add(el,'g',{class:c})

const marks={
  addVideo(svg){
    const ticks=layer(svg,'ruler')
    for(let i=0;i<60;i++){
      const tick=path(ticks,'M20 1.1V'+(i%5===0?'2.65':'1.85'),i%5===0?'major':'minor')
      tick.setAttribute('transform','rotate('+i*6+' 20 20)')
    }
    const blades=layer(svg,'iris')
    for(let i=0;i<8;i++){
      const leaf=path(blades,'M11.1 5.84A16.65 16.65 0 0 1 23.4 3.7L15.3 11.8H7.8Z','shutter')
      leaf.setAttribute('transform','rotate('+i*45+' 20 20)')
    }
    disc(svg,20,20,10.2,'lens')
    path(svg,'M20 14.6v10.8M14.6 20h10.8','plus')
    disc(svg,20,1.85,.85,'pilot')
  },
  spark(svg){
    const orbit=layer(svg,'gyro')
    for(const angle of [-36,36]){
      add(orbit,'ellipse',{cx:20,cy:20,rx:18,ry:8.3,transform:'rotate('+angle+' 20 20)',class:angle<0?'orbitHot':'orbitCool'})
    }
    disc(orbit,33.6,10.4,2.25,'pilot')
    disc(orbit,6.2,29.5,1.65,'core')
    path(svg,'M20 10.3C21.3 17 23 18.6 29.7 20 23 21.4 21.3 23 20 29.7 18.7 23 17 21.4 10.3 20 17 18.6 18.7 17 20 10.3Z','star')
  },
  cube(svg){
    path(svg,'M4 12V7l6-3m20 0 6 3v5M4 28v5l6 3m20 0 6-3v-5','bracket')
    const base=layer(svg,'moduleBase')
    path(base,'M7 20l13 7 13-7v7l-13 7-13-7Z','facet')
    path(base,'M20 27v7M7 20l4-2m18 0 4 2')
    const cap=layer(svg,'moduleCap')
    path(cap,'M7 13l13-7 13 7-13 7Z','roof')
    path(cap,'M7 13v5l13 7 13-7v-5M20 20v5')
    disc(svg,36,7,1.55,'pilot')
  },
  folder(svg){
    path(svg,'M4 28V9l3-3h10l5 5h11l3 3v16l-3 3H7l-3-3Z','facet')
    path(svg,'M4 18h12l4-3h16M24 27h6','bracket')
    path(svg,'M10 11h4')
  },
  profile(svg){
    path(svg,'M5 14V9l4-4h5m12 0h5l4 4v5M5 26v5l4 4h5m12 0h5l4-4v-5')
    disc(svg,20,15,5.6,'facet')
    path(svg,'M10.5 30c.5-9 18.5-9 19 0','avatar')
    disc(svg,35,9,2,'pilot')
  },
  camera(svg){
    path(svg,'M4 13l4-4h16l3 3v16l-3 3H8l-4-4ZM27 17l9-5v16l-9-5')
    disc(svg,15,20,5.2,'facet')
    disc(svg,15,20,1.5,'pilot')
  },
  xReplay(svg){
    path(svg,'M11 11a13 13 0 1 1-4 14M11 4v8h8')
    path(svg,'M18 15.7v9l7-4.5Z','core')
  },
  xGuides(svg){
    path(svg,'M3 12V7l4-4h5m16 0h5l4 4v5M3 28v5l4 4h5m16 0h5l4-4v-5')
    disc(svg,20,20,10)
    path(svg,'M20 6v6m0 16v6M6 20h6m16 0h6','bracket')
    disc(svg,20,20,2.8,'pilot')
  },
  layers(svg){
    path(svg,'M4 13l16-9 16 9-16 9Z','roof')
    path(svg,'M4 20l16 9 16-9M4 27l16 9 16-9')
  },
}
export function optics(node,name) {
  if(!Object.hasOwn(marks,name))return false
  const svg=document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox','0 0 40 40')
  svg.setAttribute('aria-hidden','true')
  svg.setAttribute('class','optic optic-'+name)
  marks[name](svg)
  node.querySelector('svg')?.remove()
  node.prepend(svg)
  return true
}
