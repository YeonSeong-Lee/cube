import { describe, expect, it } from "vitest";
import { stepDrag, type DragEffect, type DragEvent, type DragState } from "../src/drag";

const rules = { speed: 0.01, inertia: true };
const idle: DragState = { kind: "idle" };
const down = (x = 0, y = 0, scrolls = false, id = 1): DragEvent => ({ type: "down", id, x, y, time: 0, scrolls });
const move = (x: number, y: number, time = 100, id = 1): DragEvent => ({ type: "move", id, x, y, time });
const up = (id = 1): DragEvent => ({ type: "up", id });

/** Runs `events` from idle; the final state and every effect along the way. */
const run = (events: DragEvent[], given = rules) => {
  let state: DragState = idle;
  const effects: DragEffect[] = [];
  for (const event of events) {
    const result = stepDrag(state, event, given);
    state = result.state;
    effects.push(...result.effects);
  }
  return { state, types: effects.map((effect) => effect.type), effects };
};

describe("drag state machine", () => {
  it("waits on a press until the pointer has moved 4px", () => {
    expect(run([down()]).state.kind).toBe("pressed");
    expect(run([down(), move(2, 2)])).toMatchObject({ state: { kind: "pressed" }, types: [] });
    expect(run([down(), move(5, 0)])).toMatchObject({ state: { kind: "dragging" }, types: ["begin", "turn"] });
  });

  it("turns by speed × pixels, and flings at that over the time between moves", () => {
    const { effects } = run([down(), move(10, -20, 500)]);
    expect(effects[1]).toEqual({ type: "turn", yaw: 0.1, pitch: -0.2, yawRate: 0.2, pitchRate: -0.4 });
    const next = run([down(), move(10, 0, 100), move(30, 0, 100)]).effects.at(-1)!;
    // Two moves at the same instant are taken as 8 ms apart, not zero.
    expect(next).toMatchObject({ yaw: 0.2, yawRate: 0.2 / 0.008 });
  });

  it("hands a mostly vertical touch to the page, but not a mouse or a sideways touch", () => {
    expect(run([down(0, 0, true), move(1, 10)])).toMatchObject({ state: { kind: "idle" }, types: [] });
    expect(run([down(0, 0, true), move(10, 1)]).state.kind).toBe("dragging");
    expect(run([down(0, 0, false), move(1, 10)]).state.kind).toBe("dragging");
    // Once a drag is under way, going vertical no longer gives it up.
    expect(run([down(0, 0, true), move(10, 0), move(10, 40)]).state.kind).toBe("dragging");
  });

  it("ends on letting go, stopping the cube only without inertia", () => {
    expect(run([down(), move(10, 0), up()]).effects.at(-1)).toEqual({ type: "end", stop: false });
    expect(run([down(), move(10, 0), up()], { ...rules, inertia: false }).effects.at(-1)).toEqual({ type: "end", stop: true });
    // A press that never became a drag ends quietly.
    expect(run([down(), up()])).toMatchObject({ state: { kind: "idle" }, types: [] });
  });

  it("follows one pointer: others are ignored until it lets go", () => {
    const { state, types } = run([down(0, 0, false, 1), move(10, 0), down(50, 50, false, 2), move(90, 90, 200, 2), up(2)]);
    expect(state).toMatchObject({ kind: "dragging", id: 1 });
    expect(types).toEqual(["begin", "turn"]);
  });

  it("drops a drag when cancelled, without stopping the cube", () => {
    expect(run([down(), move(10, 0), { type: "cancel" }], { ...rules, inertia: false }))
      .toMatchObject({ state: { kind: "idle" }, types: ["begin", "turn", "end"], effects: [{}, {}, { stop: false }] });
    expect(run([down(), { type: "cancel" }])).toMatchObject({ state: { kind: "idle" }, types: [] });
  });

  it("ignores moves and lifts with no press", () => {
    expect(run([move(10, 0), up()])).toMatchObject({ state: { kind: "idle" }, types: [] });
  });
});
