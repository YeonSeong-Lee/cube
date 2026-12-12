/** A quaternion `[x, y, z, w]`, as `cube.state.pose` and `cube.setPose` use. */
export type Quat = [number, number, number, number];

const multiply = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];

/** Turned `yaw` radians about the vertical, then tipped `pitch` radians toward the viewer. */
export const lookAt = (yaw: number, pitch: number): Quat =>
  multiply([Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)], [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]);

/** Spherical interpolation along the shorter arc. */
export function slerp(a: Quat, b: Quat, t: number): Quat {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = dot < 0 ? -1 : 1;
  dot *= sign;
  if (dot > 0.9995) {
    const q = a.map((v, i) => v + (b[i] * sign - v) * t) as Quat;
    const n = Math.hypot(...q);
    return q.map((v) => v / n) as Quat;
  }
  const theta = Math.acos(dot);
  const s = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / s;
  const wb = (Math.sin(t * theta) / s) * sign;
  return a.map((v, i) => v * wa + b[i] * wb) as Quat;
}
