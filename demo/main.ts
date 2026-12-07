import { createScreenCube, defaultSources, type Source } from "screen-cube";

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
