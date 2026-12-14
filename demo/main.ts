import { createScreenCube, defaultProgram, defaultSources, type Program, type Twist } from "screen-cube";
import { storyChannels } from "./channels";
import { lookAt, slerp, type Quat } from "./pose";

const ACCENT = "#d6fb41";
const canvas = document.querySelector<HTMLCanvasElement>("#cube")!;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 760px)");
const $ = (id: string) => document.getElementById(id)!;

// ---------------------------------------------------------------------------------------------------------------
// The programme. `program` cannot change on a running cube, so this one reads `mode` each time it is asked, which
// is once per screen at the start of every line-up: a new mode lands with the next line-up, rippling in.
const programs: Record<string, Program> = {
  faces: defaultProgram,
  mosaic: (screen, epoch, count) => Math.floor(screen.seed * count + epoch) % count,
  together: (_screen, epoch) => epoch,
};
const programCode: Record<string, string> = {
  faces: "(s, epoch, n) => (s.face + epoch) % n",
  mosaic: "(s, epoch, n) => Math.floor(s.seed * n + epoch) % n",
  together: "(_s, epoch) => epoch",
};
let mode = "faces";
let picked = false; // a click on the tabs wins over scroll until the section is left
function setMode(next: string) {
  if (next === mode) return;
  mode = next;
  showChapter();
  $("program-code").textContent = programCode[next];
  for (const tab of document.querySelectorAll<HTMLButtonElement>("[data-program]"))
    tab.setAttribute("aria-pressed", String(tab.dataset.program === next));
}

// ---------------------------------------------------------------------------------------------------------------
// The channels, and which of them each chapter of the page puts on air. The cube gets every channel at once (its
// sources cannot change while it runs); the chapter only narrows what the program picks from. The page opens on
// the plain Rubik's colours, one per face, and the broadcast takes over as the reader scrolls.
const broadcast = storyChannels(ACCENT);
const RUBIK = defaultSources.map((_, i) => i);
const BROADCAST = broadcast.map((_, i) => RUBIK.length + i);
const EVERYTHING = [...RUBIK, ...BROADCAST];

/** `still` keeps each screen on its solved face's channel; the others are programs from the table above. */
interface Chapter { name: string; channels: readonly number[]; mode: "still" | keyof typeof programs | "tabs" }
const chapters: Record<string, Chapter> = {
  hero: { name: "rubik", channels: RUBIK, mode: "still" },
  wall: { name: "broadcast", channels: BROADCAST, mode: "mosaic" },
  programme: { name: "broadcast", channels: BROADCAST, mode: "tabs" },
  apart: { name: "broadcast", channels: BROADCAST, mode: "faces" },
  texture: { name: "broadcast", channels: BROADCAST, mode: "together" },
  checked: { name: "rubik", channels: RUBIK, mode: "still" },
  footer: { name: "everything", channels: EVERYTHING, mode: "mosaic" },
};
let chapter = chapters.hero;
const modeOf = (c: Chapter) => (c.mode === "tabs" ? mode : c.mode);
function setChapter(name: string) {
  chapter = chapters[name] ?? chapter;
  showChapter();
}
function showChapter() {
  $("prog").textContent = `${chapter.name} · ${modeOf(chapter)}`;
}

// Line-ups come every 1.5 s so a new chapter is on air soon after it is scrolled to; a screen whose channel stays
// the same is not switched, so a still chapter costs nothing. Moving chapters advance every other line-up (3 s).
const program: Program = (screen, epoch) => {
  const { channels } = chapter;
  const m = modeOf(chapter);
  const pick = m === "still" ? screen.face : programs[m](screen, Math.floor(epoch / 2), channels.length);
  return channels[((pick % channels.length) + channels.length) % channels.length];
};

// ---------------------------------------------------------------------------------------------------------------
// The cube.
const R: Twist = { axis: 0, layer: 1, turns: -1 };
const U: Twist = { axis: 1, layer: 1, turns: -1 };
const inverse = (t: Twist): Twist => ({ ...t, turns: -t.turns as Twist["turns"] });
const sexy = [R, U, inverse(R), inverse(U)];
let scripted = 0; // scripted moves still to finish

await Promise.race([
  Promise.all([document.fonts.load("400 100px 'Instrument Serif'"), document.fonts.load("600 16px 'JetBrains Mono'")]),
  new Promise((resolve) => setTimeout(resolve, 1500)),
]).catch(() => {});

const cube = createScreenCube(canvas, {
  sources: [...defaultSources, ...broadcast],
  accent: ACCENT,
  program,
  lineup: { every: 1.5, ripple: 1 },
  layout: ({ width }) => (width <= 760 ? { fit: 0.84, lift: 0.17 } : { fit: 0.6, lift: 0.07 }),
  onTwist: (_twist, count) => {
    $("twists").textContent = String(count).padStart(4, "0");
    if (scripted > 0) {
      scripted--;
      $("moves-left").textContent = scripted ? `${scripted} to go.` : "Back where it started.";
    }
  },
  onLineup: (epoch) => { $("epoch").textContent = String(epoch).padStart(2, "0"); },
  onError: (error) => console.error(error),
});
(window as unknown as { cube: typeof cube }).cube = cube;

