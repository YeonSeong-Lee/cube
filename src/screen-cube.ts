import { createBroadcast } from "./broadcast";
import { createCube, type Twist } from "./cube-state";
import { attachDrag } from "./drag";
import { isShown, startLifecycle, transition, type Conditions, type LifecycleEvent } from "./lifecycle";
import { createLineup } from "./lineup";
import { resolveOptions, type Pose, type ScreenCubeOptions } from "./options";
import { createOrbit } from "./orbit";
import { createStage } from "./stage";
import { createTwister } from "./twister";

export type { ScreenCubeOptions } from "./options";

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
  setPose(pose: Pose): void;
  /** Releases the renderer, listeners, textures and videos. The canvas is left in the page. */
  dispose(): void;
}

/**
 * Starts a cube drawing on `canvas`. Throws if `sources` is empty or the browser can give it no WebGL.
 *
 * This puts the parts together and decides when they run: {@link createTwister} turns the slices,
 * {@link createOrbit} the whole cube, {@link createLineup} picks channels, {@link attachDrag} reads the
 * pointer, the broadcast fills the sheet, and {@link createStage} draws. When anything runs at all is
 * the lifecycle's to say; see {@link transition}.
 */
export function createScreenCube(canvas: HTMLCanvasElement, options: ScreenCubeOptions = {}): ScreenCube {
  const settings = resolveOptions(options);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  // Follows the visitor's setting while the page is open, until the caller decides.
  let followMotion = settings.reducedMotion === undefined;
  let life = startLifecycle({
    paused: false,
    onScreen: true,
    hidden: document.hidden,
    reducedMotion: settings.reducedMotion ?? motion.matches,
  });
  let controls = { spread: 0, twisting: settings.twist.enabled, drifting: settings.drift.enabled, draggable: true };
  let frame = 0, last = 0, clock = 0, tuned = false;

  const { cubies, screens } = createCube();
  const twister = createTwister(cubies, { ...settings.twist, onTwist: settings.onTwist });
  const orbit = createOrbit({ ...settings.drift, pose: settings.pose, drifting: controls.drifting });
  const lineup = createLineup(screens, {
    ...settings.lineup, program: settings.program, count: settings.sources.length, onLineup: settings.onLineup,
  });
  const request = () => {
    if (isShown(life.mode) && !frame) frame = requestAnimationFrame(render);
  };
  const broadcast = createBroadcast(settings.sources, {
    resolution: settings.resolution, crossOrigin: settings.crossOrigin, accent: settings.accent, changed: request,
  });
  const stage = createStage(canvas, {
    cubies, screens, sheet: broadcast.texture, grid: broadcast.grid, channels: lineup.channels,
    look: settings.look, accent: settings.accent, bodyColor: settings.bodyColor,
    maxPixelRatio: settings.maxPixelRatio, spread: settings.spread,
  });
  const drag = settings.drag && attachDrag({
    ...settings.drag, target: settings.drag.target ?? canvas, canvas, orbit,
    allowed: () => isShown(life.mode) && controls.draggable,
    moved: request,
  });

  const render = (now: number) => {
    frame = 0;
    if (!isShown(life.mode)) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const moving = life.mode === "running";
    if (moving) {
      clock += dt;
      twister.step(dt, controls.twisting);
      if (!drag?.active) orbit.step(dt, controls.drifting);
      for (const { index, channel } of lineup.step(clock)) stage.switchChannel(index, channel, clock);
    }
    broadcast.update();
    try {
      stage.draw({
        twist: twister.current, progress: twister.progress, pose: orbit.quaternion, spread: controls.spread,
        // With motion reduced the screens hold one steady picture: fully warmed up, no flicker.
        time: moving ? clock : 100,
      });
    } catch (error) {
      fail(error);
      return;
    }
    if (moving) frame = requestAnimationFrame(render);
  };

  /** Moves the lifecycle on, and does what entering the new mode asks for. */
  const dispatch = (event: LifecycleEvent) => {
    const before = life.mode;
    life = transition(life, event);
    const mode = life.mode;
    if (!isShown(mode)) {
      cancelAnimationFrame(frame);
      frame = 0;
      broadcast.setPlaying(false);
      return;
    }
    // Recordings are asked for only once the cube is on show and moving, and never on a metered connection.
    if (mode === "running" && !tuned) {
      tuned = true;
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      const small = matchMedia("(max-width: 760px), (pointer: coarse)").matches;
      broadcast.start(settings.maxVideos ?? (connection?.saveData ? 0 : small ? 3 : Infinity));
    }
    broadcast.setPlaying(mode === "running");
    // Time spent away from the screen is not caught up on.
    if (before !== mode) last = performance.now();
    request();
  };
  const change = (conditions: Partial<Conditions>) => dispatch({ type: "change", conditions });
  const fail = (error: unknown) => {
    if (life.mode === "failed" || life.mode === "disposed") return;
    dispatch({ type: "fail" });
    settings.onError?.(error instanceof Error ? error : new Error(String(error)));
  };

  const resize = () => {
    if (stage.resize(settings.layout)) change({});
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  // A cube scrolled out of sight costs nothing.
  const sight = new IntersectionObserver((entries) => change({ onScreen: entries[entries.length - 1].isIntersecting }));
  sight.observe(canvas);
  const lost = (event: Event) => {
    event.preventDefault();
    fail(new Error("screen-cube: the WebGL context was lost"));
  };
  const visibility = () => change({ hidden: document.hidden });
  const motionChanged = () => {
    if (followMotion) change({ reducedMotion: motion.matches });
  };
  canvas.addEventListener("webglcontextlost", lost);
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("resize", resize);
  motion.addEventListener("change", motionChanged);
  // Nothing is drawn until the canvas has a size; the first resize with one starts the cube.
  resize();

  return {
    update({ paused, reducedMotion, ...rest }) {
      controls = { ...controls, ...rest };
      if (rest.draggable === false) drag?.cancel();
      if (reducedMotion !== undefined) followMotion = false;
      const conditions: Partial<Conditions> = {};
      if (paused !== undefined) conditions.paused = paused;
      if (reducedMotion !== undefined) conditions.reducedMotion = reducedMotion;
      change(conditions);
    },
    twist(...moves) {
      if (life.mode === "failed" || life.mode === "disposed") return;
      // Nothing animates with motion reduced, so the turns land straight away, after any in progress.
      if (life.conditions.reducedMotion) twister.flush(moves);
      else twister.enqueue(moves);
      request();
    },
    setPose(pose) {
      orbit.setPose(pose);
      request();
    },
    get state() {
      return { twists: twister.count, epoch: lineup.epoch, playing: broadcast.playing, pose: orbit.pose };
    },
    dispose() {
      if (life.mode === "disposed") return;
      dispatch({ type: "dispose" });
      observer.disconnect();
      sight.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", resize);
      motion.removeEventListener("change", motionChanged);
      drag?.detach();
      broadcast.dispose();
      stage.dispose();
    },
  };
}
