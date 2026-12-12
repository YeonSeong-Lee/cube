import { describe, expect, it } from "vitest";
import { stepCube, type CubeEffect, type CubeEvent, type CubeRules, type CubeState } from "../src/cube-machine";
import { createCube, type Twist } from "../src/cube-state";
import { isFinal, isShown, startLifecycle, type Conditions } from "../src/lifecycle";
import { startLineup } from "../src/lineup";
import { startOrbit } from "../src/orbit";
import { startTwist } from "../src/twister";

/*
 * A model check of the product of the five machines. The continuous parts of a state (the clock, the pose,
 * how far a turn has got) are abstracted away: two states count as one when they agree on every mode,
 * every condition and control, and how many turns are queued (0, 1, or more). That leaves a finite space,
 * which a breadth-first search covers from the start state under every event below, checking each step.
 * The first concrete state to reach an abstract one stands for it, so this explores, not proves.
 */

const right: Twist = { axis: 0, layer: 1, turns: -1 };
const { screens } = createCube();
const rules: CubeRules = {
  drag: { speed: 0.01, inertia: true },
  twist: { duration: 0.5, rest: 0.25, next: () => right },
  orbit: { speed: 0.5, settle: 2 },
  lineup: { screens, count: 6, every: 0.5, ripple: 0.2, program: (screen, epoch, count) => (screen.face + epoch) % count },
};
const shown: Conditions = { paused: false, onScreen: true, hidden: false, reducedMotion: false };
const start: CubeState = {
  life: startLifecycle(shown),
  drag: { kind: "idle" },
  twist: startTwist(0),
  orbit: startOrbit({ ...rules.orbit, drifting: true }),
  lineup: startLineup(rules.lineup),
  controls: { spread: 0, twisting: true, drifting: true, draggable: true },
  clock: 0,
};

const events: Record<string, CubeEvent> = {};
for (const key of ["paused", "hidden", "reducedMotion", "onScreen"] as const)
  for (const value of [true, false]) events[`${key}=${value}`] = { type: "change", conditions: { [key]: value } };
for (const key of ["twisting", "drifting", "draggable"] as const)
  for (const value of [true, false]) events[`${key}=${value}`] = { type: "controls", controls: { [key]: value } };
Object.assign(events, {
  frame: { type: "frame", dt: 0.2 },
  fail: { type: "fail" },
  dispose: { type: "dispose" },
  down: { type: "pointer", pointer: { type: "down", id: 1, x: 0, y: 0, time: 0, scrolls: false } },
  "move-out": { type: "pointer", pointer: { type: "move", id: 1, x: 40, y: 0, time: 16 } },
  "move-back": { type: "pointer", pointer: { type: "move", id: 1, x: 0, y: 0, time: 32 } },
  up: { type: "pointer", pointer: { type: "up", id: 1 } },
  twist: { type: "twist", moves: [right] },
  pose: { type: "pose", pose: [0, 0, 0, 1] },
} satisfies Record<string, CubeEvent>);

const abstract = (state: CubeState) => JSON.stringify([
  state.life.mode, state.life.conditions, { ...state.controls, spread: 0 },
  state.drag.kind, state.twist.kind, Math.min(state.twist.queue.length, 2), state.orbit.kind, state.lineup.kind,
]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Each invariant looks at one step and says what is wrong with it, if anything. */
type Invariant = (before: CubeState, event: CubeEvent, after: CubeState, effects: readonly CubeEffect[]) => boolean;
const invariants: Record<string, Invariant> = {
  "failed and disposed are never left, but for failed → disposed": (before, _, after) =>
    !isFinal(before.life.mode) || after.life.mode === before.life.mode || after.life.mode === "disposed",
  "a final cube does not move: no turn, pose, channel or effect changes": (before, _, after, effects) =>
    !isFinal(before.life.mode) ||
    (same(before.twist, after.twist) && same(before.orbit, after.orbit) && same(before.lineup, after.lineup) && !effects.length),
  "a drag is under way only on a cube on show that is draggable": (_, __, after) =>
    after.drag.kind === "idle" || (isShown(after.life.mode) && after.controls.draggable),
  "time stands still unless running": (before, event, after, effects) =>
    event.type !== "frame" || before.life.mode === "running" || (same(before, after) && !effects.length),
  "a drag holds the whole cube's own turning": (before, event, after) =>
    event.type !== "frame" || before.drag.kind === "idle" || same(before.orbit, after.orbit),
};

interface Found { invariant: string; trace: string[] }

function explore(limit = 2_000_000) {
  const seen = new Map<string, { state: CubeState; trace: string[] }>([[abstract(start), { state: start, trace: [] }]]);
  const queue = [abstract(start)];
  const found = new Map<string, Found>();
  let steps = 0;
  while (queue.length && steps < limit) {
    const { state, trace } = seen.get(queue.shift()!)!;
    for (const [name, event] of Object.entries(events)) {
      steps++;
      const { state: after, effects } = stepCube(state, event, rules);
      for (const [invariant, holds] of Object.entries(invariants))
        if (!found.has(invariant) && !holds(state, event, after, effects))
          found.set(invariant, { invariant, trace: [...trace, name] });
      const key = abstract(after);
      if (!seen.has(key)) {
        seen.set(key, { state: after, trace: [...trace, name] });
        queue.push(key);
      }
    }
  }
  return { states: seen.size, steps, done: queue.length === 0, found: [...found.values()] };
}

describe("the cube as a product automaton", () => {
  const result = explore();

  it("covers every reachable abstract state", () => {
    expect(result.done).toBe(true);
    expect(result.states).toBeGreaterThan(100);
  });

  it("keeps every invariant on every step", () => {
    // A failure shows the shortest run of events from the start that breaks each invariant.
    expect(result.found).toEqual([]);
  });
});
