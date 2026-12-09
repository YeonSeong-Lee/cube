import {
  DirectionalLight, Euler, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Group, Material,
  MathUtils, Matrix4, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, Scene,
  ShaderMaterial, Vector2, Vector3, WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createBroadcast, defaultProgram, defaultSources, wrapChannel, type Program, type Source } from "./broadcast";
import { createCube, nextTwist, poseDuring, settle, type Twist } from "./cube-state";
import { defaultLook, lookValues, type LookFor } from "./look";
import { fragmentShader, vertexShader } from "./shaders";

export interface ScreenCubeOptions {
  /** One entry per channel. At least one. Default {@link defaultSources}: the six colours of a Rubik's cube. */
  sources?: readonly Source[];
  /** Which channel each screen shows, and when; see {@link defaultProgram}. */
  program?: Program;
  /** Glow, and the title on a card. Any CSS colour. Default `#d6fb41`. */
  accent?: string;
  /** The cube's own plastic. Default `#111311`. */
  bodyColor?: string;
  /**
   * The quarter turns. `duration` is the seconds one takes (default 0.72), `rest` the seconds between
   * them (default 0.55), and `next` picks each one (default `randomTwist`). `false` leaves the cube
   * solved unless {@link ScreenCube.twist} asks for a turn.
   */
  twist?: false | { duration?: number; rest?: number; next?: (previous: Twist | null) => Twist };
  /**
   * The slow turn of the whole cube while nobody drags it. `speed` is radians a second about the
   * vertical, negative to go the other way (default 0.2); `settle` is how quickly a fling eases back to
   * it, per second (default 1.8). `false` holds the cube still once a fling has died down.
   */
  drift?: false | { speed?: number; settle?: number };
  /**
   * Turning the cube by hand. `target` is the element that takes the drag (default the canvas), `speed`
   * radians per pixel dragged (default 0.0075), and `inertia` whether a fling carries on after letting
   * go (default true). `false` switches dragging off.
   */
  drag?: false | { target?: HTMLElement; speed?: number; inertia?: boolean };
  /**
   * When the screens change channel. `every` is the seconds between line-ups (default 5.5); `ripple`
   * the most seconds a screen may lag behind the others when it switches (default 1.4, 0 for a hard
   * cut). `false` keeps every screen on its first channel.
   */
  lineup?: false | { every?: number; ripple?: number };
  /** Each screen's tint, mirroring and zoom. Default {@link defaultLook}; `plainLook` leaves every picture as it is. */
  look?: LookFor;
  /** The orientation to start in, as a quaternion `[x, y, z, w]` like {@link ScreenCubeState.pose}. Default a corner toward the viewer. */
  pose?: readonly [number, number, number, number];
  /**
   * What `spread` does at 1. `distance` is how far the cubies move apart, in cubie widths (default
   * 2.8); `shrink` the fraction they lose of their size (0.25); `turn` the radians the cube swings
   * about the vertical (1.9); `dim` the fraction of brightness the screens lose (0.35).
   */
  spreadShape?: { distance?: number; shrink?: number; turn?: number; dim?: number };
  /**
   * Where the cube sits in the canvas, asked again whenever the canvas is resized. `fit` is the cube's
   * size as a fraction of the canvas's shorter side (default 0.72); `lift` moves it up by that fraction
   * of the canvas's height (negative moves it down, default 0).
   */
  layout?: (size: { width: number; height: number }) => { fit?: number; lift?: number };
  /** Most videos to play at once. Default: all of them, 3 on a small or touch screen, none on Save-Data. */
  maxVideos?: number;
  /** Needed for media from another origin, which must also send CORS headers. Default `"anonymous"`. */
  crossOrigin?: "anonymous" | "use-credentials" | null;
  /** Pixels on a side given to each channel on the sheet. Default 256. */
  resolution?: number;
  /** The most the renderer's pixel ratio may reach. Default 1.75. */
  maxPixelRatio?: number;
  /** Start still and silent. Default: follows the visitor's `prefers-reduced-motion`. */
  reducedMotion?: boolean;
  /** WebGL was lost or a frame could not be drawn. The cube stops; this is where to show something else. */
  onError?: (error: Error) => void;
  /** A quarter turn has finished. `count` is how many have, this one included. */
  onTwist?: (twist: Twist, count: number) => void;
  /** A new line-up has started; `epoch` counts them from 0, the one the cube starts on. */
  onLineup?: (epoch: number) => void;
}

