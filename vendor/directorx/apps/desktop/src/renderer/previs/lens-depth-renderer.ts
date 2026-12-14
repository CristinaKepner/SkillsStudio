import * as THREE from "three";
import type { CameraFocus } from "@dx/previs";
import { CAMERA_FILM_GAUGE_MM, fovToFocalLength } from "./camera-lens";

/** The clean viewport, shot preview, stills and movie frames use the same thin-lens pass. */
export class LensDepthRenderer {
  private target?: THREE.WebGLRenderTarget;
  private depth?: THREE.DepthTexture;
  private triangle?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private scene = new THREE.Scene();
  private screen = new THREE.Camera();
  private dims = new THREE.Vector2();
  private viewport = new THREE.Vector4();
  private init(renderer: THREE.WebGLRenderer) {
    this.depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: renderer.extensions.has("EXT_color_buffer_float")
        ? THREE.HalfFloatType
        : THREE.UnsignedByteType,
      depthTexture: this.depth,
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    const material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        image: { value: this.target.texture },
        depthImage: { value: this.depth },
        size: { value: this.dims },
        planes: { value: new THREE.Vector2() },
        lensMm: { value: 35 },
        filmHeight: { value: 24 },
        fStop: { value: 2.8 },
        focusM: { value: 3 },
        autoCenter: { value: false },
      },
      vertexShader: `varying vec2 coord;void main(){coord=position.xy*.5+.5;gl_Position=vec4(position,1.);}`,
      fragmentShader: `
        uniform sampler2D image,depthImage;
        uniform vec2 size,planes;
        uniform float lensMm,filmHeight,fStop,focusM;
        uniform bool autoCenter;
        varying vec2 coord;
        float depthM(vec2 uv) {
          float z=texture2D(depthImage,uv).r;
          return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
        }
        void main(){
          float depth=depthM(coord);
          float focus=autoCenter?depthM(vec2(.5)):focusM;
          // Thin-lens circle-of-confusion diameter on the sensor, converted to a pixel radius.
          float radius=.5*size.y/filmHeight*lensMm*lensMm/(fStop*max(1.,1000.*focus-lensMm))*abs(depth-focus)/max(depth,.005);
          radius=min(radius,26.);
          vec3 colour=texture2D(image,coord).rgb;
          float weight=1.;
          if(radius>.4){
            for(int i=0;i<24;i++){
              float j=float(i)+.5, angle=j*2.39996323;
              vec2 uv=clamp(coord+vec2(cos(angle),sin(angle))*sqrt(j/24.)*radius/size,vec2(0.),vec2(1.));
              float sampleZ=depthM(uv);
              // A sharp foreground silhouette should not bleed into a distant blurred subject.
              float w=smoothstep(.76,.96,sampleZ/depth);
              colour+=texture2D(image,uv).rgb*w;weight+=w;
            }
          }
          gl_FragColor=vec4(colour/weight,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.triangle = new THREE.Mesh(geometry, material);
    this.triangle.frustumCulled = false;
    this.scene.add(this.triangle);
  }
  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    focus?: CameraFocus,
    distance?: number,
  ) {
    if (!focus || focus.mode === "off") {
      renderer.render(scene, camera);
      return;
    }
    if (!this.target) this.init(renderer);
    const previous = renderer.getRenderTarget();
    // Includes device pixel ratio and the current multi-camera tile viewport.
    renderer.getCurrentViewport(this.viewport);
    this.dims.set(Math.max(1, this.viewport.z), Math.max(1, this.viewport.w));
    this.target!.setSize(this.dims.x, this.dims.y);
    const u = this.triangle!.material.uniforms;
    u.planes!.value.set(camera.near, camera.far);
    u.lensMm!.value = fovToFocalLength(camera.fov, camera.aspect);
    u.filmHeight!.value = CAMERA_FILM_GAUGE_MM / Math.max(1, camera.aspect);
    u.fStop!.value = focus.fStop;
    u.focusM!.value = distance ?? focus.distanceM;
    u.autoCenter!.value = focus.mode === "center";
    try {
      renderer.setRenderTarget(this.target!);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(previous);
    }
    renderer.render(this.scene, this.screen);
  }
  dispose() {
    this.target?.dispose();
    this.depth?.dispose();
    this.triangle?.geometry.dispose();
    this.triangle?.material.dispose();
  }
}
