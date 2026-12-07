import * as THREE from "three";
import { airborne, type HandheldRigSettings } from "./handheld-rig";

const MOVE_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const FLY_SPEED = 3;
const BOOST_START_SPEED = 2 * FLY_SPEED;
const MAX_FLY_SPEED = 60;

/** Exponential response with an exact displacement integral, independent of render cadence. */
export class NavigationVelocity {
  private velocity = new THREE.Vector3();
  private difference = new THREE.Vector3();
  private displacement = new THREE.Vector3();

  /** Engage the faster gear immediately, retaining momentum if Shift was just released. */
  beginBoost(direction: THREE.Vector3): number {
    const speed = this.velocity.length();
    if (speed >= BOOST_START_SPEED) return speed;
    this.velocity.copy(direction).multiplyScalar(BOOST_START_SPEED);
    return BOOST_START_SPEED;
  }

  step(desired: THREE.Vector3, seconds: number): THREE.Vector3 {
    const dt = Math.min(Math.max(seconds, 0), 0.1);
    const response = desired.lengthSq() > 0 ? 0.06 : 0.035;
    const decay = Math.exp(-dt / response);
    this.difference.subVectors(this.velocity, desired);
    this.displacement.copy(desired).multiplyScalar(dt)
      .addScaledVector(this.difference, response * (1 - decay));
    this.velocity.copy(desired).addScaledVector(this.difference, decay);
    if (desired.lengthSq() === 0 && this.velocity.lengthSq() < 1e-8)
      this.velocity.set(0, 0, 0);
    return this.displacement;
  }

  reset() {
    this.velocity.set(0, 0, 0);
    this.displacement.set(0, 0, 0);
  }
}

/** Navigate the editor without changing the lens. */
export class FlyNavigation {
  private pointer: number | null = null;
  private keyboardRoam = false;
  private button = 2;
  private x = 0;
  private y = 0;
  private lookX = 0;
  private lookY = 0;
  private locked = false;
  private gesture = 0;
  private lockRequest: { gesture: number } | null = null;
  private disposed = false;
  private keys = new Set<string>();
  private inputDirection = new THREE.Vector3();
  private cruiseDirection: THREE.Vector3 | null = null;
  private fast = false;
  private boostSeconds = 0;
  private boostStartSpeed = BOOST_START_SPEED;
  private rotation = new THREE.Euler(0, 0, 0, "YXZ");
  private forward = new THREE.Vector3();
  private right = new THREE.Vector3();
  private movement = new THREE.Vector3();
  private motion = new NavigationVelocity();

  get active(): boolean {
    return this.pointer !== null || this.keyboardRoam;
  }

  get roaming(): boolean {
    return this.keyboardRoam;
  }

  private get looking(): boolean {
    return this.keyboardRoam || (this.pointer !== null && this.button !== 1);
  }

  constructor(
    private canvas: HTMLCanvasElement,
    private camera: THREE.PerspectiveCamera,
    private target: THREE.Vector3,
    private allowed: () => boolean,
    private wheelAllowed: () => boolean = () => true,
    private lifecycle?: { begin(): void; end(kind: "pointer" | "wheel"): void; cancel(): void; activity?(kind: "look" | "move" | "pan"): void; wheel?(event: WheelEvent): boolean; roamingChanged?(active: boolean): void; cruisingChanged?(active: boolean): void; zoomDistance?(): number; handheld?(): HandheldRigSettings | undefined },
  ) {
    for (const type of ["pointerdown", "pointerup", "click", "dblclick"] as const)
      canvas.addEventListener(type, this.blockRoamingClick, true);
    canvas.addEventListener("pointerdown", this.down);
    canvas.addEventListener("pointermove", this.move);
    canvas.addEventListener("pointercancel", this.cancel);
    canvas.addEventListener("lostpointercapture", this.lostCapture);
    canvas.addEventListener("contextmenu", this.contextMenu);
    canvas.addEventListener("wheel", this.wheel, { passive: false });
    canvas.addEventListener("keydown", this.keyDown);
    canvas.addEventListener("blur", this.reset);
    window.addEventListener("pointerup", this.up);
    window.addEventListener("mouseup", this.mouseUp);
    window.addEventListener("keydown", this.handheldMovement, true);
    window.addEventListener("keyup", this.keyUp);
    window.addEventListener("keydown", this.roamingEscape, true);
    window.addEventListener("blur", this.reset);
    document.addEventListener("visibilitychange", this.visibility);
    document.addEventListener("mousemove", this.lockedMove);
    document.addEventListener("pointerlockchange", this.lockChanged);
    document.addEventListener("pointerlockerror", this.lockFailed);
  }

