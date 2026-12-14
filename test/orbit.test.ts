import { describe, expect, it } from "vitest";
import { startOrbit, stepOrbit, type OrbitEvent, type OrbitRules, type OrbitState } from "../src/orbit";

const rules: OrbitRules = { speed: 0.5, settle: 2 };
const front = [0, 0, 0, 1] as const;
const tick = (drifting: boolean, dt = 1 / 60): OrbitEvent => ({ type: "tick", dt, drifting });
const run = (state: OrbitState, event: OrbitEvent, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) state = stepOrbit(state, event, rules).state;
  return state;
};

describe("stepOrbit", () => {
  it("drifts at the idle speed without leaving the mode", () => {
    const state = stepOrbit({ kind: "drifting", pose: front }, tick(true, 1), rules).state;
    expect(state.kind).toBe("drifting");
    // Half a radian about the vertical.
    expect(state.pose[1]).toBeCloseTo(Math.sin(0.25), 10);
  });

  it("coasts after a fling, clamped, and lands back in drifting or resting", () => {
    const flung = stepOrbit({ kind: "drifting", pose: front }, { type: "fling", yaw: 100, pitch: -1 }, rules).state;
    expect(flung).toMatchObject({ kind: "coasting", yaw: 9, pitch: -1 });
    expect(run(flung, tick(true), 10).kind).toBe("drifting");
    expect(run(flung, tick(false), 10).kind).toBe("resting");
  });

  it("eases into drifting when switched on, and out of it when switched off", () => {
    const starting = stepOrbit({ kind: "resting", pose: front }, tick(true), rules).state;
    if (starting.kind !== "coasting") throw new Error(`expected coasting, got ${starting.kind}`);
    expect(starting.yaw).toBeGreaterThan(0);
    expect(starting.yaw).toBeLessThan(rules.speed);
    expect(stepOrbit({ kind: "drifting", pose: front }, tick(false), rules).state.kind).toBe("coasting");
    expect(stepOrbit({ kind: "resting", pose: front }, tick(false), rules).state).toEqual({ kind: "resting", pose: front });
  });

  it("stops on `stop` or a usable pose, and ignores a pose that is not one", () => {
    const coasting: OrbitState = { kind: "coasting", pose: front, yaw: 3, pitch: 1 };
    expect(stepOrbit(coasting, { type: "stop" }, rules).state).toEqual({ kind: "resting", pose: front });
    expect(stepOrbit(coasting, { type: "pose", pose: [0, 2, 0, 0] }, rules).state).toEqual({ kind: "resting", pose: [0, 1, 0, 0] });
    expect(stepOrbit(coasting, { type: "pose", pose: [0, 0, 0, 0] }, rules).state).toBe(coasting);
  });

  it("turns by a drag in any mode without changing the mode", () => {
    for (const state of [
      { kind: "drifting", pose: front }, { kind: "resting", pose: front }, { kind: "coasting", pose: front, yaw: 1, pitch: 0 },
    ] as OrbitState[]) {
      const next = stepOrbit(state, { type: "rotate", yaw: 0.2, pitch: 0 }, rules).state;
      expect(next.kind).toBe(state.kind);
      expect(next.pose[1]).toBeCloseTo(Math.sin(0.1), 10);
    }
  });

  it("starts drifting toward a corner, or facing a usable pose at rest without drifting", () => {
    const corner = startOrbit({ ...rules, drifting: true });
    expect(corner.kind).toBe("drifting");
    expect(corner.pose).not.toEqual(front);
    const posed = startOrbit({ ...rules, drifting: false, pose: [0, 2, 0, 2] });
    expect(posed.kind).toBe("resting");
    posed.pose.forEach((value, index) => expect(value).toBeCloseTo([0, Math.SQRT1_2, 0, Math.SQRT1_2][index], 12));
    expect(startOrbit({ ...rules, drifting: false, pose: [0, 0, 0, 0] }).pose).toEqual(corner.pose);
  });
});
