import * as THREE from "three";
import type { AtmosphereFrame } from "@dx/previs";

const skyVertex = `
  uniform mat4 rayProjection, cameraWorld;
  varying vec3 ray;
  void main() {
    vec4 clip = vec4(position.xy, 1., 1.);
    ray = mat3(cameraWorld) * (rayProjection * clip).xyz;
    gl_Position = clip;
  }`;
const skyFragment = `
  uniform vec3 zenith, horizon, sun;
  uniform vec2 drift;
  uniform float day, clouds, skyline, flash, mist;
  varying vec3 ray;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(39.7, 91.3))) * 15731.382); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
  }
  void main() {
    vec3 dir = normalize(ray);
    float h = max(0.,dir.y);
    vec3 rgb = mix(horizon,zenith,smoothstep(0.,.95,h));
    float sunDot = max(0.,dot(dir,sun));
    float moonDot = max(0.,dot(dir,-sun));
    rgb += vec3(1.,.72,.39) * (1.-clouds) *
      (smoothstep(.99965,.99987,sunDot)*1.8+pow(sunDot,65.)*.22);
    rgb += vec3(.66,.75,1.) * smoothstep(.99976,.99991,moonDot) * (1.-day);
    vec2 starGrid = dir.xz / max(.16,h+.17)*180.;
    vec2 starPoint = fract(starGrid)-.5;
    float star = step(.993,hash(floor(starGrid))) * (1.-smoothstep(.08,.28,length(starPoint)));
    rgb += vec3(.58,.69,.91) * star * (1.-day) * (1.-clouds) * smoothstep(.06,.25,h);
    vec2 skyUv = dir.xz/max(.10,h+.12)*1.2 + drift;
    float field = noise(skyUv)*.64 + noise(skyUv*2.9)*.26 + noise(skyUv*8.)*.10;
    float cloudMask = smoothstep(.79-clouds*.69,.94-clouds*.69,field)*smoothstep(-.02,.12,dir.y)*min(1.,clouds*4.);
    rgb = mix(rgb, mix(vec3(.042,.049,.070),vec3(.53,.56,.59),day), cloudMask*(.87-.34*mist));
    if (skyline > .5) {
      float phi = atan(dir.x,dir.z);
      float top = skyline < 1.5 ? .040+.028*sin(5.*phi)+.016*cos(11.*phi)+.008*sin(19.*phi)
        : .017+.077*hash(vec2(floor((phi+3.14159)*70.),7.));
      float silhouette = 1.-smoothstep(top-.002,top+.002,dir.y);
      rgb = mix(rgb,horizon*(.46+.24*mist),silhouette);
      if (skyline > 1.5) {
        vec2 grid = vec2(phi*530.,dir.y*620.);
        float windows = step(.68,hash(floor(grid))) * (1.-smoothstep(.10,.30,length(fract(grid)-.5)));
        rgb += vec3(.50,.29,.12)*windows*silhouette*(1.-day)*smoothstep(-.008,.01,dir.y);
      }
    }
    rgb = mix(rgb,horizon,mist*(1.-smoothstep(0.,.6,h))*.65);
    gl_FragColor = vec4(rgb + vec3(flash * .32), 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function precipitation() {
  const geometry = new THREE.BufferGeometry();
  const count = 2400, coords = new Float32Array(count * 3);
  let seed = 982451653;
  for (let i = 0; i < coords.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    coords[i] = seed / 4294967296;
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(coords, 3));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { seconds: { value: 0 }, wind: { value: new THREE.Vector2() }, snow: { value: 0 }, daylight: { value: 0 }, pixels: { value: 600 } },
    vertexShader: `
      uniform float seconds, snow, pixels;
      uniform vec2 wind;
      varying float opacity;
      varying vec2 streak;
      void main() {
        vec3 extent = vec3(28.,18.,28.);
        float speed = mix(13.,1.45,snow) * (.82+.36*position.z);
        vec3 fall = vec3(wind.x,-speed,wind.y);
        vec3 offset = extent * position + seconds * fall;
        offset.x += snow * sin(1.4*seconds + position.z*70.) * .32;
        vec3 world = cameraPosition + mod(offset-cameraPosition+extent*.5,extent)-extent*.5;
        vec4 eye = viewMatrix * vec4(world,1.);
        vec2 tilt = (viewMatrix * vec4(fall,0.)).xy;
        streak = normalize(tilt + vec2(.0001,0.));
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp(pixels*projectionMatrix[1][1]*mix(.065,.038,snow)/max(1.,-eye.z),2.,36.);
        opacity = smoothstep(.45,1.25,-eye.z)*(1.-smoothstep(9.,14.,length(world-cameraPosition)));
      }`,
    fragmentShader: `
      uniform float snow, daylight;
      varying float opacity;
      varying vec2 streak;
      void main() {
        vec2 p = (gl_PointCoord-.5)*vec2(2.,-2.);
        float d = length(vec2(dot(p,streak),dot(p,vec2(-streak.y,streak.x))*mix(3.3,1.,snow)));
        float alpha = opacity*(1.-smoothstep(.36,1.,d))*mix(.68,.92,snow);
        if (alpha < .02) discard;
        gl_FragColor = vec4(mix(vec3(.40,.52,.67),vec3(.92,.96,1.),snow)*(.34+.66*daylight), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  const dims = new THREE.Vector4();
  points.onBeforeRender = renderer => {
    renderer.getCurrentViewport(dims);
    material.uniforms.pixels!.value = dims.w;
  };
  points.frustumCulled = false;
  points.renderOrder = 2;
  return points;
}

export class AtmosphereView {
  private skyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      rayProjection: { value: new THREE.Matrix4() }, cameraWorld: { value: new THREE.Matrix4() },
      zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() },
      day: { value: 0 }, clouds: { value: 0 }, skyline: { value: 0 }, drift: { value: new THREE.Vector2() },
      flash: { value: 0 }, mist: { value: 0 },
    },
    vertexShader: skyVertex, fragmentShader: skyFragment, depthTest: false, depthWrite: false,
  });
  private sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.skyMaterial);
  private drops = precipitation();
  private sunlight = new THREE.DirectionalLight();
  private fill = new THREE.HemisphereLight();
  private fog = new THREE.FogExp2(0, 0);
  private surface = { value: new THREE.Vector2() };
  readonly root = new THREE.Group();
  constructor() {
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10000;
    this.sky.onBeforeRender = (_renderer, _scene, camera) => {
      this.skyMaterial.uniforms.rayProjection!.value.copy(camera.projectionMatrixInverse);
      this.skyMaterial.uniforms.cameraWorld!.value.copy(camera.matrixWorld);
    };
    this.root.visible = false;
    this.root.add(this.sky, this.drops, this.sunlight, this.fill);
  }
  update(scene: THREE.Scene, frame?: AtmosphereFrame) {
    this.root.visible = !!frame;
    this.surface.value.set(frame?.wetness ?? 0, frame?.snowCover ?? 0);
    scene.fog = frame ? this.fog : null;
    if (!frame) return;
    const sky = this.skyMaterial.uniforms;
    sky.zenith!.value.fromArray(frame.zenith);
    sky.horizon!.value.fromArray(frame.horizon);
    sky.sun!.value.fromArray(frame.sun).normalize();
    sky.day!.value = frame.day;
    sky.clouds!.value = frame.cloud;
    sky.drift!.value.set(frame.windX, frame.windZ).multiplyScalar(-frame.seconds*.003);
    sky.skyline!.value = ["open", "hills", "city"].indexOf(frame.backdrop);
    sky.flash!.value = frame.flash;
    sky.mist!.value = frame.mist;
    this.fog.color.fromArray(frame.horizon);
    this.fog.density = .00045 + .068 * frame.mist;
    this.sunlight.color.fromArray(frame.sunColor);
    this.sunlight.intensity = frame.sunPower;
    this.sunlight.position.fromArray(frame.sun).multiplyScalar(100);
    this.fill.color.fromArray(frame.horizon);
    this.fill.groundColor.setHex(0x58646e);
    this.fill.intensity = .22 + frame.day * .58 + frame.flash * 1.8;
    this.drops.visible = frame.rain + frame.snow > 0;
    this.drops.geometry.setDrawRange(0, Math.round(this.drops.geometry.attributes.position!.count * (frame.rain+frame.snow)));
    const drops = this.drops.material.uniforms;
    drops.seconds!.value = frame.seconds;
    drops.snow!.value = frame.snow > 0 ? 1 : 0;
    drops.wind!.value.set(frame.windX, frame.windZ);
    drops.daylight!.value = frame.day;
  }
  dress(material: THREE.MeshStandardMaterial) {
    const previous = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + "-weather-ground";
    material.onBeforeCompile = (shader, renderer) => {
      previous(shader, renderer);
      shader.uniforms.weatherGround = this.surface;
      shader.fragmentShader = "uniform vec2 weatherGround;\n" + shader.fragmentShader.replace(
        "#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        float upward = smoothstep(.35,.88,dot(normalize(normal),normalize(mat3(viewMatrix)*vec3(0.,1.,0.))));
        float wet = upward*weatherGround.x, cover = upward*weatherGround.y;
        diffuseColor.rgb = mix(diffuseColor.rgb*(1.-wet*.28),vec3(.82,.87,.94),cover);
        roughnessFactor = mix(mix(roughnessFactor,.21,wet),.92,cover);`);
    };
  }
  dispose() {
    this.root.removeFromParent();
    this.sky.geometry.dispose(); this.skyMaterial.dispose();
    this.drops.geometry.dispose(); this.drops.material.dispose();
    this.sunlight.dispose(); this.fill.dispose();
  }
}