/** What can change while the cube is on the page. */
export interface ScreenCubeInput {
  /** Stops all work. Resumes when set back. */
  paused: boolean;
  /** 0 is the cube whole; 1 has it pulled apart, shrunk and turned away. Scroll can drive this. */
  spread: number;
  /** A still cube, no videos, and the screens fully lit. Dragging still works. */
  reducedMotion: boolean;
  /** Random quarter turns. Turns asked for with {@link ScreenCube.twist} play either way. */
  twisting: boolean;
  /** The idle turn of the whole cube. */
  drifting: boolean;
  /** Whether a drag turns the cube. Has no effect when the `drag` option is `false`. */
  draggable: boolean;
}

export interface ScreenCubeState {
  /** Quarter turns finished so far. */
  twists: number;
  /** How many line-ups have come and gone. */
  epoch: number;
  /** Videos playing right now. */
  playing: number;
  /** The cube's orientation, as a quaternion `[x, y, z, w]`. */
  pose: [number, number, number, number];
}

export interface ScreenCube {
  update(input: Partial<ScreenCubeInput>): void;
  readonly state: ScreenCubeState;
  /**
   * Plays these quarter turns next, in order, ahead of any random ones. With motion reduced they
   * happen at once, without animation.
   */
  twist(...moves: Twist[]): void;
  /** Turns the whole cube to `pose`, a quaternion `[x, y, z, w]`, and stops any fling. */
  setPose(pose: readonly [number, number, number, number]): void;
  /** Releases the renderer, listeners, textures and videos. The canvas is left in the page. */
  dispose(): void;
}