  toggleRoaming() {
    if (this.keyboardRoam) {
      this.endPointer();
    } else if (!this.disposed && this.pointer === null && this.allowed()) {
      this.canvas.focus({ preventScroll: true });
      this.gesture++;
      this.keyboardRoam = true;
      this.canvas.style.cursor = "crosshair";
      this.lifecycle?.begin();
      this.lifecycle?.roamingChanged?.(true);
      this.requestLock();
    }
  }

  // While roaming, taps cannot select objects, start a gizmo drag or place a path point.
  private blockRoamingClick = (event: MouseEvent) => {
    if (!this.keyboardRoam) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "pointerdown" && !this.locked) this.requestLock();
  };

  private roamingEscape = (event: KeyboardEvent) => {
    if (!this.keyboardRoam || event.code !== "Escape" || this.lifecycle?.handheld?.()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.reset();
  };

  private down = (event: PointerEvent) => {
    const handheldLook = event.button === 0 && !!this.lifecycle?.handheld?.();
    if (this.pointer !== null || (!handheldLook && event.button !== 2 && event.button !== 1) || !this.allowed()) return;
    event.preventDefault();
    this.canvas.focus({ preventScroll: true });
    this.lifecycle?.begin();
    this.pointer = event.pointerId;
    this.gesture++;
    this.button = event.button;
    this.x = event.clientX;
    this.y = event.clientY;
    this.fast = event.shiftKey;
    this.canvas.setPointerCapture(event.pointerId);
    this.canvas.style.cursor = "grabbing";
    if (event.button === 2 && event.pointerType === "mouse") this.requestLock();
  };

  private requestLock() {
    if (this.lockRequest || document.pointerLockElement || !this.canvas.requestPointerLock) return;
    const request = { gesture: this.gesture };
    this.lockRequest = request;
    try {
      // Request from a user gesture (V, the viewport button, or RMB).
      const result = this.canvas.requestPointerLock();
      void Promise.resolve(result).then(() => {
        if (this.lockRequest !== request) return;
        if (document.pointerLockElement === this.canvas) this.lockChanged();
        // Older implementations return void; their change/error event finishes the request.
      }, () => { if (this.lockRequest === request) this.lockFailed(); });
    } catch {
      this.lockFailed(); // Keep ordinary captured dragging available if lock is unavailable.
    }
  }

  private lockChanged = () => {
    if (document.pointerLockElement === this.canvas) {
      const stale = this.lockRequest && this.lockRequest.gesture !== this.gesture;
      this.lockRequest = null;
      if (stale || this.disposed || !this.looking || !this.allowed()
        || document.activeElement !== this.canvas) {
        document.exitPointerLock();
        this.removeDisposedLockListeners();
        return;
      }
      this.locked = true;
    } else if (this.locked) {
      this.locked = false;
      this.reset(); // Escape, focus loss or an external unlock cancels a camera-mode gesture.
    }
    this.removeDisposedLockListeners();
  };
  private lockFailed = () => {
    this.lockRequest = null;
    this.removeDisposedLockListeners();
  };
  private removeDisposedLockListeners() {
    if (!this.disposed || this.lockRequest) return;
    document.removeEventListener("pointerlockchange", this.lockChanged);
    document.removeEventListener("pointerlockerror", this.lockFailed);
  }

  private lockedMove = (event: MouseEvent) => {
    if (!this.locked || document.pointerLockElement !== this.canvas || !this.looking) return;
    if (!this.allowed()) { this.reset(); return; }
    if (!this.keyboardRoam && !(event.buttons & 2)) { this.lostButtons(); return; }
    // Locked client coordinates stay fixed, but these deltas continue beyond every screen edge.
    this.lookX += event.movementX;
    this.lookY += event.movementY;
  };

  private move = (event: PointerEvent) => {
    if (this.locked || document.pointerLockElement === this.canvas) return;
    if (this.keyboardRoam) {
      if (event.pointerType === "mouse" && this.allowed()) {
        this.lookX += event.movementX;
        this.lookY += event.movementY;
      }
      return;
    }
    if (event.pointerId !== this.pointer) return;
    if (!this.allowed()) { this.reset(); return; }
    if (!(event.buttons & (this.button === 2 ? 2 : this.button === 1 ? 4 : 1))) {
      this.lostButtons();
      return;
    }
    if (this.button === 1) {
      // 1 CSS pixel moves 1 cm; neither scene size nor focus distance enters this calculation.
      this.pan(event.clientX - this.x, event.clientY - this.y, event.shiftKey ? 3 : 1);
    } else {
      this.lookX += event.clientX - this.x;
      this.lookY += event.clientY - this.y;
    }
    this.x = event.clientX;
    this.y = event.clientY;
  };

  private lostButtons() {
    if (this.lifecycle?.handheld?.()) this.endPointer();
    else this.reset(); // An interrupted edit-camera drag must cancel its outstanding change.
  }

  private endPointer() {
    // In the viewfinder WASD is independent of the look button: releasing a drag
    // must not stop an operator who is still holding a movement key.
    this.lifecycle?.end("pointer");
    this.resetPointer(!!this.lifecycle?.handheld?.());
  }
  private up = (event: PointerEvent) => {
    if (event.button === this.button && event.pointerId === this.pointer) {
      this.endPointer();
    }
  };
  private mouseUp = (event: MouseEvent) => {
    // Pointerup may wait for the final button in a chord; RMB release must always stop flight.
    if (this.pointer !== null && event.button === this.button) {
      this.endPointer();
    }
  };
  private cancel = (event: PointerEvent) => {
    if (event.pointerId === this.pointer) this.reset();
  };
  private lostCapture = (event: PointerEvent) => {
    // Chromium releases pointer capture when pointer lock takes over the same gesture.
    if (!this.locked && !this.lockRequest && document.pointerLockElement !== this.canvas) this.cancel(event);
  };
  private contextMenu = (event: Event) => event.preventDefault();
  private translateView(x: number, y: number, z: number) {
    if (this.lifecycle?.handheld?.()?.style === "tripod") return;
    this.movement.set(x, y, z).applyQuaternion(this.camera.quaternion);
    this.camera.position.add(this.movement);
    this.target.add(this.movement);
  }
  private pan(x: number, y: number, factor: number) {
    this.translateView(-x * 0.01 * factor, y * 0.01 * factor, 0);
    if (x || y) this.lifecycle?.activity?.("pan");
  }
  private dolly(pixels: number, sensitivity: number) {
    const distance = this.lifecycle?.zoomDistance?.() ?? Math.max(1, this.camera.position.distanceTo(this.target));
    // A pinch covers a fraction of the working distance. The exponential also makes
    // splitting the same gesture over many smaller wheel events give the same zoom.
    const fraction = Math.expm1(THREE.MathUtils.clamp(pixels * sensitivity, -.6, .6));
    this.translateView(0, 0, distance * fraction);
  }
  private wheel = (event: WheelEvent) => {
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.canvas.clientHeight : 1;
    const pixels = event.deltaY * unit;
    // Chromium exposes precision touchpad scroll as two axes, and pinch as Ctrl+wheel.
    // The explicit mode avoids guessing whether a WheelEvent came from a mouse.
    if (this.keyboardRoam) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!this.allowed()) return;
      if (event.ctrlKey) {
        this.dolly(pixels, .005);
        if (pixels) this.lifecycle?.activity?.("move");
      } else {
        this.pan(-event.deltaX * unit, -pixels, 1);
      }
      return;
    }
    if (this.lifecycle?.wheel?.(event)) return;
    if (!this.allowed() || !this.wheelAllowed()) return;
    event.preventDefault();
    this.canvas.focus({ preventScroll: true });
    this.lifecycle?.begin();
    this.dolly(pixels, event.ctrlKey ? .005 : .001 * (event.shiftKey ? 3 : 1));
    // Wheel input while a button is held belongs to that same pointer gesture.
    if (this.pointer === null) this.lifecycle?.end("wheel");
  };

  private handheldMovement = (event: KeyboardEvent) => {
    if (!this.lifecycle?.handheld?.() || !this.allowed() || event.target === this.canvas ||
      event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey ||
      !["KeyW", "KeyA", "KeyS", "KeyD"].includes(event.code) ||
      (event.target instanceof Element && event.target.closest("input, select, textarea, [contenteditable=true], [role=textbox]"))) return;
    this.canvas.focus({ preventScroll: true });
    this.keyDown(event);
  };
  private keyDown = (event: KeyboardEvent) => {
    const handheld = this.lifecycle?.handheld?.();
    if (!handheld && event.code === "KeyV" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !event.isComposing && this.allowed()) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) this.toggleRoaming();
      return;
    }
    if ((!this.looking && !handheld) || !this.allowed()) return;
    if (handheld && ["KeyQ", "KeyE", "Space", "Escape"].includes(event.code)) return;
    if (event.code === "Escape") {
      this.reset();
      event.preventDefault();
      return;
    }
    // A modifier (including Ctrl during a pinch) does not release an already-held movement key.
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.keyboardRoam && event.code === "Space") {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) this.toggleCruise();
      return;
    }
    this.fast = event.shiftKey;
    if (MOVE_KEYS.has(event.code)) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && !this.keys.has(event.code)) this.stopCruise();
      this.keys.add(event.code);
    }
  };
  private keyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
    if (event.code === "ShiftLeft" || event.code === "ShiftRight") this.fast = event.shiftKey;
    if (!this.fast || (this.keys.size === 0 && !this.cruiseDirection)) this.boostSeconds = 0;
  };
  private visibility = () => {
    if (document.hidden) this.reset();
  };

  reset = () => {
    this.lifecycle?.cancel();
    this.resetPointer();
  };

  private resetPointer(keepMovement = false) {
    const pointer = this.pointer;
    this.pointer = null;
    this.stopCruise();
    if (this.keyboardRoam) {
      this.keyboardRoam = false;
      this.lifecycle?.roamingChanged?.(false);
    }
    this.gesture++;
    this.locked = false;
    this.lookX = this.lookY = 0;
    if (!keepMovement) {
      this.keys.clear();
      this.fast = false;
      this.stopMotion();
    }
    this.canvas.style.cursor = "";
    if (pointer !== null && this.canvas.hasPointerCapture(pointer))
      this.canvas.releasePointerCapture(pointer);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  /** Drop accumulated velocity when a gesture or editor context ends. */
  stopMotion() {
    this.boostSeconds = 0;
    this.motion.reset();
  }

  private movementInput(): THREE.Vector3 {
    const keys = this.keys;
    return this.inputDirection.set(
      Number(keys.has("KeyD") || keys.has("ArrowRight")) - Number(keys.has("KeyA") || keys.has("ArrowLeft")),
      Number(keys.has("KeyE")) - Number(keys.has("KeyQ")),
      Number(keys.has("KeyW") || keys.has("ArrowUp")) - Number(keys.has("KeyS") || keys.has("ArrowDown")),
    );
  }

  private toggleCruise() {
    if (this.cruiseDirection) {
      this.stopCruise();
      return;
    }
    // Store input axes, so forward/strafe still follow the view as the user turns.
    this.cruiseDirection = this.movementInput().clone();
    if (this.cruiseDirection.lengthSq() === 0) this.cruiseDirection.z = 1;
    this.lifecycle?.cruisingChanged?.(true);
  }

  private stopCruise() {
    if (!this.cruiseDirection) return;
    this.cruiseDirection = null;
    this.lifecycle?.cruisingChanged?.(false);
  }

  update(seconds: number) {
    if (!this.allowed() || document.activeElement !== this.canvas) {
      this.reset();
      return;
    }
    const handheld = this.lifecycle?.handheld?.();
    if (!this.looking && !handheld) return;
    const dt = Math.min(Math.max(seconds, 0), 0.1);
    if (this.lookX || this.lookY) {
      this.lifecycle?.activity?.("look");
      const blend = 1 - Math.exp(-dt / 0.025);
      // Smooth input increments; release or focus loss clears the remainder.
      const x = this.lookX * blend, y = this.lookY * blend;
      this.lookX -= x;
      this.lookY -= y;
      if (Math.abs(this.lookX) < 0.001) this.lookX = 0;
      if (Math.abs(this.lookY) < 0.001) this.lookY = 0;
      const distance = Math.max(0.01, this.camera.position.distanceTo(this.target));
      this.rotation.setFromQuaternion(this.camera.quaternion, "YXZ");
      this.rotation.y -= x * 0.0025;
      this.rotation.x = THREE.MathUtils.clamp(
        this.rotation.x - y * 0.0025,
        -Math.PI / 2 + 0.001,
        Math.PI / 2 - 0.001,
      );
      this.rotation.z = 0;
      this.camera.up.set(0, 1, 0);
      this.camera.quaternion.setFromEuler(this.rotation);
      this.forward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.target.copy(this.camera.position).addScaledVector(this.forward, distance);
    }
    const direction = this.cruiseDirection ?? this.movementInput();
    this.forward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    if (handheld && !airborne(handheld.style)) {
      this.forward.y = 0; this.forward.normalize();
      this.right.y = 0; this.right.normalize();
    }
    this.movement.copy(this.forward).multiplyScalar(direction.z);
    this.movement.addScaledVector(this.right, direction.x);
    // Rise/fall use world Y even when looking up/down or leaving the top view.
    this.movement.y += direction.y;
    if (handheld?.style === "tripod") { this.stopMotion(); return; }
    const moving = this.movement.lengthSq() > 0;
    if (!this.fast || !moving) this.boostSeconds = 0;
    if (moving) {
      this.lifecycle?.activity?.("move");
      this.movement.normalize();
      let speed = handheld?.speed ?? FLY_SPEED;
      if (handheld && this.fast) speed *= 2;
      else if (this.fast) {
        if (this.boostSeconds === 0) this.boostStartSpeed = this.motion.beginBoost(this.movement);
        // Sample the speed halfway through this frame. Extra acceleration grows with hold time.
        const t = this.boostSeconds + dt / 2;
        speed = Math.min(MAX_FLY_SPEED, this.boostStartSpeed + 2 * t + t * t);
        this.boostSeconds += dt;
      }
      this.movement.multiplyScalar(speed);
    }
    const displacement = this.motion.step(this.movement, dt);
    this.camera.position.add(displacement);
    this.target.add(displacement);
  }

  dispose() {
    this.disposed = true;
    this.reset();
    for (const type of ["pointerdown", "pointerup", "click", "dblclick"] as const)
      this.canvas.removeEventListener(type, this.blockRoamingClick, true);
    this.canvas.removeEventListener("pointerdown", this.down);
    this.canvas.removeEventListener("pointermove", this.move);
    this.canvas.removeEventListener("pointercancel", this.cancel);
    this.canvas.removeEventListener("lostpointercapture", this.lostCapture);
    this.canvas.removeEventListener("contextmenu", this.contextMenu);
    this.canvas.removeEventListener("wheel", this.wheel);
    this.canvas.removeEventListener("keydown", this.keyDown);
    this.canvas.removeEventListener("blur", this.reset);
    window.removeEventListener("pointerup", this.up);
    window.removeEventListener("mouseup", this.mouseUp);
    window.removeEventListener("keydown", this.handheldMovement, true);
    window.removeEventListener("keyup", this.keyUp);
    window.removeEventListener("keydown", this.roamingEscape, true);
    window.removeEventListener("blur", this.reset);
    document.removeEventListener("visibilitychange", this.visibility);
    document.removeEventListener("mousemove", this.lockedMove);
    // A pending legacy (void-returning) request still needs its event to release a late lock.
    this.removeDisposedLockListeners();
  }
}
