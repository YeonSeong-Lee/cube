import {
  DirectionalLight, Group, HemisphereLight, InstancedBufferAttribute, InstancedMesh, Material, MathUtils, Matrix4,
  MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial, Texture, Vector2,
  Vector3, WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { poseDuring, type Cubie, type Screen, type Twist } from "./cube-state";
import { lookValues, type LookFor } from "./look";
import type { Settings } from "./options";
import { fragmentShader, vertexShader } from "./shaders";

export interface StageOptions {
  cubies: Cubie[];
  screens: Screen[];
  /** The sheet every screen samples, and its grid of channels. */
  sheet: Texture;
  grid: { columns: number; rows: number };
  /** The channel each screen starts on. */
  channels: readonly number[];
  look: LookFor;
  accent: string;
  bodyColor: string;
  maxPixelRatio: number;
  spread: Settings["spread"];
}

/** One frame's worth of everything that moves. */
export interface Frame {
  twist: Twist | null;
  /** How far through `twist`, 0–1. */
  progress: number;
  /** The whole cube's orientation. */
  pose: Readonly<Quaternion>;
  /** 0 whole … 1 pulled apart. */
  spread: number;
  /** Seconds for the screens' flicker, warm-up and static. */
  time: number;
}

// The cube's corner-to-corner span; the camera is set back until this fits the canvas.
const span = 3 * Math.sqrt(3);
const vertical = new Vector3(0, 1, 0);

/** Owns everything three.js: the renderer, the scene, and the two instanced meshes. Knows nothing of time. */
export function createStage(canvas: HTMLCanvasElement, options: StageOptions) {
  const { cubies, screens, spread: shape } = options;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, options.maxPixelRatio));
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 1, 80);
  const key = new DirectionalLight(0xffffff, 2.4);
  key.position.set(4, 7, 9);
  const glow = new DirectionalLight(options.accent, 0.9);
  glow.position.set(-6, -5, 4);
  scene.add(new HemisphereLight(0xffffff, 0x0b0b0b, 0.7), key, glow);

  const group = new Group();
  const bodies = new InstancedMesh(
    new RoundedBoxGeometry(0.94, 0.94, 0.94, 2, 0.07),
    new MeshStandardMaterial({ color: options.bodyColor, roughness: 0.46, metalness: 0.2 }),
    cubies.length,
  );
  const uniforms = {
    uSheet: { value: options.sheet },
    uGrid: { value: new Vector2(options.grid.columns, options.grid.rows) },
    uTime: { value: 0 },
    uLevel: { value: 1 },
  };
  const geometry = new PlaneGeometry(0.86, 0.86);
  const channel = new InstancedBufferAttribute(new Float32Array(screens.length), 1);
  const switched = new InstancedBufferAttribute(new Float32Array(screens.length).fill(-10), 1);
  const look = new InstancedBufferAttribute(new Float32Array(screens.length * 4), 4);
  for (const screen of screens) {
    channel.setX(screen.index, options.channels[screen.index]);
    look.setXYZW(screen.index, ...lookValues(options.look(screen)), screen.seed);
  }
  geometry.setAttribute("aChannel", channel);
  geometry.setAttribute("aSwitch", switched);
  geometry.setAttribute("aLook", look);
  const faces = new InstancedMesh(geometry, new ShaderMaterial({ uniforms, vertexShader, fragmentShader }), screens.length);
  // Instances spread far beyond the first bounds once the cube comes apart.
  bodies.frustumCulled = faces.frustumCulled = false;
  group.add(bodies, faces);
  scene.add(group);

  const position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3();
  const matrix = new Matrix4(), placed = cubies.map(() => new Matrix4());

  return {
    /** Puts `screen` on `to`, with a burst of static that starts at `time`. */
    switchChannel(screen: number, to: number, time: number) {
      channel.setX(screen, to);
      switched.setX(screen, time);
      channel.needsUpdate = switched.needsUpdate = true;
    },
    /** Fits the cube to the canvas's size. False while the canvas has no size. */
    resize(layout?: (size: { width: number; height: number }) => { fit?: number; lift?: number }) {
      const { width, height } = canvas.getBoundingClientRect();
      if (!width || !height) return false;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const { fit = 0.72, lift = 0 } = layout?.({ width, height }) ?? {};
      const size = fit * Math.min(width, height);
      // The height of the world that the canvas shows at the cube's distance, in cube units.
      const visible = span * height / size;
      camera.position.z = visible / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2)));
      camera.updateProjectionMatrix();
      group.position.y = lift * visible;
      return true;
    },
    /** Draws `frame`. Throws what WebGL throws. */
    draw(frame: Frame) {
      uniforms.uTime.value = frame.time;
      uniforms.uLevel.value = 1 - shape.dim * frame.spread;
      const apart = 1 + shape.distance * frame.spread * frame.spread;
      scale.setScalar(1 - shape.shrink * frame.spread);
      for (const [index, cubie] of cubies.entries()) {
        poseDuring(cubie, frame.twist, frame.progress, position, quaternion);
        placed[index].compose(position.multiplyScalar(apart), quaternion, scale);
        bodies.setMatrixAt(index, placed[index]);
      }
      for (const screen of screens)
        faces.setMatrixAt(screen.index, matrix.multiplyMatrices(placed[screen.cubie], screen.local));
      bodies.instanceMatrix.needsUpdate = faces.instanceMatrix.needsUpdate = true;
      // Spreading turns the cube as it goes; spreading back returns exactly the same pose.
      group.quaternion.setFromAxisAngle(vertical, frame.spread * shape.turn).multiply(frame.pose as Quaternion);
      renderer.render(scene, camera);
    },
    dispose() {
      for (const mesh of [bodies, faces]) {
        mesh.geometry.dispose();
        (mesh.material as Material).dispose();
        mesh.dispose();
      }
      renderer.dispose();
    },
  };
}

export type Stage = ReturnType<typeof createStage>;