// The cube's corner-to-corner span; the camera is set back until this fits the canvas.
const span = 3 * Math.sqrt(3);
const isTwist = (move: Twist) =>
  [0, 1, 2].includes(move?.axis) && [-1, 0, 1].includes(move.layer) && (move.turns === 1 || move.turns === -1);
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Starts a cube drawing on `canvas`. Throws if the browser can give it no WebGL. */
export function createScreenCube(canvas: HTMLCanvasElement, options: ScreenCubeOptions = {}): ScreenCube {
  const {
    sources = defaultSources, program = defaultProgram, accent = "#d6fb41", bodyColor = "#111311",
    look: lookFor = defaultLook,
  } = options;
  if (!sources.length) throw new Error("screen-cube: `sources` needs at least one channel");
  const positive = (value: number | undefined, fallback: number) =>
    value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
  const finite = (value: number | undefined, fallback: number) =>
    value !== undefined && Number.isFinite(value) ? value : fallback;
  const twistOptions = options.twist || {};
  const twistSeconds = positive(twistOptions.duration, 0.72);
  const restSeconds = Math.max(0, finite(twistOptions.rest, 0.55));
  const pickTwist = twistOptions.next ?? ((previous: Twist | null) => nextTwist(previous));
  const driftOptions = options.drift || {};
  const driftSpeed = finite(driftOptions.speed, 0.2);
  const settleRate = Math.max(0, finite(driftOptions.settle, 1.8));
  const dragOptions = options.drag || {};
  const dragSpeed = finite(dragOptions.speed, 0.0075);
  const inertia = dragOptions.inertia ?? true;
  const epochSeconds = options.lineup === false ? Infinity : positive(options.lineup?.every, 5.5);
  const ripple = Math.max(0, finite(options.lineup ? options.lineup.ripple : undefined, 1.4));
  const shape = options.spreadShape ?? {};
  const spreadDistance = finite(shape.distance, 2.8), spreadShrink = finite(shape.shrink, 0.25);
  const spreadTurn = finite(shape.turn, 1.9), spreadDim = finite(shape.dim, 0.35);
  const count = sources.length;
  const channelFor: Program = (screen, epoch, total) => wrapChannel(program(screen, epoch, total), total);

  let input: ScreenCubeInput = {
    paused: false,
    spread: 0,
    reducedMotion: options.reducedMotion ?? matchMedia("(prefers-reduced-motion: reduce)").matches,
    twisting: options.twist !== false,
    drifting: options.drift !== false,
    draggable: true,
  };
  let disposed = false, frame = 0, last = 0, clock = 0, onScreen = true;

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, options.maxPixelRatio ?? 1.75));
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 1, 80);
  const key = new DirectionalLight(0xffffff, 2.4);
  key.position.set(4, 7, 9);
  const glow = new DirectionalLight(accent, 0.9);
  glow.position.set(-6, -5, 4);
  scene.add(new HemisphereLight(0xffffff, 0x0b0b0b, 0.7), key, glow);

  const { cubies, screens } = createCube();
  const group = new Group();
  const bodies = new InstancedMesh(
    new RoundedBoxGeometry(0.94, 0.94, 0.94, 2, 0.07),
    new MeshStandardMaterial({ color: bodyColor, roughness: 0.46, metalness: 0.2 }),
    cubies.length,
  );
  const request = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(render);
  };
  const broadcast = createBroadcast(sources, {
    resolution: options.resolution,
    crossOrigin: options.crossOrigin === undefined ? "anonymous" : options.crossOrigin,
    accent,
    changed: request,
  });
  const uniforms = {
    uSheet: { value: broadcast.texture },
    uGrid: { value: new Vector2(broadcast.grid.columns, broadcast.grid.rows) },
    uTime: { value: 0 },
    uLevel: { value: 1 },
  };
  const geometry = new PlaneGeometry(0.86, 0.86);
  const channel = new InstancedBufferAttribute(new Float32Array(screens.length), 1);
  const switched = new InstancedBufferAttribute(new Float32Array(screens.length).fill(-10), 1);
  const look = new InstancedBufferAttribute(new Float32Array(screens.length * 4), 4);
  for (const screen of screens) {
    channel.setX(screen.index, channelFor(screen, 0, count));
    look.setXYZW(screen.index, ...lookValues(lookFor(screen)), screen.seed);
  }
  geometry.setAttribute("aChannel", channel);
  geometry.setAttribute("aSwitch", switched);
  geometry.setAttribute("aLook", look);
  const faces = new InstancedMesh(
    geometry,
    new ShaderMaterial({ uniforms, vertexShader, fragmentShader }),
    screens.length,
  );
  // Instances spread far beyond the first bounds once the cube comes apart.
  bodies.frustumCulled = faces.frustumCulled = false;
  group.add(bodies, faces);
  scene.add(group);

  // A corner faces the viewer, as on a cube held up to be looked at.
  const spin = new Quaternion().setFromEuler(new Euler(0.56, -0.74, 0.2));
  const turnTo = (pose: readonly number[]) => {
    const next = new Quaternion(pose[0], pose[1], pose[2], pose[3]);
    if (pose.length >= 4 && pose.every(Number.isFinite) && next.lengthSq() > 0) spin.copy(next.normalize());
  };
  if (options.pose) turnTo(options.pose);
  const vertical = new Vector3(0, 1, 0), horizontal = new Vector3(1, 0, 0);
  const step = new Quaternion();
  const drift = () => (input.drifting ? driftSpeed : 0);
  const velocity = { yaw: drift(), pitch: 0 };
  const rotate = (yaw: number, pitch: number) => {
    spin.premultiply(step.setFromAxisAngle(vertical, yaw))
      .premultiply(step.setFromAxisAngle(horizontal, pitch)).normalize();
  };
  let drag: { id: number; x: number; y: number; time: number; moved: boolean; scrolls: boolean } | null = null;
  let twist: Twist | null = null, previous: Twist | null = null;
  let twistAmount = 0, rest = 1.6, twists = 0, epoch = 0;
  const queue: Twist[] = [];
  const finish = (done: Twist) => {
    settle(cubies, done);
    previous = done;
    twists++;
    options.onTwist?.(done, twists);
  };
  const pending = new Map<number, { at: number; channel: number }>();
  const position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3();
  const matrix = new Matrix4(), placed = cubies.map(() => new Matrix4());

  const shown = () => !input.paused && onScreen && !document.hidden;
  const render = (now: number) => {
    frame = 0;
    if (disposed || !shown()) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const moving = !input.reducedMotion;
    if (moving) {
      clock += dt;
      if (twist) {
        twistAmount += dt / twistSeconds;
        if (twistAmount >= 1) {
          const done = twist;
          twist = null;
          rest = restSeconds;
          finish(done);
        }
      } else if (queue.length) {
        // Asked-for turns follow one another without the rest that random ones take.
        twist = queue.shift()!;
        twistAmount = 0;
      } else if (input.twisting && (rest -= dt) <= 0) {
        const next = pickTwist(previous);
        if (isTwist(next)) {
          twist = next;
          twistAmount = 0;
        } else rest = restSeconds;
      }
      if (!drag) {
        const pull = 1 - Math.exp(-dt * settleRate);
        velocity.yaw += (drift() - velocity.yaw) * pull;
        velocity.pitch += (0 - velocity.pitch) * pull;
        rotate(velocity.yaw * dt, velocity.pitch * dt);
      }
      const current = Math.floor(clock / epochSeconds);
      if (current !== epoch) {
        epoch = current;
        options.onLineup?.(epoch);
        // A new line-up ripples across the screens instead of cutting everywhere at once.
        for (const screen of screens) {
          const next = channelFor(screen, epoch, count);
          if (next !== channel.getX(screen.index))
            pending.set(screen.index, { at: clock + screen.seed * ripple, channel: next });
        }
      }
      for (const [index, change] of pending) {
        if (clock < change.at) continue;
        channel.setX(index, change.channel);
        switched.setX(index, clock);
        channel.needsUpdate = switched.needsUpdate = true;
        pending.delete(index);
      }
    }
    // With motion reduced the screens hold one steady picture: fully warmed up, no flicker.
    uniforms.uTime.value = moving ? clock : 100;
    uniforms.uLevel.value = 1 - spreadDim * input.spread;
    const amount = twist ? ease(Math.min(1, twistAmount)) : 0;
    const spread = 1 + spreadDistance * input.spread * input.spread;
    scale.setScalar(1 - spreadShrink * input.spread);
    for (const [index, cubie] of cubies.entries()) {
      poseDuring(cubie, twist, amount, position, quaternion);
      placed[index].compose(position.multiplyScalar(spread), quaternion, scale);
      bodies.setMatrixAt(index, placed[index]);
    }
    for (const screen of screens)
      faces.setMatrixAt(screen.index, matrix.multiplyMatrices(placed[screen.cubie], screen.local));
    bodies.instanceMatrix.needsUpdate = faces.instanceMatrix.needsUpdate = true;
    // Spreading turns the cube as it goes; spreading back returns exactly the same pose.
    group.quaternion.setFromAxisAngle(vertical, input.spread * spreadTurn).multiply(spin);
    broadcast.setPlaying(moving);
    broadcast.update();
    try {
      renderer.render(scene, camera);
    } catch (error) {
      fail(error);
      return;
    }
    if (moving) frame = requestAnimationFrame(render);
  };
  const fail = (error: unknown) => {
    cancelAnimationFrame(frame);
    frame = 0;
    broadcast.setPlaying(false);
    options.onError?.(error instanceof Error ? error : new Error(String(error)));
  };

  // Recordings are asked for only once the cube is on show and moving, and never on a metered connection.
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  let tuned = false;
  const sync = () => {
    if (shown()) {
      if (!tuned && !input.reducedMotion) {
        tuned = true;
        const small = matchMedia("(max-width: 760px), (pointer: coarse)").matches;
        broadcast.start(options.maxVideos ?? (connection?.saveData ? 0 : small ? 3 : Infinity));
      }
      last = performance.now();
      request();
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      broadcast.setPlaying(false);
    }
  };

  const target = options.drag === false ? null : dragOptions.target ?? canvas;
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || !shown() || !input.draggable) return;
    if ((event.target as Element).closest("a, button, input, video")) return;
    // Whether a touch here may also scroll the page vertically, which the browser decides for itself.
    const scrolls = event.pointerType !== "mouse" &&
      /auto|manipulation|pan-y/.test(getComputedStyle(event.currentTarget as Element).touchAction);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, moved: false, scrolls };
  };
  const move = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    // A touch that sets off more down than across is the page scrolling; leave the cube where it is.
    if (!drag.moved && drag.scrolls && Math.abs(dy) > Math.abs(dx)) {
      drag = null;
      return;
    }
    if (!drag.moved) canvas.dataset.dragging = "true";
    drag.moved = true;
    const seconds = Math.max(0.008, (event.timeStamp - drag.time) / 1000);
    const yaw = dx * dragSpeed, pitch = dy * dragSpeed;
    rotate(yaw, pitch);
    // The last movement carries on as inertia after the pointer lets go.
    velocity.yaw = MathUtils.clamp(yaw / seconds, -9, 9);
    velocity.pitch = MathUtils.clamp(pitch / seconds, -9, 9);
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.time = event.timeStamp;
    request();
  };
  const up = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.moved && !inertia) velocity.yaw = velocity.pitch = 0;
    drag = null;
    delete canvas.dataset.dragging;
  };
  // Let a page still scroll vertically over a canvas that is turned by dragging sideways.
  const touchAction = canvas.style.touchAction;
  if (target === canvas && !touchAction) canvas.style.touchAction = "pan-y";
  target?.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const { fit = 0.72, lift = 0 } = options.layout?.({ width, height }) ?? {};
    const size = fit * Math.min(width, height);
    // The height of the world that the canvas shows at the cube's distance, in cube units.
    const visible = span * height / size;
    camera.position.z = visible / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
    camera.updateProjectionMatrix();
    group.position.y = lift * visible;
    sync();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  // A cube scrolled out of sight costs nothing.
  const sight = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    sync();
  });
  sight.observe(canvas);
  const lost = (event: Event) => {
    event.preventDefault();
    fail(new Error("screen-cube: the WebGL context was lost"));
  };
  canvas.addEventListener("webglcontextlost", lost);
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("resize", resize);
  // Follows the visitor's setting while the page is open, unless the caller has decided.
  const motion = options.reducedMotion === undefined ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  const motionChanged = () => { input = { ...input, reducedMotion: motion!.matches }; sync(); };
  motion?.addEventListener("change", motionChanged);
  resize();

  return {
    update(next) {
      input = { ...input, ...next };
      if (next.reducedMotion !== undefined) motion?.removeEventListener("change", motionChanged);
      if (next.draggable === false && drag) {
        drag = null;
        delete canvas.dataset.dragging;
      }
      sync();
    },
    twist(...asked) {
      if (disposed) return;
      const moves = asked.filter(isTwist);
      if (!input.reducedMotion) {
        queue.push(...moves);
        request();
        return;
      }
      // Nothing animates with motion reduced, so the turns land straight away, after any in progress.
      if (twist) {
        finish(twist);
        twist = null;
      }
      for (const move of [...queue.splice(0), ...moves]) finish(move);
      request();
    },
    setPose(pose) {
      turnTo(pose);
      velocity.yaw = velocity.pitch = 0;
      request();
    },
    get state() {
      return {
        twists, epoch, playing: broadcast.playing,
        pose: spin.toArray().slice(0, 4) as ScreenCubeState["pose"],
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      sight.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("resize", resize);
      motion?.removeEventListener("change", motionChanged);
      target?.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      delete canvas.dataset.dragging;
      canvas.style.touchAction = touchAction;
      broadcast.dispose();
      for (const mesh of [bodies, faces]) {
        mesh.geometry.dispose();
        (mesh.material as Material).dispose();
        mesh.dispose();
      }
      renderer.dispose();
    },
  };
}
