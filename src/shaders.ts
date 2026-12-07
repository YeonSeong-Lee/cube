// Each screen is a small cathode-ray tube: a bulged picture, scan lines, grain, a tint of its own,
// and a burst of static whenever its channel changes.
export const vertexShader = /* glsl */ `
  attribute float aChannel;
  attribute float aSwitch;
  attribute vec4 aLook;
  varying vec2 vUv;
  varying float vChannel;
  varying float vSwitch;
  varying vec4 vLook;
  varying vec2 vDrift;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vUv = uv;
    vChannel = aChannel;
    vSwitch = aSwitch;
    vLook = aLook;
    // Hashed here, per screen: a hash of an interpolated seed would differ from pixel to pixel.
    vDrift = (vec2(hash(vec2(aLook.w, 1.7)), hash(vec2(aLook.w, 9.2))) - 0.5) * (1.0 - 1.0 / aLook.z);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

export const fragmentShader = /* glsl */ `
  uniform sampler2D uSheet;
  uniform vec2 uGrid;
  uniform float uTime;
  uniform float uLevel;
  varying vec2 vUv;
  varying float vChannel;
  varying float vSwitch;
  varying vec4 vLook;
  varying vec2 vDrift;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 tint(float index) {
    if (index < 1.5) return vec3(1.0, 0.18, 0.62);
    if (index < 2.5) return vec3(0.1, 0.9, 1.0);
    if (index < 3.5) return vec3(0.84, 0.98, 0.25);
    if (index < 4.5) return vec3(1.0, 0.42, 0.1);
    return vec3(0.3, 0.42, 1.0);
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float seed = vLook.w;
    vec2 corner = abs(p) - 0.8;
    float tube = 1.0 - smoothstep(-0.035, 0.0, length(max(corner, 0.0)) - 0.2);
    vec2 st = p * (1.0 + 0.07 * dot(p, p)) * 0.5 + 0.5;
    if (vLook.y > 0.5) st.x = 1.0 - st.x;
    st = (st - 0.5) / vLook.z + 0.5 + vDrift;
    float burst = 1.0 - smoothstep(0.0, 0.3, uTime - vSwitch);
    st.x += burst * (hash(vec2(floor(vUv.y * 36.0), floor(uTime * 30.0))) - 0.5) * 0.3;
    st = clamp(vec2(st.x, 1.0 - st.y), 0.02, 0.98);
    // Interpolation leaves a whole number a hair off; rounding keeps it in its own cell of the sheet.
    float channel = floor(vChannel + 0.5);
    vec2 slot = vec2(mod(channel, uGrid.x), floor(channel / uGrid.x));
    vec3 color = texture2D(uSheet, (slot + st) / uGrid).rgb;
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    if (vLook.x > 0.5) color = mix(color, tint(vLook.x) * (luma * 1.3 + 0.04), 0.82);
    float grain = hash(vUv * vec2(211.0, 173.0) + floor(uTime * 24.0) * 0.37);
    color = mix(color, vec3(grain), burst * 0.85) + (grain - 0.5) * 0.06;
    // Scan lines fade out before they would alias on a small or steeply turned screen.
    float lines = 44.0;
    float fine = clamp(1.0 - fwidth(vUv.y) * lines * 1.6, 0.0, 1.0);
    color *= 1.0 - 0.2 * fine * (0.5 + 0.5 * sin(vUv.y * lines * 6.28318));
    color *= 1.0 - 0.42 * pow(length(p) * 0.72, 3.0);
    color *= 0.95 + 0.05 * sin(uTime * (5.0 + seed * 7.0) + seed * 40.0);
    color += 0.05 * smoothstep(0.35, 1.0, 1.0 - length(p - vec2(-0.45, 0.55)));
    // Screens warm up one after another when the cube first appears.
    float power = smoothstep(0.0, 0.45, uTime - 0.15 - seed * 1.1);
    color = mix(vec3(grain * 0.5), color, smoothstep(0.3, 1.0, power)) * power * uLevel;
    gl_FragColor = vec4(mix(vec3(0.012), color, tube), 1.0);
  }
`;
