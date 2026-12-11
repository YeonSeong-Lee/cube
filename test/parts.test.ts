import { describe, expect, it } from "vitest";
import { createCube, type Twist } from "../src/cube-state";
import { createLineup } from "../src/lineup";
import { resolveOptions } from "../src/options";
import { createOrbit } from "../src/orbit";
import { createTwister, isTwist } from "../src/twister";

const up: Twist = { axis: 1, layer: 1, turns: 1 };
const back: Twist = { axis: 1, layer: 1, turns: -1 };
const run = (step: (dt: number) => void, seconds: number, dt = 1 / 60) => {
  for (let t = 0; t < seconds; t += dt) step(dt);
};

describe("resolveOptions", () => {
  it("fills in every default", () => {
    const settings = resolveOptions();
    expect(settings.sources).toHaveLength(6);
    expect(settings.twist).toMatchObject({ enabled: true, duration: 0.72, rest: 0.55 });
    expect(settings.drift).toEqual({ enabled: true, speed: 0.2, settle: 1.8 });
    expect(settings.drag).toMatchObject({ speed: 0.0075, inertia: true });
    expect(settings.lineup).toEqual({ every: 5.5, ripple: 1.4 });
    expect(settings.crossOrigin).toBe("anonymous");
  });

  it("turns `false` into off, and unusable numbers into the defaults", () => {
    const settings = resolveOptions({
      twist: false, drift: false, drag: false, lineup: false, crossOrigin: null,
      maxPixelRatio: -1, spreadShape: { distance: Number.NaN },
    });
    expect(settings.twist.enabled).toBe(false);
    expect(settings.drift.enabled).toBe(false);
    expect(settings.drag).toBeNull();
    expect(settings.lineup.every).toBe(Infinity);
    expect(settings.crossOrigin).toBeNull();
    expect(settings.maxPixelRatio).toBe(1.75);
    expect(settings.spread.distance).toBe(2.8);
    expect(resolveOptions({ twist: { duration: 0, rest: -3 } }).twist).toMatchObject({ duration: 0.72, rest: 0 });
  });

  it("refuses an empty line-up of sources", () => {
    expect(() => resolveOptions({ sources: [] })).toThrow(/at least one/);
  });
});

describe("twister", () => {
  const make = (options: Partial<Parameters<typeof createTwister>[1]> = {}) => {
    const log: number[] = [];
    const twister = createTwister(createCube().cubies, {
      duration: 0.5, rest: 0.25, delay: 0, next: () => up, onTwist: (_twist, count) => log.push(count), ...options,
    });
    return { twister, log };
  };

  it("turns at the pace it was given", () => {
    const { twister, log } = make();
    run((dt) => twister.step(dt, true), 3);
    // Each turn is 0.5 s and each rest 0.25 s: four in three seconds.
    expect(twister.count).toBe(4);
    expect(log).toEqual([1, 2, 3, 4]);
  });

  it("makes no random turns when told not to, but still plays the ones asked for, in order", () => {
    const seen: Twist[] = [];
    const { twister } = make({ onTwist: (twist) => seen.push(twist) });
    twister.enqueue([up, { axis: 4 } as unknown as Twist, back]);
    run((dt) => twister.step(dt, false), 3);
    expect(seen).toEqual([up, back]);
  });

  it("lands everything at once when flushed", () => {
    const { twister } = make();
    run((dt) => twister.step(dt, true), 0.2);
    expect(twister.current).toEqual(up);
    twister.enqueue([back]);
    twister.flush([up]);
    expect(twister.current).toBeNull();
    expect(twister.count).toBe(3);
  });

  it("skips a `next` that hands back something that is not a turn", () => {
    const { twister } = make({ next: () => null as unknown as Twist });
    run((dt) => twister.step(dt, true), 2);
    expect(twister.count).toBe(0);
    expect(isTwist(up)).toBe(true);
    expect(isTwist({ axis: 1, layer: 2, turns: 1 } as unknown as Twist)).toBe(false);
  });
});

describe("orbit", () => {
  it("drifts at its idle speed, and eases a fling back to it", () => {
    const orbit = createOrbit({ speed: 0.5, settle: 2, drifting: true });
    expect(orbit.velocity.yaw).toBe(0.5);
    orbit.fling(100, -100);
    expect(orbit.velocity).toEqual({ yaw: 9, pitch: -9 });
    run((dt) => orbit.step(dt, true), 5);
    expect(orbit.velocity.yaw).toBeCloseTo(0.5, 1);
    expect(orbit.velocity.pitch).toBeCloseTo(0, 1);
  });

  it("comes to rest without drifting", () => {
    const orbit = createOrbit({ speed: 0.5, settle: 2, drifting: false });
    const before = orbit.pose;
    run((dt) => orbit.step(dt, false), 1);
    orbit.pose.forEach((value, index) => expect(value).toBeCloseTo(before[index], 12));
  });

  it("takes a pose, normalised, and ignores one that is not a quaternion", () => {
    const orbit = createOrbit({ speed: 1, settle: 1, drifting: true, pose: [0, 2, 0, 2] });
    expect(orbit.pose.map((value) => Number(value.toFixed(4)))).toEqual([0, 0.7071, 0, 0.7071]);
    orbit.setPose([0, 0, 0, 0]);
    orbit.setPose([Number.NaN, 0, 0, 1]);
    expect(orbit.pose[1]).toBeCloseTo(0.7071, 4);
    orbit.setPose([0, 0, 0, 1]);
    expect(orbit.pose).toEqual([0, 0, 0, 1]);
    expect(orbit.velocity).toEqual({ yaw: 0, pitch: 0 });
  });
});

describe("lineup", () => {
  const { screens } = createCube();
  const program = (screen: { face: number }, epoch: number, count: number) => (screen.face + epoch) % count;

  it("starts every screen on its first channel and switches them all by the end of the ripple", () => {
    const epochs: number[] = [];
    const lineup = createLineup(screens, { program, count: 6, every: 1, ripple: 0.5, onLineup: (e) => epochs.push(e) });
    expect(lineup.channels.slice(0, 3)).toEqual(screens.slice(0, 3).map((screen) => screen.face));
    const switched = new Set<number>();
    for (let clock = 0; clock < 1.6; clock += 1 / 60)
      for (const { index } of lineup.step(clock)) switched.add(index);
    expect(epochs).toEqual([1]);
    expect(switched.size).toBe(54);
    expect(lineup.channels.every((channel, index) => channel === (screens[index].face + 1) % 6)).toBe(true);
  });

  it("cuts at once with no ripple, and never moves on with `every` at Infinity", () => {
    const cut = createLineup(screens, { program, count: 6, every: 1, ripple: 0 });
    expect(cut.step(1)).toHaveLength(54);
    const still = createLineup(screens, { program, count: 6, every: Infinity, ripple: 1 });
    expect(still.step(1e6)).toHaveLength(0);
    expect(still.epoch).toBe(0);
  });
});
