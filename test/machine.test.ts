import { describe, expect, it } from "vitest";
import { machine, to } from "../src/machine";

type Light = { kind: "off" } | { kind: "on"; level: number };
type Press = { type: "toggle" } | { type: "dim"; by: number } | { type: "noop" };

const light = machine<Light, "kind", Press, number, string>("kind", {
  off: { toggle: (_, __, level) => to<Light, string>({ kind: "on", level }, "lit") },
  on: {
    toggle: () => to({ kind: "off" }),
    dim: (state, event) => to({ kind: "on", level: state.level - event.by }),
  },
});

describe("machine", () => {
  it("runs the entry for the state and event, passing the context", () => {
    expect(light({ kind: "off" }, { type: "toggle" }, 7)).toEqual({ state: { kind: "on", level: 7 }, effects: ["lit"] });
    expect(light({ kind: "on", level: 5 }, { type: "dim", by: 2 }, 0).state).toEqual({ kind: "on", level: 3 });
  });

  it("leaves a pair the table leaves out where it is, with no effects", () => {
    const off: Light = { kind: "off" };
    const step = light(off, { type: "dim", by: 1 }, 0);
    expect(step.state).toBe(off);
    expect(step.effects).toEqual([]);
    expect(light({ kind: "on", level: 1 }, { type: "noop" }, 0).effects).toEqual([]);
  });
});