// ---------------------------------------------------------------------------------------------------------------
// Pose tweens, for the steps that turn the cube to face the reader.
const WALL_POSE = lookAt(-0.32, 0.2);
let tween = 0;
function turnTo(target: Quat, ms = 1100) {
  cancelAnimationFrame(tween);
  if (reduced.matches) return cube.setPose(target);
  const from = cube.state.pose;
  const start = performance.now();
  const frame = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - t, 3);
    cube.setPose(slerp(from, target, eased));
    if (t < 1) tween = requestAnimationFrame(frame);
  };
  tween = requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------------------------------------------
// The steps. Each has a pose for the cube at its centre (where it sits beside the text, how far it is pulled
// apart); between centres the values are interpolated by scroll. Entering a step can also start something.
interface Look { shift: number; spread: number; drop?: number }
const looks: Record<string, Look> = {
  hero: { shift: 0.12, spread: 0, drop: -0.05 },
  wall: { shift: 0.2, spread: 0.04 },
  programme: { shift: -0.2, spread: 0.12 },
  apart: { shift: 0.2, spread: 1 },
  texture: { shift: -0.2, spread: 0.3 },
  checked: { shift: 0.2, spread: 0 },
  footer: { shift: 0, spread: 0.6 },
};

const enter: Record<string, () => void> = {
  wall: () => { cube.update({ drifting: false }); turnTo(WALL_POSE); },
  checked: () => {
    cube.update({ twisting: false });
    if (scripted === 0) {
      const moves = Array.from({ length: 6 }, () => sexy).flat();
      scripted = moves.length;
      $("moves-left").textContent = `${scripted} to go.`;
      cube.twist(...moves);
    }
  },
};
const leave: Record<string, () => void> = {
  wall: () => { cancelAnimationFrame(tween); cube.update({ drifting: true }); },
  programme: () => { picked = false; },
  checked: () => cube.update({ twisting: true }),
};

const steps = [...document.querySelectorAll<HTMLElement>("[data-step]")].map((el) => ({
  el, name: el.dataset.step!, centre: 0,
}));
function measure() {
  for (const step of steps) step.centre = step.el.offsetTop + step.el.offsetHeight / 2 - innerHeight / 2;
  steps[0].centre = 0;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
let active = "";
let lastSpread = -1;

function render() {
  const y = scrollY;
  // Which two step centres the scroll sits between, and how far along.
  let i = 0;
  while (i < steps.length - 2 && y > steps[i + 1].centre) i++;
  const a = steps[i], b = steps[i + 1];
  const t = Math.min(1, Math.max(0, (y - a.centre) / (b.centre - a.centre || 1)));
  const here = t < 0.5 ? a : b;

  if (here.name !== active) {
    leave[active]?.();
    active = here.name;
    setChapter(active);
    enter[active]?.();
  }

  const la = looks[a.name], lb = looks[b.name];
  // Reduced motion: the cube stays put and spread steps from one section to the next instead of sliding.
  const k = reduced.matches ? (t < 0.5 ? 0 : 1) : smooth(t);
  const spread = la.spread + (lb.spread - la.spread) * k;
  const shift = narrow.matches || reduced.matches ? 0 : la.shift + (lb.shift - la.shift) * k;
  const drop = narrow.matches ? 0 : (la.drop ?? 0) + ((lb.drop ?? 0) - (la.drop ?? 0)) * k;
  document.documentElement.style.setProperty("--shift", shift.toFixed(4));
  document.documentElement.style.setProperty("--drop", drop.toFixed(4));

  if (Math.abs(spread - lastSpread) > 0.002) {
    lastSpread = spread;
    cube.update({ spread });
    $("spread").textContent = spread.toFixed(2);
    $("spread-bar").style.width = `${(spread * 100).toFixed(1)}%`;
  }

  // Inside "The programme", scroll walks through the three programs unless a tab was clicked.
  if (active === "programme" && !picked) {
    const el = here.el;
    const local = (y + innerHeight / 2 - el.offsetTop) / el.offsetHeight;
    setMode(local < 0.42 ? "faces" : local < 0.62 ? "mosaic" : "together");
  }
}

let queued = false;
const schedule = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; render(); });
};
addEventListener("scroll", schedule, { passive: true });
addEventListener("resize", () => { measure(); schedule(); });
reduced.addEventListener("change", schedule);
narrow.addEventListener("change", () => { measure(); schedule(); });
document.fonts.ready.then(() => { measure(); schedule(); });
measure();
render();

// ---------------------------------------------------------------------------------------------------------------
// Small things.
for (const tab of document.querySelectorAll<HTMLButtonElement>("[data-program]"))
  tab.addEventListener("click", () => { picked = true; setMode(tab.dataset.program!); });

for (const button of document.querySelectorAll<HTMLButtonElement>("#copy, .copy-again"))
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.closest(".install")?.querySelector("code")?.textContent ?? "npm i screen-cube three");
      button.textContent = "copied";
    } catch {
      button.textContent = "⌘C";
    }
    setTimeout(() => { button.textContent = "copy"; }, 1600);
  });
