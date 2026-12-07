# screen-cube

A 3×3×3 cube of CRT screens that keeps turning like a Rubik's cube, drawn with [three.js](https://threejs.org).
Give it images and videos; every one of the 54 screens plays one of them, as in a wall of televisions.

- Quarter turns of random slices, endlessly; drag to spin it, with inertia.
- Each screen is a tube: bulge, scan lines, grain, tint, mirror/zoom, and a burst of static when its channel changes.
- All videos are drawn into **one** canvas texture; the 54 screens are one `InstancedMesh`, the 27 bodies another.
- Reduced motion, hidden tabs, off-screen canvases and Save-Data are respected.

```sh
npm install screen-cube three
```

```ts
import { createScreenCube } from "screen-cube";

const cube = createScreenCube(document.querySelector("canvas")!, {
  sources: [
    { title: "One", image: "/one.jpg", video: "/one.mp4" },
    { title: "Two", image: "/two.jpg" },
  ],
});

cube.update({ spread: 0.5 }); // 0 whole … 1 pulled apart
cube.dispose();               // on unmount
```

Give the canvas a size with CSS; the cube fits itself to it. The canvas background is transparent.
`createScreenCube` throws if WebGL is unavailable; `onError` reports a lost context or a failed frame.

## Options

| option | default | |
| --- | --- | --- |
| `sources` | required | `{ title?, image?, video?, start? }[]`, one per channel. `start` is where a video loops back to. |
| `program` | `defaultProgram` | `(screen, epoch, count) => channel`: what each screen shows, per 5.5 s epoch. |
| `accent`, `bodyColor` | `#d6fb41`, `#111311` | Glow and card text; the cube's plastic. |
| `timing` | `{ twist: 0.72, rest: 0.55, epoch: 5.5 }` | Seconds. |
| `layout` | `fit 0.72, lift 0` | `({width, height}) => { fit?, lift? }`, asked again on every resize. |
| `dragTarget` | the canvas | An element that turns the cube when dragged, or `false`. |
| `maxVideos` | all; 3 on small/touch; 0 on Save-Data | |
| `crossOrigin` | `"anonymous"` | See below. |
| `resolution` | `256` | Pixels per channel on the sheet. |
| `reducedMotion` | `prefers-reduced-motion` | A still cube, no videos; dragging still works. |
| `onError` | | |

`cube.update({ paused, spread, reducedMotion })` changes the rest; `cube.state` reads `{ twists, epoch, playing, pose }`.

### The programme

A `Screen` has `face` (0–5), `row` and `col` (0–2) for where it sits on the *solved* cube, a fixed `seed` in [0, 1),
and its `index`. Because a twist carries a screen around with it, a rule written in those terms is shuffled by the
cube itself. Results are wrapped into range, so any number is safe.

```ts
program: (screen, epoch, count) => Math.floor(screen.seed * count + epoch) % count, // a mosaic
```

### Cross-origin media

The pictures are copied onto a canvas and uploaded to WebGL, so media from another origin must be served with CORS
headers (`Access-Control-Allow-Origin`), or the browser refuses the upload. Same-origin media needs nothing.

## Develop

```sh
pnpm install
pnpm build && pnpm dev   # demo/ runs against dist/, what would be published
pnpm test
```

Tested with three 0.170 and 0.187 in Chrome. Safari/iOS video playback, and other three versions, are untested.
