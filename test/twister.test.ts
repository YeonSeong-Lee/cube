import { describe, expect, it } from "vitest";
import type { Twist } from "../src/cube-state";
import { isTwist, progressOf, startTwist, stepTwist, type TwistEvent, type TwistRules, type TwistState } from "../src/twister";

const up: Twist = { axis: 1, layer: 1, turns: 1 };
const right: Twist = { axis: 0, layer: 1, turns: -1 };
const front: Twist = { axis: 2, layer: 1, turns: -1 };
const rules: TwistRules = { duration: 0.5, rest: 0.25, next: () => up };
const resting = (wait = 0, queue: Twist[] = []): TwistState => ({ kind: "resting", wait, queue, previous: null });
const tick = (dt: number, random = true): TwistEvent => ({ type: "tick", dt, random });

describe("stepTwist", () => {
  it("counts the rest down only while random turns may start, then begins one", () => {
    expect(stepTwist(resting(0.3), tick(0.2, false), rules).state).toEqual(resting(0.3));
    expect(stepTwist(resting(0.3), tick(0.2), rules).state).toMatchObject({ kind: "resting", wait: expect.closeTo(0.1) });
    expect(stepTwist(resting(0.1), tick(0.2), rules).state).toMatchObject({ kind: "turning", twist: up, amount: 0 });
  });

  it("starts an asked-for turn at once, random or not", () => {
    const { state } = stepTwist(resting(9, [right, front]), tick(0.01, false), rules);
    expect(state).toMatchObject({ kind: "turning", twist: right, queue: [front] });
  });

  it("lands when the turn is through, rests, and keeps what was queued meanwhile", () => {
    let { state } = stepTwist(resting(0), tick(0.01), rules);
    state = stepTwist(state, { type: "enqueue", moves: [right] }, rules).state;
    const half = stepTwist(state, tick(0.25), rules);
    expect(half.state).toMatchObject({ kind: "turning", amount: 0.5 });
    expect(half.effects).toEqual([]);
    const done = stepTwist(half.state, tick(0.25), rules);
    expect(done.effects).toEqual([{ type: "land", twist: up }]);
    expect(done.state).toEqual({ kind: "resting", wait: 0.25, queue: [right], previous: up });
  });

  it("flushes the turn under way, then the queue, then the moves given, in that order", () => {
    const turning: TwistState = { kind: "turning", twist: up, amount: 0.4, queue: [right], previous: null };
    const bad = { axis: 7 } as unknown as Twist;
    const { state, effects } = stepTwist(turning, { type: "flush", moves: [bad, front] }, rules);
    expect(effects.map((e) => e.twist)).toEqual([up, right, front]);
    expect(state).toEqual({ kind: "resting", wait: 0.25, queue: [], previous: front });
  });

  it("rests again when `next` hands back something that is not a turn", () => {
    const broken = { ...rules, next: () => null as unknown as Twist };
    expect(stepTwist(resting(0), tick(0.1), broken).state).toEqual(resting(0.25));
  });

  it("turns at the pace it was given, and plays asked-for turns in order without random ones", () => {
    const landed = (state: TwistState, random: boolean, seconds: number) => {
      const seen: Twist[] = [];
      for (let t = 0; t < seconds; t += 1 / 60) {
        const step = stepTwist(state, tick(1 / 60, random), rules);
        state = step.state;
        seen.push(...step.effects.map((effect) => effect.twist));
      }
      return seen;
    };
    // Each turn is 0.5 s and each rest 0.25 s: four in three seconds.
    expect(landed(startTwist(0), true, 3)).toHaveLength(4);
    const asked = stepTwist(startTwist(0), { type: "enqueue", moves: [right, { axis: 4 } as unknown as Twist, front] }, rules);
    expect(landed(asked.state, false, 3)).toEqual([right, front]);
  });

  it("tells a real quarter turn from anything else, and eases the progress of one", () => {
    expect(isTwist(up)).toBe(true);
    expect(isTwist({ axis: 1, layer: 2, turns: 1 } as unknown as Twist)).toBe(false);
    expect(progressOf(resting())).toBe(0);
    expect(progressOf({ kind: "turning", twist: up, amount: 0.5, queue: [], previous: null })).toBeCloseTo(0.5);
    expect(progressOf({ kind: "turning", twist: up, amount: 0.25, queue: [], previous: null })).toBeLessThan(0.25);
  });
});
