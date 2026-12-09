import type { Screen } from "./cube-state";

/** How one screen treats the picture it shows. */
export interface Look {
  /** 0 shows the picture's own colours; 1 to 5 wash it in magenta, cyan, lime, orange or blue. Default 0. */
  tint?: number;
  /** Shows the picture flipped left to right. Default false. */
  mirror?: boolean;
  /** 1 shows the whole square; 2 shows its middle half. Default 1. */
  zoom?: number;
}

/** Decides each screen's {@link Look} once, when the cube is made. */
export type LookFor = (screen: Screen) => Look;

/** Most screens show the picture as it is; the rest are tinted, mirrored or pushed in, fixed by their seed. */
export const defaultLook: LookFor = ({ seed }) => {
  const pick = (salt: number) => (seed * salt) % 1;
  return {
    tint: pick(7.31) < 0.6 ? 0 : 1 + Math.floor(pick(53.7) * 5),
    mirror: pick(17.9) < 0.22,
    zoom: 1 + pick(29.3) ** 2 * 0.9,
  };
};

/** Every screen shows the picture as it is. */
export const plainLook: LookFor = () => ({});

/** The `aLook` attribute's first three values for `look`, with anything out of range brought back in. */
export function lookValues({ tint = 0, mirror = false, zoom = 1 }: Look): [number, number, number] {
  const whole = Number.isFinite(tint) ? Math.round(tint) : 0;
  return [Math.min(5, Math.max(0, whole)), Number(mirror), Number.isFinite(zoom) && zoom > 0 ? zoom : 1];
}
