import { createScreenCube, defaultSources, type Source, type Twist } from "screen-cube";

// The default Rubik's colours. ?video=/some.mp4 puts a clip on every other channel, to try the video path.
const clip = new URLSearchParams(location.search).get("video");
const sources: Source[] = defaultSources.map((source, index) =>
  clip && index % 2 === 0 ? { ...source, video: clip } : source);

const cube = createScreenCube(document.querySelector<HTMLCanvasElement>("#cube")!, {
  sources,
  onError: (error) => console.error(error),
});
(window as unknown as { cube: typeof cube }).cube = cube;
const $ = <T extends HTMLInputElement>(id: string) => document.querySelector<T>(`#${id}`)!;
$("spread").addEventListener("input", (e) => cube.update({ spread: Number((e.target as HTMLInputElement).value) }));
$("paused").addEventListener("change", (e) => cube.update({ paused: (e.target as HTMLInputElement).checked }));
$("still").addEventListener("change", (e) => cube.update({ reducedMotion: (e.target as HTMLInputElement).checked }));
$("twisting").addEventListener("change", (e) => cube.update({ twisting: (e.target as HTMLInputElement).checked }));

// Face turns in the usual notation: a letter turns that face clockwise as seen from outside it, a prime (′) back.
// A positive `turns` is counter-clockwise looking down the axis from its positive end, so the +1 faces (R, U, F)
// turn clockwise with -1 and the -1 faces (L, D, B) with +1. The middle slices follow L, D and F.
const faces: Record<string, Twist> = {
  R: { axis: 0, layer: 1, turns: -1 }, L: { axis: 0, layer: -1, turns: 1 }, M: { axis: 0, layer: 0, turns: 1 },
  U: { axis: 1, layer: 1, turns: -1 }, D: { axis: 1, layer: -1, turns: 1 }, E: { axis: 1, layer: 0, turns: 1 },
  F: { axis: 2, layer: 1, turns: -1 }, B: { axis: 2, layer: -1, turns: 1 }, S: { axis: 2, layer: 0, turns: -1 },
};
const turn = (face: string, prime: boolean) => {
  const move = faces[face];
  cube.twist(prime ? { ...move, turns: -move.turns as Twist["turns"] } : move);
};
const moves = document.querySelector("#moves")!;
for (const face of Object.keys(faces)) for (const prime of [false, true]) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = face + (prime ? "′" : "");
  button.addEventListener("click", () => turn(face, prime));
  moves.append(button);
}
addEventListener("keydown", (e) => {
  const face = e.key.toUpperCase();
  if (e.ctrlKey || e.metaKey || e.altKey || !(face in faces)) return;
  turn(face, e.shiftKey);
});
