// CPU-only diagnostic. No browser, remote assets or model calls.
import { execFile } from 'node:child_process';
import { stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { BoxGeometry, CylinderGeometry, SphereGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { objectAt } from '../../renderer/reconstruction-model.mjs';
import { createPartLibrary, unitGeometries } from '../../renderer/reconstruction-geometry.mjs';
import { cameraAt, lift, round } from './geometry.mjs';
import { validateProgram } from './validate.mjs';

const vec = a => new Vector3().fromArray(a);
const box = new BoxGeometry();
const sphere = new SphereGeometry(.5, 16, 10);
const cylinder = new CylinderGeometry(.5, .5, 1, 20);
const shapes = { box, plane: box, sphere, cylinder };
const templates = unitGeometries();
const partsFor = createPartLibrary(templates);
// Normalized standing proxy in the object's coordinate system.
const person = [
  [sphere, [0,.427,0], [.42,.146,.76]],
  [cylinder, [0,.16,0], [.64,.39,.86]],
  ...[-1, 1].flatMap(s => [
    [cylinder, [s*.409,.113,0], [.155,.39,.43]],
    [cylinder, [s*.18,-.25,0], [.226,.5,.59]],
  ]),
];

function frameCamera(k, w, h) {
  const origin = vec(k.position), dir = vec(k.target).sub(origin).normalize();
  const right = dir.clone().cross(vec(k.up ?? [0,1,0])).normalize();
  if (!right.lengthSq()) throw new Error('Degenerate camera at requested time');
  const up = right.clone().cross(dir);
  const [dx, dy] = k.gateOffset ?? [0,0];
  const span = 2 * Math.tan(k.fov * Math.PI / 360);
  function view(v) {
    v.sub(origin);
    return new Vector3(v.dot(right), v.dot(up), v.dot(dir));
  }
  function project(v) {
    const scale = h / (k.orthoHeight ?? span * v.z);
    return { x: w/2 - dx*h + v.x*scale, y: h/2 + dy*h - v.y*scale,
      depth: k.orthoHeight ? -v.z : 1/v.z };
  }
  return { view, project };
}

// Clip in view space before perspective division, including floor planes
// that extend behind the camera. Larger interpolated depth wins.
function clip(vertices) {
  const result = [], near = .01;
  let a = vertices.at(-1);
  for (const b of vertices) {
    if ((a.z >= near) !== (b.z >= near)) result.push(a.clone().lerp(b, (near-a.z)/(b.z-a.z)));
    if (b.z >= near) result.push(b);
    a = b;
  }
  return result;
}

function raster(objects, camera, w, h) {
  const { view, project } = frameCamera(camera, w, h);
  const z = new Float64Array(w*h).fill(-Infinity);
  const owner = new Uint32Array(w*h);
  const rgb = Buffer.alloc(w*h*3, Buffer.from([34,44,56]));
  function triangle(a, b, c, color, id) {
    const bx = b.x-a.x, by = b.y-a.y, cx = c.x-a.x, cy = c.y-a.y;
    const area = bx*cy - by*cx;
    if (Math.abs(area) < 1e-8) return;
    const left = Math.max(0, Math.floor(Math.min(a.x,b.x,c.x)));
    const right = Math.min(w, Math.ceil(Math.max(a.x,b.x,c.x)));
    const top = Math.max(0, Math.floor(Math.min(a.y,b.y,c.y)));
    const bottom = Math.min(h, Math.ceil(Math.max(a.y,b.y,c.y)));
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const dx = x+.5-a.x, dy = y+.5-a.y;
      const u = (dx*cy-dy*cx)/area, v = (dy*bx-dx*by)/area;
      if (u < -1e-9 || v < -1e-9 || u+v > 1+1e-9) continue;
      const p = y*w+x, depth = a.depth*(1-u-v)+b.depth*u+c.depth*v;
      if (depth <= z[p]) continue;
      z[p] = depth;
      owner[p] = id;
      rgb.set(color, 3*p);
    }
  }
  for (const [i, obj] of objects.entries()) {
    const world = new Matrix4().compose(vec(obj.position), new Quaternion(...obj.rotation), vec(obj.size));
    const parts = partsFor(obj)?.map(p => [templates[p.type], null, null, p.matrix])
      ?? (obj.kind === 'person' ? person : [[shapes[obj.kind]]]);
    const base = obj.kind === 'person' ? [255,229,194] : obj.kind === 'plane' ? [119,141,161] : [221,230,240];
    for (const [mesh, center, size, transform] of parts) {
      const local = transform ?? (center && new Matrix4().compose(vec(center), new Quaternion(), vec(size)));
      const matrix = local ? world.clone().multiply(local) : world;
      const attr = mesh.attributes.position;
      const points = Array.from({ length: attr.count }, (_, j) =>
        view(new Vector3().fromBufferAttribute(attr, j).applyMatrix4(matrix)));
      const idx = mesh.index.array;
      for (let j = 0; j < idx.length; j += 3) {
        const a = points[idx[j]], b = points[idx[j+1]], c = points[idx[j+2]];
        const polygon = clip([a,b,c]).map(project);
        if (polygon.length < 3) continue;
        const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        const shade = .46 + .54 * Math.max(0, .36*n.x + .76*n.y + .54*n.z);
        const color = base.map(v => Math.round(shade*v));
        for (let k = 2; k < polygon.length; k++) triangle(polygon[0], polygon[k-1], polygon[k], color, i+1);
      }
    }
  }
  return { rgb, owner, pixel: position => project(view(vec(position))) };
}

function overhead(objects, camera, w, h) {
  const start = vec(camera.position), end = vec(camera.target);
  const center = start.clone().lerp(end, .5);
  const extent = Math.max(1, start.distanceTo(end)*.5,
    ...objects.filter(o => o.kind !== 'plane').map(o => vec(o.position).distanceTo(center) + Math.max(...o.size)/2));
  const height = extent*2.25*Math.max(1,h/w);
  const { rgb, pixel } = raster(objects, {
    position: [center.x,center.y+height,center.z], target: center.toArray(), up: [0,0,-1], orthoHeight: height,
  }, w, h);
  const a = pixel(camera.position);
  function mark(x,y,r) {
    if (!(x >= -r && y >= -r && x < w+r && y < h+r)) return;
    for (let i = x-r; i <= x+r; i++) for (let j = y-r; j <= y+r; j++) {
      if (i >= 0 && i < w && j >= 0 && j < h) rgb.set([255,105,53], 3*(j*w+i));
    }
  }
  for (const x of [0,1]) {
    const from = camera.orthoHeight ? pixel(lift(camera, w/h, x, .5, 0)) : a;
    const b = pixel(lift(camera, w/h, x, .5, start.distanceTo(end)));
    const dx = b.x-from.x, dy = b.y-from.y;
    const steps = Math.min(2*(w+h), Math.ceil(Math.hypot(dx,dy)));
    for (let i = 0; i < steps; i++) mark(Math.round(from.x+dx*i/steps), Math.round(from.y+dy*i/steps), 0);
  }
  mark(Math.round(a.x),Math.round(a.y),4);
  return rgb;
}

function compare(source, model, w, h) {
  const n = w*h, luma = new Uint8Array(n);
  const observed = new Uint8Array(n), rendered = new Uint8Array(n);
  const overlay = Buffer.alloc(n*3);
  for (let p = 0; p < n; p++) {
    const i = 3*p;
    luma[p] = (source[i]*3+source[i+1]*6+source[i+2])/10;
    overlay.fill(luma[p]*.47, i, i+3);
  }
  // Central gradients on the source. On the model, use object boundaries
  // plus hard shading breaks so adjacent boxes of the same tone stay distinct.
  for (let y = 1; y < h-1; y++) for (let x = 1; x < w-1; x++) {
    const p = y*w+x;
    if (Math.hypot(luma[p+1]-luma[p-1], luma[p+w]-luma[p-w]) >= 38) observed[p] = 1;
    for (const q of [p-1,p-w]) {
      if (model.owner[p] !== model.owner[q] || Math.abs(model.rgb[3*p]-model.rgb[3*q]) >= 32) rendered[p] = 1;
    }
  }
  const tolerancePx = Math.max(2, Math.round(h*.01));
  function nearby(mask, p) {
    const x = p%w, y = Math.floor(p/w);
    for (let dy = -tolerancePx; dy <= tolerancePx; dy++) {
      if (y+dy < 0 || y+dy >= h) continue;
      for (let dx = -tolerancePx; dx <= tolerancePx; dx++) {
        if (x+dx >= 0 && x+dx < w && dx*dx+dy*dy <= tolerancePx**2 && mask[p+dy*w+dx]) return true;
      }
    }
    return false;
  }
  let sourceEdges = 0, modelEdges = 0, sourceHits = 0, modelHits = 0;
  for (let p = 0; p < n; p++) {
    if (observed[p]) {
      sourceEdges++;
      if (nearby(rendered,p)) sourceHits++;
      overlay.set([58,211,255],3*p);
    }
  }
  for (let p = 0; p < n; p++) {
    if (rendered[p]) {
      modelEdges++;
      const hit = nearby(observed,p);
      if (hit) modelHits++;
      const color = hit ? [131,255,116] : [255,92,58];
      // Thicken the rendered contour only for display, after measurement.
      for (const q of [p,p+1,p+w]) overlay.set(color,3*q);
    }
  }
  return { overlay, metrics: { tolerancePx, sourceEdges, modelEdges,
    modelUnmatchedFraction: modelEdges ? round(1-modelHits/modelEdges) : null,
    sourceUnmatchedFraction: sourceEdges ? round(1-sourceHits/sourceEdges) : null } };
}

// Labels are optional on ffmpeg builds without drawtext or system fonts.
// Only constants and validated numbers enter this filter.
async function encode(ffmpeg, panels, w, h, t, metrics) {
  const legend = [
    ['SOURCE    /    ' + t.toFixed(3) + ' s', 'f0f5ff', 12, 0],
    ['CAMERA    /    WHITEBOX', 'f0f5ff', w+16, 0],
    ['SOURCE', '3ad3ff', 12, 1],
    ['ALIGNED', '83ff74', 96, 1],
    ['OFFSET', 'ff5c3a', 180, 1],
    ['TOP    /    CAMERA GUIDE', 'ff906a', w+16, 1],
  ];
  if (w >= 390) legend.push(['Tolerance  ' + metrics.tolerancePx + ' px', 'b4bcc8', w-150, 1]);
  const width = 2*w+4;
  for (const header of w >= 260 ? [32,0] : [0]) {
    const height = 2*(h+header)+4;
    const mosaic = Buffer.alloc(width*height*3, Buffer.from([17,24,34]));
    panels.forEach((panel,index) => {
      const x = index%2*(w+4), y = header + (index >= 2 ? h+header+4 : 0);
      for (let row = 0; row < h; row++) panel.copy(mosaic, ((y+row)*width+x)*3, row*w*3, (row+1)*w*3);
    });
    const labels = legend.map(([label,color,x,row]) =>
      `drawtext=text='${label}':x=${x}:y=${10+row*(h+header+4)}:fontsize=13:fontcolor=0x${color}`);
    try {
      return await ff(ffmpeg, ['-f','rawvideo','-pixel_format','rgb24','-video_size',`${width}x${height}`,
        '-i','pipe:0', ...(header ? ['-vf',labels.join(',')] : []),
        '-frames:v','1','-threads','1','-c:v','png','-f','image2pipe','pipe:1'], mosaic);
    } catch (error) {
      if (!header) throw error;
    }
  }
}

function ff(ffmpeg, args, input) {
  return new Promise((accept, reject) => {
    const proc = execFile(ffmpeg, ['-nostdin','-v','error','-filter_threads','1','-threads','2', ...args],
      { encoding: 'buffer', maxBuffer: 8*1024*1024, timeout: 30000, windowsHide: true },
      (err, data) => err ? reject(new Error('ffmpeg failed to ' + (input ? 'encode PNG' : 'read frame'))) : accept(data));
    proc.stdin.on('error', () => {}).end(input);
  });
}

export async function render_and_diff(program, { file, ffmpeg, t, output }) {
  if (!validateProgram(program).ok) throw new Error('Invalid v1 reconstruction');
  if (!Number.isFinite(t) || t < 0 || t >= program.duration) throw new Error('Time outside video');
  const src = await stat(file), dst = await stat(output).catch(() => null);
  if (!src.isFile() || (dst && (!dst.isFile() || (src.dev === dst.dev && src.ino === dst.ino)))) {
    throw new Error('Expected distinct local input and output');
  }
  const contains = shot => shot.start <= t && t < shot.end;
  const scene = program.scenes.find(s => s.shots.some(contains));
  const shot = scene.shots.find(contains);
  const camera = cameraAt(shot.camera,t);
  const objects = scene.objects.map(o => ({ ...o, ...objectAt(o,t) })).filter(o => o.visible);
  const scale = 640 / Math.max(program.width, program.height);
  const w = Math.max(1,Math.round(program.width*scale)), h = Math.max(1,Math.round(program.height*scale));
  // Seek to the nominal frame containing t, including the final frame.
  const seek = Math.max(shot.start, Math.floor(t*program.fps+1e-7)/program.fps);
  const source = await ff(ffmpeg, ['-protocol_whitelist','file','-format_whitelist','mov,matroska,webm,avi,mpeg,mpegts,flv,asf,ogg,gif',
    '-ss',seek.toFixed(6),'-i',resolve(file),'-map','0:v:0','-frames:v','1','-vf',`scale=${w}:${h}:flags=area`,
    '-threads','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
  if (source.length !== 3*w*h) throw new Error('No video frame at requested time');
  const model = raster(objects,camera,w,h);
  const { overlay, metrics } = compare(source,model,w,h);
  const panels = [source, model.rgb, overlay, overhead(objects,camera,w,h)];
  const png = await encode(ffmpeg,panels,w,h,t,metrics);
  await writeFile(output,png);
  return { t, seek, sceneId: scene.id, shotId: shot.id, visibleObjects: objects.length, output,
    panelWidth: w, panelHeight: h, panels: ['source','camera','overlay','top'],
    legend: { cyan: 'source edge', green: 'nearby model edge', orange: 'unmatched model edge' },
    diagnostic: 'Approximate edge alignment only. No ground truth or 3D accuracy is implied.', metrics };
}
