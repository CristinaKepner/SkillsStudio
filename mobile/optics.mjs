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

let sequence=0
function glass(svg) {
  const id='glass-'+(++sequence)
  const gradient=add(add(svg,'defs',{}),'linearGradient',{id,x1:'8%',y1:'0%',x2:'84%',y2:'100%'})
  for (const [offset,color] of [['0%','#f4ffff'],['41%','#70e9ff'],['78%','#829dff'],['100%','#d3bbff']])
    add(gradient,'stop',{offset,'stop-color':color})
  return 'url(#'+id+')'
}
const marks={
  sun(svg){
    const rays=layer(svg,'rays')
    for(let i=0;i<8;i++)path(rays,'M20 3V7').setAttribute('transform','rotate('+45*i+' 20 20)')
    disc(svg,20,20,8.2,'opal').setAttribute('fill',glass(svg))
  },
  moon(svg){
    path(svg,'M18 4C10 18 22 28 35 22A15.6 15.6 0 1 1 18 4Z','opal').setAttribute('fill',glass(svg))
    path(svg,'M29 3Q29 10 35 10 29 10 29 17 29 10 23 10 29 10 29 3Z','core')
  },
  addVideo(svg){
    const faces=layer(svg,'portal')
    path(faces,'M15 2.7H9a6.3 6.3 0 0 0-6.3 6.3v6M25 2.7h6A6.3 6.3 0 0 1 37.3 9v6M2.7 25v6A6.3 6.3 0 0 0 9 37.3h6M37.3 25v6a6.3 6.3 0 0 1-6.3 6.3h-6','gate')
    path(svg,'M20 12v16M12 20h16','bridge')
  },
  spark(svg){
    path(svg,'M29 3v8m-4-4h8M7 26v7m-3-3.5h6','sparks')
    const petals=layer(svg,'bloom')
    path(petals,'M17 5C19 5 19 14 25 17C31 20 34 19 34 21S26 23 23 26S20 37 17 37 15 28 12 26 2 23 2 21 9 19 12 16 14 5 17 5Z','opal').setAttribute('fill',glass(svg))
    path(petals,'M17 6Q17 20 32 21Q17 22 17 36Q17 21 2 21Q17 20 17 6','facetLight')
  },
  cube(svg){
    const plane=layer(svg,'moduleCap')
    const silver=glass(svg)
    path(plane,'M4 12l16-9 16 9-16 9Z','opal').setAttribute('fill',silver)
    path(plane,'M4 12v16l16 9V21Z','sideLeft')
    path(plane,'M36 12v16l-16 9V21Z','sideRight')
    path(plane,'M4 12l16 9 16-9M20 21v16','ridge')
    path(plane,'M14 10l11 5v10l-11-5Z','inset')
  },
  folder(svg){
    path(svg,'M4 23V10Q4 6 9 6H16L21 11H31Q36 11 36 16V22')
    path(svg,'M4 29V18Q4 15 8 15H32Q36 15 36 18V29Q36 34 31 34H9Q4 34 4 29Z','pane').setAttribute('fill',glass(svg))
  },
  profile(svg){
    disc(svg,20,20,16.5)
    disc(svg,20,15,6,'pane').setAttribute('fill',glass(svg))
    path(svg,'M8.5 31Q9 24 20 24T31.5 31A16 16 0 0 1 8.5 31Z','pane').setAttribute('fill',glass(svg))
  },
  movie(svg){
    const fill=glass(svg)
    path(svg,'M4 15h32v14q0 6-6 6H10q-6 0-6-6Z','pane').setAttribute('fill',fill)
    path(svg,'M4 15 2 9q-.5-2 3-3L31 2q3-.4 3.5 2l1 5z','opal').setAttribute('fill',fill)
    path(svg,'M8 6l6 7m6-9 6 7')
    path(svg,'M17 20v10l9-5z','core')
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
