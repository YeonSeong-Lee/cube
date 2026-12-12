import { Quaternion } from "three";
import { createBroadcast } from "./broadcast";
import { stepCube, type CubeEffect, type CubeEvent, type CubeRules, type CubeState } from "./cube-machine";
import { createCube, settle, type Twist } from "./cube-state";
import { attachDrag } from "./drag";
import { isShown, startLifecycle, type Conditions } from "./lifecycle";
import { startLineup } from "./lineup";
import { resolveOptions, type Pose, type ScreenCubeOptions } from "./options";
import { startOrbit } from "./orbit";
import { createStage } from "./stage";
import { currentOf, progressOf, startTwist } from "./twister";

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
 * The five machines and how they move together are {@link stepCube}'s, a pure function over the
 * product of their states. This keeps that state, feeds it the page's events, and does what it asks:
 * the broadcast fills the sheet, and {@link createStage} draws.
 */
export function createScreenCube(canvas: HTMLCanvasElement, options: ScreenCubeOptions = {}): ScreenCube {
  const settings = resolveOptions(options);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  // Follows the visitor's setting while the page is open, until the caller decides.
  let followMotion = settings.reducedMotion === undefined;
  const { cubies, screens } = createCube();
  const rules: CubeRules = {
    drag: settings.drag ? { speed: settings.drag.speed, inertia: settings.drag.inertia } : false,
    twist: settings.twist,
    orbit: settings.drift,
    lineup: { ...settings.lineup, screens, program: settings.program, count: settings.sources.length },
  };
  let cube: CubeState = {
    life: startLifecycle({
      paused: false,
      onScreen: true,
      hidden: document.hidden,
      reducedMotion: settings.reducedMotion ?? motion.matches,
    }),
    drag: { kind: "idle" },
    twist: startTwist(),
    orbit: startOrbit({ ...settings.drift, drifting: settings.drift.enabled, pose: settings.pose }),
    lineup: startLineup(rules.lineup),
    controls: { spread: 0, twisting: settings.twist.enabled, drifting: settings.drift.enabled, draggable: true },
    clock: 0,
  };
  let frame = 0, last = 0, twists = 0, tuned = false;
  // The stage holds on to these, so they are kept in step with the state rather than made anew.
  const channels = [...cube.lineup.channels];
  const pose = new Quaternion(...cube.orbit.pose);

  const request = () => {
    if (isShown(cube.life.mode) && !frame) frame = requestAnimationFrame(render);
  };
  const broadcast = createBroadcast(settings.sources, {
    resolution: settings.resolution, crossOrigin: settings.crossOrigin, accent: settings.accent, changed: request,
  });
  const stage = createStage(canvas, {
    cubies, screens, sheet: broadcast.texture, grid: broadcast.grid, channels,
    look: settings.look, accent: settings.accent, bodyColor: settings.bodyColor,
    maxPixelRatio: settings.maxPixelRatio, spread: settings.spread,
  });

  // What each effect does out here.
  const perform: { [T in CubeEffect["type"]]: (effect: Extract<CubeEffect, { type: T }>) => void } = {
    land: ({ twist }) => {
      settle(cubies, twist);
      twists++;
      settings.onTwist?.(twist, twists);
    },
    lineup: ({ epoch }) => settings.onLineup?.(epoch),
    switch: ({ index, channel }) => {
      channels[index] = channel;
      stage.switchChannel(index, channel, cube.clock);
    },
    begin: () => { canvas.dataset.dragging = "true"; },
  };

  /** Moves the cube on by `event`, does what it asks, and what a new lifecycle mode calls for. */
  const send = (event: CubeEvent) => {
    const before = cube.life.mode;
    const result = stepCube(cube, event, rules);
    cube = result.state;
    pose.set(...cube.orbit.pose);
    for (const effect of result.effects) (perform[effect.type] as (effect: CubeEffect) => void)(effect);
    if (cube.drag.kind !== "dragging") delete canvas.dataset.dragging;
    if (event.type === "change" || event.type === "fail" || event.type === "dispose") entered(before);
    else if (event.type !== "frame") request();
  };

  const entered = (before: CubeState["life"]["mode"]) => {
    const mode = cube.life.mode;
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

  const render = (now: number) => {
    frame = 0;
    if (!isShown(cube.life.mode)) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const moving = cube.life.mode === "running";
    if (moving) send({ type: "frame", dt });
    broadcast.update();
    try {
      stage.draw({
        twist: currentOf(cube.twist), progress: progressOf(cube.twist), pose, spread: cube.controls.spread,
        // With motion reduced the screens hold one steady picture: fully warmed up, no flicker.
        time: moving ? cube.clock : 100,
      });
    } catch (error) {
      fail(error);
      return;
    }
    if (moving) frame = requestAnimationFrame(render);
  };

  const change = (conditions: Partial<Conditions>) => send({ type: "change", conditions });
  const fail = (error: unknown) => {
    if (cube.life.mode === "failed" || cube.life.mode === "disposed") return;
    send({ type: "fail" });
    settings.onError?.(error instanceof Error ? error : new Error(String(error)));
  };
  const drag = settings.drag && attachDrag({
    target: settings.drag.target ?? canvas, canvas, send: (pointer) => send({ type: "pointer", pointer }),
  });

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
      if (Object.keys(rest).length) send({ type: "controls", controls: rest });
      if (reducedMotion !== undefined) followMotion = false;
      const conditions: Partial<Conditions> = {};
      if (paused !== undefined) conditions.paused = paused;
      if (reducedMotion !== undefined) conditions.reducedMotion = reducedMotion;
      change(conditions);
    },
    twist(...moves) {
      send({ type: "twist", moves });
    },
    setPose(pose) {
      send({ type: "pose", pose });
    },
    get state() {
      return { twists, epoch: cube.lineup.epoch, playing: broadcast.playing, pose: [...cube.orbit.pose] as ScreenCubeState["pose"] };
    },
    dispose() {
      if (cube.life.mode === "disposed") return;
      send({ type: "dispose" });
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
