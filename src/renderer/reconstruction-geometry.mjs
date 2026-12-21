import * as THREE from '../../node_modules/three/build/three.module.js'
import { editablePose } from './reconstruction-model.mjs'

const sides = [-1, 1]
const up = new THREE.Vector3(0, 1, 0)
const vector = xyz => new THREE.Vector3(...xyz)
const angles = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'))

// Two facets per quarter round, with a broad flat centre on each face.
function softBox() {
  const g = new THREE.BoxGeometry(1, 1, 1, 5, 5, 5)
  const { position, normal } = g.attributes
  const p = new THREE.Vector3(), core = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    core.copy(p).clampScalar(-.1, .1)
    p.sub(core).normalize()
    normal.setXYZ(i, p.x, p.y, p.z)
    p.multiplyScalar(.13).addScaledVector(core, 3.7)
    position.setXYZ(i, p.x, p.y, p.z)
  }
  return g
}

// Horizontal elliptical sections from bottom to top, with a variable centre
// of depth. This keeps the jaw and chest contours continuous in profile.
function contour(rows) {
  const positions = [], faces = [], count = 24
  for (const [y, w, d, z] of rows) {
    const base = positions.length / 3
    for (let i = 0; i < count; i++) {
      const a = i * 2 * Math.PI / count
      positions.push(w * Math.sin(a), y, z + d * Math.cos(a))
      if (!base) continue
      const l = base + i, r = base + (i + 1) % count
      faces.push(l-count, r-count, l, r-count, r, l)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}

export function unitGeometries() {
  return {
    box: new THREE.BoxGeometry(), tube: new THREE.CylinderGeometry(.5,.5,1,24),
    ball: new THREE.SphereGeometry(.5,20,14), limb: new THREE.CylinderGeometry(.5,.345,1,16),
    soft: softBox(), cone: new THREE.CylinderGeometry(0,.5,1,12),
    head: contour([
      [-.5,0,0,.26], [-.47,.2,.18,.26], [-.32,.37,.32,.15], [-.12,.465,.42,.065],
      [.04,.5,.5,0], [.24,.48,.48,-.01], [.43,.32,.34,-.035], [.5,0,0,-.03]
    ]),
    torso: contour([
      [-.5,0,0,0], [-.46,.38,.395,0], [-.24,.36,.42,0], [.1,.425,.5,0],
      [.29,.5,.46,0], [.39,.47,.385,0], [.47,.23,.31,-.04], [.5,0,0,0]
    ])
  }
}

function builder() {
  const parts = []
  function add(type, centre, size, shade, rotation) {
    const matrix = new THREE.Matrix4().compose(centre, rotation, vector(size))
    parts.push({ type, matrix, shade })
  }
  function part(type, x,y,z, w,h,d, shade = 1, rx = 0, ry = 0, rz = 0) {
    add(type, new THREE.Vector3(x,y,z), [w,h,d], shade, angles(rx,ry,rz))
  }
  // The broad end of a tapered link terminates at b.
  function link(a, b, w, d, shade = 1, type = 'limb') {
    const delta = vector(b).sub(vector(a))
    const length = delta.length()
    const rotation = new THREE.Quaternion().setFromUnitVectors(up, delta.normalize())
    add(type, vector(a).lerp(vector(b), .5), [w,length,d], shade, rotation)
  }
  return { parts, part, link }
}

// Measure the actual surfaces once. Rotated ellipsoids and diagonal joints
// would otherwise leave gaps between the selection box and the silhouette.
function fit(parts, geometries) {
  const bounds = new THREE.Box3(), point = new THREE.Vector3()
  for (const { type, matrix } of parts) {
    const vertices = geometries[type].attributes.position
    for (let i = 0; i < vertices.count; i++) {
      bounds.expandByPoint(point.fromBufferAttribute(vertices, i).applyMatrix4(matrix))
    }
  }
  const size = bounds.getSize(new THREE.Vector3())
  const offset = bounds.getCenter(new THREE.Vector3()).negate()
  const normalize = new THREE.Matrix4().makeScale(1/size.x, 1/size.y, 1/size.z)
    .multiply(new THREE.Matrix4().makeTranslation(offset))
  for (const part of parts) part.matrix.premultiply(normalize)
  return parts
}

// Joint coordinates are in metres relative to the hip centre. Left and right
// use opposite arm/leg leads, with both feet supported for the seated poses.
const postures = {
  stand: { lean:0, legs:[[.47,.02,.87,-.01]], arms:[[.075,-.035,-.17,.02]] },
  walk: { lean:.07, legs:[[.43,.19,.8,.29],[.45,-.095,.825,-.29]],
    arms:[[.09,-.16,-.15,-.24],[.08,.09,-.11,.27]] },
  run: { lean:.32, legs:[[.21,.4,.61,.32],[.43,-.16,.55,-.54]],
    arms:[[.11,-.13,-.08,.055],[.175,.32,.36,.49]] },
  sit: { lean:.06, legs:[[.025,.435,.47,.46]], arms:[[.07,.015,.078,.29]] },
  crouch: { lean:.52, legs:[[-.09,.42,.29,.245]], arms:[[.21,.32,.015,.525]] },
  lie: { lean:0, legs:[[.47,.015,.87,0]], arms:[[.075,-.035,-.17,.05]] }
}

function person({ part, parts, link }, pose, holding) {
  const { lean, legs, arms } = postures[pose]
  // Keep the head level as the torso leans forward.
  const sy = Math.cos(lean), sz = Math.sin(lean)
  const h = .64*sy, z = .64*sz + .016
  part('torso', 0,.23*sy,.23*sz, .435,.51,.25, .85, lean)
  part('ball', 0,.005,0, .352,.218,.255, .54)
  part('tube', 0,.073,.073*sz, .329,.045,.245, .32, lean)
  part('tube', 0,.492*sy,.492*sz, .116,.185,.125, .86, lean)
  part('tube', 0,.46*sy,.46*sz, .157,.055,.167, .62, lean)
  part('head', 0,h,z, .175,.232,.215)
  // Nape, crown, swept fringe, bridge of nose, lower lip.
  part('ball', 0,h+.024,z-.05, .19,.214,.164, .18)
  part('ball', 0,h+.083,z-.004, .195,.117,.227, .23)
  part('ball', -.024,h+.072,z+.079, .148,.057,.067, .27, -.2, -.23, .19)
  part('ball', 0,h-.016,z+.105, .027,.055,.04, .95, -.29)
  part('ball', 0,h-.062,z+.102, .047,.006,.008, .32)
  for (const [i, s] of sides.entries()) {
    part('ball', s*.085,h-.014,z+.002, .026,.058,.038, .86)
    part('ball', s*.081,h+.034,z+.013, .032,.087,.08, .21, .25)
    part('ball', s*.033,h+.002,z+.099, .026,.012,.01, .095, 0,s*.41)
    part('ball', s*.034,h+.023,z+.096, .043,.009,.012, .18, 0,s*.43,-s*.09)

    const [ey,ez,wy,wz] = holding ? [.105,.09,.26,.275] : arms[i] ?? arms[0]
    const shoulder = [s*.206,.38*sy,.38*sz], elbow = [s*.246,ey,ez], wrist = [s*(holding ? .124 : .257),wy,wz]
    part('ball', ...shoulder, .14,.149,.151, .81)
    link(elbow, shoulder, .126,.134, .8)
    part('ball', ...elbow, .094,.096,.099, .7)
    link(wrist, elbow, .088,.095, .94)
    const hand = vector(wrist).addScaledVector(vector(wrist).sub(vector(elbow)).normalize(), .11)
    const palm = vector(wrist).lerp(hand,.48)
    link(hand.toArray(), wrist, .067,.086, .98)
    part('ball', ...hand.toArray(), .048,.062,.068, .97)
    part('ball', palm.x-s*.025,palm.y,palm.z+.024, .039,.067,.047, .91)

    const [ky,kz,ay,az] = legs[i] ?? legs[0]
    const hip = [s*.089,0,0], knee = [s*.108,-ky,kz], ankle = [s*.12,-ay,az]
    part('ball', ...hip, .168,.159,.18, .54)
    link(knee, hip, .17,.185, .56)
    part('ball', ...knee, .12,.125,.128, .51)
    link(ankle, knee, .119,.131, .48)
    part('soft', s*.12,-ay-.036,az+.061, .116,.115,.249, .28)
    part('soft', s*.12,-ay-.083,az+.065, .12,.033,.258, .69)
  }
  if (pose === 'lie') {
    // The fitted lying box is long in Z. Rest on the back, feet towards +Z.
    const turn = new THREE.Matrix4().makeRotationX(-Math.PI / 2)
    for (const p of parts) p.matrix.premultiply(turn)
  }
}

function pet({ part, link }, role, pose) {
  const cat = role === 'cat', sit = pose === 'sit', lie = pose === 'lie'
  const low = lie || pose === 'crouch'
  const stride = pose === 'run' ? .21 : pose === 'walk' ? .107 : 0
  const back = [0,sit || lie ? .157 : .394,sit ? -.117 : -.241]
  const chest = [0,low ? .173 : .409,sit ? .089 : .162]
  const y = chest[1] + (lie ? .098 : .191), z = chest[2] + (sit ? .049 : .138)
  const fur = cat ? .69 : .78
  link(back, chest, .253,.282, fur, 'tube')
  part('ball', ...back, .27,.302,.296, fur)
  part('ball', ...chest, .268,.314,.286, fur)
  link([0,y,z], chest, .212,.219, .91)
  part('ball', 0,y,z, cat ? .314 : .277,.257,.247, .95)
  const snout = cat ? .136 : .211
  part('ball', 0,y-.043,z+.103, .151,.116,cat ? .105 : .233)
  part('ball', 0,y-.022,z+snout, cat ? .044 : .078,.045,.041, .124)
  for (const s of sides) {
    part('ball', s*.061,y+.017,z+.105, .041,.049,.032, .074)
    if (cat) {
      part('cone', s*.102,y+.127,z-.012, .117,.169,.107, .66, -.073,0,-s*.215)
      part('ball', s*.037,y-.058,z+.123, .081,.063,.074, 1.09)
    } else {
      part('ball', s*.128,y-.023,z-.008, .081,.255,.169, .34, .25,0,s*.139)
    }
    const x = s*.084
    const front = [x,.045,chest[2]+(low ? .265 : .047)+s*stride]
    const rear = [x,.045,back[2]+(sit || lie ? .13 : -.045)-s*stride]
    const elbow = [x,chest[1]*.53,chest[2]+(low ? .034 : -.046)+s*stride*.55]
    const knee = [s*.094,back[1]*.67,back[2]+.091-s*stride*.42]
    link(elbow, [x,chest[1],chest[2]], .106,.116, fur)
    link(front, elbow, .073,.083, .9)
    link(knee, [x,back[1],back[2]], .128,.163, fur)
    link(rear, knee, .09,.101, .87)
    for (const joint of [elbow,knee]) part('ball', ...joint, .092,.096,.095, fur)
    for (const [px,py,pz] of [front,rear]) part('ball', px,py,pz+.024, .102,.09,.155)
  }
  // A raised curved tail for the cat, a shorter tapered one for the dog.
  const tail = sit || lie
    ? [back, [0,.07,back[2]-.186], [.085,.045,back[2]-.26], [.172,.04,back[2]-.153]]
    : [back, [0,.48,-.428], [.025,cat ? .695 : .53,-.528], [.065,cat ? .787 : .642,cat ? -.462 : -.575]]
  for (let i = 1; i < tail.length; i++) {
    const width = cat ? .061 : .101-i*.012
    link(tail[i], tail[i-1], width,width, .55, 'tube')
    part('ball', ...tail[i], width,width,width, .55)
  }
}

// Furniture fronts face +Z. Keep the voids below tables, between shelves,
// inside windows and through handles open for both shadowing and picking.
function feet(part, x, z, h, width, shade = .56) {
  for (const a of sides) for (const b of sides) {
    part('box', a*x,h/2,b*z, width,h,width, shade)
  }
}

const fixtures = {
  stool({ part }) {
    part('tube', 0,.92,0, 1,.16,1)
    part('tube', 0,.46,0, .13,.84,.13, .61)
    part('tube', 0,.05,0, .89,.1,.89, .52)
    part('tube', 0,.3,0, .56,.045,.56, .78)
  },
  fridge({ part }) {
    part('soft', 0,.5,-.066, .995,1,.868, .68)
    for (const [y,h] of [[.34,.65],[.836,.319]]) {
      part('soft', 0,y,.386, 1,h,.134, 1.06)
      part('soft', -.393,y,.464, .051,h*.59,.071, .48)
    }
  },
  bookcase(model) {
    fixtures.shelf(model)
    for (let row=0; row<4; row++) {
      for (let i=0; i<9; i++) {
        const h = .13 + ((3*row+i*7)%9)*.008
        const x = -.4 + i*.089 + (i>4 ? .055 : 0)
        model.part('box', x,.036+row*.241+h/2,.036, .08,h,.7, .44 + ((i*3+row)%5)*.128)
      }
    }
  },
  chair({ part }) {
    feet(part, .425,.412,.38,.094)
    part('box', 0,.364,0, 1,.064,1, .74)
    part('soft', 0,.422,.035, .99,.085,.924)
    for (const s of sides) part('box', s*.425,.67,-.437, .094,.65,.09, .65, -.095)
    part('soft', 0,.845,-.447, 1,.31,.132, .96, -.095)
    part('box', 0,.619,-.427, .82,.055,.068, .71)
  },
  table({ part }) {
    feet(part, .445,.402,.92,.062)
    for (const s of sides) {
      part('box', 0,.842,s*.4, .891,.135,.04, .75)
      part('box', s*.445,.842,0, .039,.135,.815, .76)
    }
    part('box', 0,.955,0, 1,.09,1)
  },
  sofa({ part }) {
    feet(part, .425,.385,.14,.066)
    part('soft', 0,.208,0, .994,.192,.962, .74)
    part('soft', 0,.584,-.4, 1,.776,.2, .82)
    for (const s of sides) {
      part('soft', s*.445,.472,.055, .11,.415,.886, .91)
      part('soft', s*.195,.391,.099, .387,.181,.8)
      part('soft', s*.195,.727,-.222, .386,.548,.211, .95, -.146)
    }
  },
  bed({ part }) {
    feet(part, .444,.42,.16,.065)
    part('box', 0,.265,0, 1,.24,1, .64)
    part('soft', 0,.549,-.47, 1,.902,.075, .72)
    part('soft', 0,.474,.025, .979,.246,.93)
    part('soft', 0,.56,.169, 1,.233,.661, .86)
    part('soft', 0,.652,-.115, 1,.117,.098, .94)
    for (const s of sides) part('soft', s*.236,.654,-.316, .429,.174,.216, 1.08, -.15, s*.05)
  },
  shelf({ part }) {
    for (const s of sides) part('box', s*.477,.5,0, .046,1,1, .81)
    for (let i = 0; i < 5; i++) part('box', 0,.018+i*.241,0, .908,.036,1, .95)
    part('box', .063,.5,-.06, .032,.94,.88, .72)
  },
  cabinet({ part }) {
    part('box', 0,.065,0, .9,.13,.8, .42)
    part('box', 0,.52,-.064, .976,.846,.867, .69)
    part('box', 0,.966,-.013, 1,.068,.97)
    for (const s of sides) {
      part('box', s*.244,.513,.398, .478,.814,.076, .94)
      part('soft', s*.059,.61,.461, .025,.161,.068, .33)
    }
  },
  monitor({ part }) {
    part('soft', 0,.034,0, .49,.068,1, .43)
    part('box', 0,.288,-.145, .089,.51,.205, .49)
    part('soft', 0,.601,-.118, .64,.577,.26, .58)
    part('box', 0,.609,.046, 1,.782,.174, .38)
    part('box', 0,.619,.139, .953,.712,.017, .14)
    part('box', .424,.243,.141, .026,.007,.019)
  },
  lamp({ part }) {
    part('tube', 0,.031,0, .714,.062,.714, .49)
    part('tube', 0,.081,0, .317,.054,.317, .67)
    part('tube', 0,.44,0, .089,.73,.089, .58)
    part('ball', 0,.693,0, .257,.199,.257, 1.32)
    part('limb', 0,.821,0, 1,.358,1, 1.19, Math.PI)
    part('tube', 0,.644,0, 1.013,.021,1.013, .81)
    part('tube', 0,.995,0, .706,.017,.706, .88)
  },
  rug({ part }) {
    part('soft', 0,.34,0, 1,.68,1, .68)
    part('box', 0,.71,0, .939,.22,.939, .97)
    part('box', 0,.89,0, .906,.22,.906, .76)
  },
  stairs({ part }) {
    const count = 8
    for (let i = 0; i < count; i++) {
      const h = (count-i)/count, z = (i+.5)/count - .5
      part('box', 0,h/2,z, 1,h,1/count, .76)
      part('box', 0,h,z, 1.012,.022,1.09/count)
    }
  },
  wall({ part }) {
    part('box', 0,.5,0, 1,1,.8, .96)
    part('box', 0,.028,0, 1,.056,1, .77)
    part('box', 0,.979,0, 1,.042,.938)
  },
  door({ part }) {
    for (const s of sides) part('box', s*.465,.48,0, .07,.96,.71, .78)
    part('box', 0,.98,0, 1,.04,.71, .78)
    part('box', 0,.48,0, .855,.952,.421, .68)
    for (const s of sides) {
      part('box', 0,.687,s*.223, .713,.437,.044, .97)
      part('box', 0,.244,s*.223, .713,.337,.044, .97)
      part('tube', .34,.446,s*.31, .062,.26,.035, .34, Math.PI/2)
      part('soft', .279,.446,s*.449, .164,.021,.1, .32)
    }
  },
  window({ part }) {
    for (const s of sides) {
      part('box', s*.466,.5,0, .068,.9,.607, .84)
      part('box', 0,.5+s*.47,0, 1,.06,.67, .88)
    }
    part('box', 0,.5,0, .032,.88,.33)
    part('box', 0,.624,0, .864,.035,.313)
    part('box', 0,.021,.076, 1.045,.058,1, .87)
  },
  column({ part }) {
    part('tube', 0,.5,0, .782,.88,.782)
    for (const s of sides) {
      part('tube', 0,.5+s*.431,0, .915,.045,.915, .79)
      part('box', 0,.5+s*.476,0, 1,.048,1, .88)
    }
  }
}

const props = {
  bowl({ part }) {
    part('tube', 0,.1,0, .52,.2,.52, .7)
    part('limb', 0,.51,0, .94,.77,.94)
    part('tube', 0,.934,0, 1,.132,1, 1.1)
    part('tube', 0,.998,0, .92,.014,.92, .55)
  },
  vehicle({ part }) {
    part('soft', 0,.418,0, 1,.475,.945, .85)
    part('soft', -.045,.715,0, .568,.531,.842, .26)
    part('soft', -.044,.95,0, .479,.099,.812, .94)
    part('soft', .355,.643,0, .26,.093,.897)
    part('box', .499,.404,0, .009,.141,.485, .24)
    part('soft', 0,.245,0, 1.012,.116,.955, .51)
    for (const s of sides) {
      part('box', -.068,.778,s*.421, .024,.305,.022, .71)
      part('soft', .488,.53,s*.332, .038,.102,.204, 1.22)
      part('soft', -.482,.502,s*.315, .048,.143,.242, .32)
      for (const a of sides) {
        part('tube', a*.316,.212,s*.445, .15,.11,.425, .135, Math.PI/2)
        part('tube', a*.316,.212,s*.503, .096,.017,.272, .76, Math.PI/2)
        part('tube', a*.316,.212,s*.515, .037,.01,.105, .36, Math.PI/2)
      }
    }
  },
  tree({ part, link }) {
    link([0,.724,0], [0,0,0], .139,.146, .44)
    for (let i = 0; i < 5; i++) {
      const x = .242*Math.cos(i*2.4), z = .237*Math.sin(i*2.4), h = .526+i*.063
      link([x,h,z], [0,h-.244,0], .071,.076, .54)
      part('ball', x,h+.03,z, .541,.394,.499, .69+i*.042)
    }
    part('ball', 0,.842,0, .653,.461,.644)
  },
  plant({ part, link }) {
    part('limb', 0,.168,0, .532,.336,.532, .84)
    part('tube', 0,.325,0, .576,.072,.576)
    part('tube', 0,.362,0, .502,.011,.502, .32)
    for (let i = 0; i < 9; i++) {
      const a = i*2.4, r = .471-i*.046
      const x = r*Math.sin(a), z = r*Math.cos(a), h = .533+i*.056
      link([x*.72,h-.035,z*.72], [0,.331,0], .024,.024, .42)
      // Tilt each blade away from the centre in its own local plane.
      part('ball', x*.79,h,z*.79, .185,.393,.055, .46+i*.048, .39+1.9*r,a)
    }
  },
  bag({ part }) {
    part('soft', 0,.338,0, 1,.676,1, .82)
    part('soft', 0,.459,.437, .94,.375,.197)
    part('soft', 0,.296,.569, .142,.174,.099, .36)
    for (const s of sides) {
      part('soft', 0,.952,s*.21, .524,.096,.109, .52)
      for (const a of sides) part('soft', a*.224,.797,s*.21, .067,.321,.111, .53)
    }
  },
  bottle({ part }) {
    part('tube', 0,.309,0, 1,.618,1, .77)
    part('tube', 0,.32,0, 1.012,.299,1.012)
    part('limb', 0,.675,0, 1,.119,1, .8, Math.PI)
    part('tube', 0,.823,0, .446,.242,.446, .84)
    part('tube', 0,.956,0, .529,.088,.529, .38)
  },
  cup({ part }) {
    part('limb', -.1,.474,0, .756,.948,1, .91)
    part('tube', -.1,.963,0, .773,.074,1.02)
    part('tube', -.1,.998,0, .675,.009,.89, .28)
    for (const s of sides) part('soft', .344,.52+s*.241,0, .338,.109,.135, .83)
    part('soft', .475,.52,0, .084,.525,.138, .83)
  },
  phone({ part }) {
    part('soft', 0,.5,0, 1,1,.865, .46)
    part('soft', 0,.5,.433, .928,.943,.09, .11)
    part('soft', 0,.94,.48, .203,.023,.04, .31)
    for (const x of [-.362,-.183]) part('tube', x,.921,-.45, .158,.136,.076, .19, Math.PI/2)
  },
  prop({ part }) {
    part('soft', 0,.452,0, .974,.904,.974, .83)
    part('soft', 0,.924,0, 1,.152,1)
  },
  set({ part }) {
    part('box', 0,.484,0, .978,.948,.939, .89)
    part('box', 0,.966,0, 1,.068,1)
    part('box', 0,.049,0, 1,.098,1, .65)
  }
}

const models = { ...fixtures, ...props }
function templateKey(object) {
  if (object.source !== 'vision' || typeof object.role !== 'string') return null
  const role = object.role === 'person' ? 'actor' : object.role
  const pose = editablePose(object)
  if (pose) return role + '/' + pose +
    (role === 'actor' && object.holding === true && ['sit','stand'].includes(pose) ? '/hold' : '')
  return Object.hasOwn(models, role) ? role : null
}

// Pure template construction for preview, export and headless consumers.
// A null template leaves legacy programs and unsupported roles on the v1 path.
export function visionParts(object, geometries) {
  const key = templateKey(object)
  if (!key) return null
  const model = builder()
  const [role, pose, gesture] = key.split('/')
  if (role === 'actor') person(model, pose, gesture === 'hold')
  else if (role === 'cat' || role === 'dog') pet(model, role, pose)
  else models[role](model)
  return fit(model.parts, geometries)
}

// Cache only supported templates. Never retain incoming scene objects or IDs.
export function createPartLibrary(geometries) {
  const cache = new Map()
  return object => {
    const key = templateKey(object)
    if (!key) return null
    if (cache.has(key)) return cache.get(key)
    const parts = visionParts(object, geometries)
    if (parts) cache.set(key, parts)
    return parts
  }
}
