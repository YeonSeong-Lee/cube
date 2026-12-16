import { createScreenCube, defaultSources, type Program, type Source, type Twist } from "screen-cube";
import { storyChannels } from "../channels";

const ACCENT = "#d6fb41";
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------------------------------------------------------------------------------------------------------
// Channels. The cube's sources are fixed once it runs, so it gets the Rubik's colours and the painted broadcast at
// once, and the program picks from whichever set is chosen. ?video=/some.mp4 puts a clip on every other Rubik
// channel, to try the video path.
const clip = new URLSearchParams(location.search).get("video");
const rubik: Source[] = defaultSources.map((source, index) =>
  clip && index % 2 === 0 ? { ...source, video: clip } : source);
const broadcast = storyChannels(ACCENT);
const RUBIK = rubik.map((_, i) => i);
const BROADCAST = broadcast.map((_, i) => rubik.length + i);
const sets: Record<string, readonly number[]> = { rubik: RUBIK, broadcast: BROADCAST, everything: [...RUBIK, ...BROADCAST] };

const programs: Record<string, Program> = {
  faces: (screen, epoch, count) => (screen.face + epoch) % count,
  mosaic: (screen, epoch, count) => Math.floor(screen.seed * count + epoch) % count,
  together: (_screen, epoch) => epoch,
};
let set = "rubik";
let mode = "faces";
const program: Program = (screen, epoch) => {
  const channels = sets[set];
  const pick = programs[mode](screen, epoch, channels.length);
  return channels[((pick % channels.length) + channels.length) % channels.length];
};

// ---------------------------------------------------------------------------------------------------------------
// The cube.
const cube = createScreenCube($<HTMLCanvasElement>("cube"), {
  sources: [...rubik, ...broadcast],
  accent: ACCENT,
  program,
  lineup: { every: 3, ripple: 1 },
  layout: ({ width }) => (width <= 760 ? { fit: 0.8, lift: 0.02 } : { fit: 0.62 }),
  onTwist: (_twist, count) => { $("twists").textContent = String(count).padStart(4, "0"); },
  onLineup: (epoch) => { $("epoch").textContent = String(epoch).padStart(2, "0"); },
  onError: (error) => console.error(error),
});
(window as unknown as { cube: typeof cube }).cube = cube;
const startPose = cube.state.pose;
setInterval(() => { $("playing").textContent = String(cube.state.playing); }, 1000);

// ---------------------------------------------------------------------------------------------------------------
// Tabs: one pressed button per group.
function press(selector: string, value: string, key: string) {
  for (const button of document.querySelectorAll<HTMLButtonElement>(selector))
    button.setAttribute("aria-pressed", String(button.dataset[key] === value));
}
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-set]"))
  button.addEventListener("click", () => { set = button.dataset.set!; press("[data-set]", set, "set"); });
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-program]"))
  button.addEventListener("click", () => { mode = button.dataset.program!; press("[data-program]", mode, "program"); });

// Spread.
const spread = $<HTMLInputElement>("spread");
const showSpread = () => {
  const value = Number(spread.value);
  $("spread-value").textContent = value.toFixed(2);
  spread.style.setProperty("--fill", `${value * 100}%`);
  cube.update({ spread: value });
};
spread.addEventListener("input", showSpread);

// Switches. Reduced motion starts from the visitor's setting, which the cube follows until it is set here.
type SwitchName = "twisting" | "drifting" | "draggable" | "paused" | "reducedMotion";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-switch]")) {
  const name = button.dataset.switch as SwitchName;
  if (name === "reducedMotion") button.setAttribute("aria-pressed", String(reduced));
  button.addEventListener("click", () => {
    const on = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(on));
    cube.update({ [name]: on });
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Face turns in the usual notation: a letter turns that face clockwise as seen from outside it, a prime (′) back.
// A positive `turns` is counter-clockwise looking down the axis from its positive end, so the +1 faces (R, U, F)
// turn clockwise with -1 and the -1 faces (L, D, B) with +1. The middle slices follow L, D and F.
const faces: Record<string, Twist> = {
  R: { axis: 0, layer: 1, turns: -1 }, M: { axis: 0, layer: 0, turns: 1 }, L: { axis: 0, layer: -1, turns: 1 },
  U: { axis: 1, layer: 1, turns: -1 }, E: { axis: 1, layer: 0, turns: 1 }, D: { axis: 1, layer: -1, turns: 1 },
  F: { axis: 2, layer: 1, turns: -1 }, S: { axis: 2, layer: 0, turns: -1 }, B: { axis: 2, layer: -1, turns: 1 },
};
const inverse = (move: Twist): Twist => ({ ...move, turns: -move.turns as Twist["turns"] });
const turn = (face: string, prime: boolean) => cube.twist(prime ? inverse(faces[face]) : faces[face]);

const moves = $("moves");
for (const face of Object.keys(faces)) {
  const cell = document.createElement("div");
  cell.className = "move";
  for (const prime of [false, true]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = face + (prime ? "′" : "");
    button.setAttribute("aria-label", `${face}${prime ? " prime" : ""}`);
    button.addEventListener("click", () => turn(face, prime));
    cell.append(button);
  }
  moves.append(cell);
}
addEventListener("keydown", (e) => {
  const face = e.key.toUpperCase();
  if (e.ctrlKey || e.metaKey || e.altKey || !(face in faces)) return;
  if (e.target instanceof HTMLInputElement) return;
  turn(face, e.shiftKey);
});

const all = Object.values(faces);
$("scramble").addEventListener("click", () => {
  const scramble: Twist[] = [];
  for (let i = 0; i < 12; i++) {
    let move: Twist;
    do move = all[Math.floor(Math.random() * all.length)];
    while (scramble.length && move.axis === scramble[scramble.length - 1].axis);
    scramble.push(Math.random() < 0.5 ? move : inverse(move));
  }
  cube.twist(...scramble);
});
$("face-on").addEventListener("click", () => cube.setPose([0, 0, 0, 1]));
$("corner").addEventListener("click", () => cube.setPose(startPose));
