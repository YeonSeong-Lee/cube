import { createBroadcast } from "./broadcast";
import { createCube, type Twist } from "./cube-state";
import { attachDrag } from "./drag";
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
 * pointer, the broadcast fills the sheet, and {@link createStage} draws.
 */
export function createScreenCube(canvas: HTMLCanvasElement, options: ScreenCubeOptions = {}): ScreenCube {
  const settings = resolveOptions(options);
  let input: ScreenCubeInput = {
    paused: false,
    spread: 0,
    reducedMotion: settings.reducedMotion ?? matchMedia("(prefers-reduced-motion: reduce)").matches,
    twisting: settings.twist.enabled,
    drifting: settings.drift.enabled,
    draggable: true,
  };
  let disposed = false, frame = 0, last = 0, clock = 0, onScreen = true;

  const { cubies, screens } = createCube();
  const twister = createTwister(cubies, { ...settings.twist, onTwist: settings.onTwist });
  const orbit = createOrbit({ ...settings.drift, pose: settings.pose, drifting: input.drifting });
  const lineup = createLineup(screens, {
    ...settings.lineup, program: settings.program, count: settings.sources.length, onLineup: settings.onLineup,
  });
  const request = () => {
    if (!disposed && !frame) frame = requestAnimationFrame(render);
  };
  const broadcast = createBroadcast(settings.sources, {
    resolution: settings.resolution, crossOrigin: settings.crossOrigin, accent: settings.accent, changed: request,
  });
  const stage = createStage(canvas, {
    cubies, screens, sheet: broadcast.texture, grid: broadcast.grid, channels: lineup.channels,
    look: settings.look, accent: settings.accent, bodyColor: settings.bodyColor,
    maxPixelRatio: settings.maxPixelRatio, spread: settings.spread,
  });

  const shown = () => !input.paused && onScreen && !document.hidden;
  const drag = settings.drag && attachDrag({
    ...settings.drag, target: settings.drag.target ?? canvas, canvas, orbit,
    allowed: () => shown() && input.draggable,
    moved: request,
  });

  const render = (now: number) => {
    frame = 0;
    if (disposed || !shown()) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const moving = !input.reducedMotion;
    if (moving) {
      clock += dt;
      twister.step(dt, input.twisting);
      if (!drag?.active) orbit.step(dt, input.drifting);
      for (const { index, channel } of lineup.step(clock)) stage.switchChannel(index, channel, clock);
    }
    broadcast.setPlaying(moving);
    broadcast.update();
    try {
      stage.draw({
        twist: twister.current, progress: twister.progress, pose: orbit.quaternion, spread: input.spread,
        // With motion reduced the screens hold one steady picture: fully warmed up, no flicker.
        time: moving ? clock : 100,
      });
    } catch (error) {
      fail(error);
      return;
    }
    if (moving) frame = requestAnimationFrame(render);
  };
  const halt = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    broadcast.setPlaying(false);
  };
  const fail = (error: unknown) => {
    halt();
    settings.onError?.(error instanceof Error ? error : new Error(String(error)));
  };

  // Recordings are asked for only once the cube is on show and moving, and never on a metered connection.
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  let tuned = false;
  const sync = () => {
    if (!shown()) return halt();
    if (!tuned && !input.reducedMotion) {
      tuned = true;
      const small = matchMedia("(max-width: 760px), (pointer: coarse)").matches;
      broadcast.start(settings.maxVideos ?? (connection?.saveData ? 0 : small ? 3 : Infinity));
    }
    last = performance.now();
    request();
  };

  const resize = () => {
    if (stage.resize(settings.layout)) sync();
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
  const motion = settings.reducedMotion === undefined ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  const motionChanged = () => { input = { ...input, reducedMotion: motion!.matches }; sync(); };
  motion?.addEventListener("change", motionChanged);
  resize();

  return {
    update(next) {
      input = { ...input, ...next };
      if (next.reducedMotion !== undefined) motion?.removeEventListener("change", motionChanged);
      if (next.draggable === false) drag?.cancel();
      sync();
    },
    twist(...moves) {
      if (disposed) return;
      // Nothing animates with motion reduced, so the turns land straight away, after any in progress.
      if (input.reducedMotion) twister.flush(moves);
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
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      sight.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("resize", resize);
      motion?.removeEventListener("change", motionChanged);
      drag?.detach();
      broadcast.dispose();
      stage.dispose();
    },
  };
}
