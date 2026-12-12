import { describe, expect, it } from "vitest";
import { createCube } from "../src/cube-state";
import { startLineup, stepLineup, type LineupRules, type LineupState } from "../src/lineup";

const { screens } = createCube();
const rules: LineupRules = {
  screens, count: 6, every: 1, ripple: 0.5,
  program: (screen, epoch, count) => (screen.face + epoch) % count,
};
const tick = (state: LineupState, clock: number) => stepLineup(state, { type: "tick", clock }, rules);

describe("stepLineup", () => {
  it("shows the first line-up and stays put until the epoch turns over", () => {
    const start = startLineup(rules);
    expect(start).toMatchObject({ kind: "showing", epoch: 0 });
    expect(tick(start, 0.99).effects).toEqual([]);
  });

  it("ripples into a new line-up, one screen at a time, then shows it", () => {
    let { state, effects } = tick(startLineup(rules), 1);
    expect(effects[0]).toEqual({ type: "lineup", epoch: 1 });
    expect(state.kind).toBe("rippling");
    const switched = new Set(effects.flatMap((e) => (e.type === "switch" ? [e.index] : [])));
    for (let clock = 1; state.kind === "rippling" && clock < 1.6; clock += 0.05) {
      ({ state, effects } = tick(state, clock));
      for (const e of effects) if (e.type === "switch") switched.add(e.index);
    }
    expect(state.kind).toBe("showing");
    expect(switched.size).toBe(54);
    expect(state.channels.every((channel, index) => channel === (screens[index].face + 1) % 6)).toBe(true);
  });

  it("works the switches out anew when an epoch turns over mid-ripple", () => {
    // Halfway through the ripple to epoch 1, some screens have switched and some have not.
    const rippling = tick(tick(startLineup(rules), 1).state, 1.25).state;
    const moved = rippling.channels.flatMap((channel, index) => (channel !== screens[index].face ? [index] : []));
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.length).toBeLessThan(54);
    // Epoch 6 puts every screen back on its first channel: only those that moved have to switch back.
    const { state, effects } = tick(rippling, 6.001);
    expect(effects[0]).toEqual({ type: "lineup", epoch: 6 });
    const owed = state.kind === "rippling" ? state.pending.map((change) => change.index) : [];
    const now = effects.flatMap((e) => (e.type === "switch" ? [e.index] : []));
    expect([...owed, ...now].sort((x, y) => x - y)).toEqual(moved);
  });

  it("cuts at once with no ripple, and never moves on with `every` at Infinity", () => {
    const cut = stepLineup(startLineup(rules), { type: "tick", clock: 1 }, { ...rules, ripple: 0 });
    expect(cut.state.kind).toBe("showing");
    expect(cut.effects.filter((e) => e.type === "switch")).toHaveLength(54);
    const never = { ...rules, every: Infinity };
    expect(stepLineup(startLineup(never), { type: "tick", clock: 1e6 }, never).effects).toEqual([]);
  });
});
