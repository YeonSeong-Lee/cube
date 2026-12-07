import { createScreenCube, type Source } from "screen-cube";

// Seven stand-in channels, drawn here so the demo needs no files.
const hues = [330, 190, 70, 25, 235, 140, 280];
const sources: Source[] = hues.map((hue, index) => {
  const art = document.createElement("canvas");
  art.width = art.height = 256;
  const g = art.getContext("2d")!;
  const gradient = g.createLinearGradient(0, 0, 256, 256);
  gradient.addColorStop(0, `hsl(${hue} 90% 55%)`);
  gradient.addColorStop(1, `hsl(${hue + 60} 80% 18%)`);
  g.fillStyle = gradient;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "rgba(255,255,255,.9)";
  for (let i = 0; i < 5; i++) g.fillRect(24 + i * 44, 40 + ((i * 53 + index * 31) % 120), 28, 60);
  g.font = "700 120px system-ui";
  g.textAlign = "center";
  g.fillText(String(index + 1), 128, 226);
  return { title: `channel ${index + 1}`, image: art.toDataURL() };
});

// ?video=/some.mp4 puts that clip on every other channel, to try the video path.
const clip = new URLSearchParams(location.search).get("video");
if (clip) sources.forEach((source, index) => { if (index % 2 === 0) source.video = clip; });

const cube = createScreenCube(document.querySelector<HTMLCanvasElement>("#cube")!, {
  sources,
  onError: (error) => console.error(error),
});
(window as unknown as { cube: typeof cube }).cube = cube;
const $ = <T extends HTMLInputElement>(id: string) => document.querySelector<T>(`#${id}`)!;
$("spread").addEventListener("input", (e) => cube.update({ spread: Number((e.target as HTMLInputElement).value) }));
$("paused").addEventListener("change", (e) => cube.update({ paused: (e.target as HTMLInputElement).checked }));
$("still").addEventListener("change", (e) => cube.update({ reducedMotion: (e.target as HTMLInputElement).checked }));
