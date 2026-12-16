# screen-cube

A 3×3×3 cube of CRT screens that keeps turning like a Rubik's cube, drawn with [three.js](https://threejs.org).
Give it images and videos; every one of the 54 screens plays one of them, as in a wall of televisions.

**[Demo](https://yeonseong-lee.github.io/cube/)** · [Playground](https://yeonseong-lee.github.io/cube/playground/)

[![The demo page: the cube turning in Rubik's colours, then showing broadcast channels as the page scrolls](https://raw.githubusercontent.com/YeonSeong-Lee/cube/main/docs/demo.gif)](https://yeonseong-lee.github.io/cube/)

- Quarter turns of random slices, endlessly; drag to spin it, with inertia.
- Each screen is a tube: bulge, scan lines, grain, tint, mirror/zoom, and a burst of static when its channel changes.
- All videos are drawn into **one** canvas texture; the 54 screens are one `InstancedMesh`, the 27 bodies another.
- Reduced motion, hidden tabs, off-screen canvases and Save-Data are respected.

## Install

```sh
npm install screen-cube three
```

`three` is a peer dependency (`>=0.170.0 <1`). The package is ESM only and ships its own types.

## Use

```html
<canvas id="cube" style="width: 100%; height: 70vh"></canvas>
```

```ts
import { createScreenCube } from "screen-cube";

const canvas = document.querySelector<HTMLCanvasElement>("#cube")!;

// With no options, the screens show the six colours of a Rubik's cube, one per face to begin with.
createScreenCube(canvas);

// Or give it your own channels.
const cube = createScreenCube(canvas, {
  sources: [
    { title: "One", image: "/one.jpg", video: "/one.mp4" },
    { title: "Two", image: "/two.jpg" },
    { title: "Three" },
  ],
});

cube.update({ spread: 0.5 }); // 0 whole … 1 pulled apart
cube.dispose();               // on unmount
```

Give the canvas a size with CSS; the cube fits itself to it and follows later resizes. The canvas background is
transparent, so whatever is behind it shows through.

### Sources

Each source is one channel. A screen tuned to it shows, in order of what is available:

1. a card in its `color` (near-black by default) with the `title` in the accent colour, from the start;
2. the `image`, once it has loaded, cropped to a square from its middle;
3. the `video`, from its first frame, cropped the same way.

Any of the three can be left out, and a picture that fails to load leaves the one before it in place. Videos are
muted, play inline and loop; with `start` set, a video loops back to that second instead of to the beginning.
Stills are worth giving alongside videos: they are what small screens, Save-Data and reduced motion get.

`defaultSources`, used when `sources` is left out, is six cards in the colours of a Rubik's cube, in face order:
red, orange, white, yellow, green, blue. Each face starts on its own colour, though about two screens in five are
tinted, mirrored or zoomed like any other channel. Mix them with your own channels, or put a video on them:

```ts
import { defaultSources } from "screen-cube";

createScreenCube(canvas, { sources: defaultSources.map((source) => ({ ...source, video: "/clip.mp4" })) });
```

### In a component

The cube owns nothing outside the canvas it is given except a hidden `div.screen-cube-videos` in `<body>`, which
holds the video elements. `dispose()` removes that, every listener, and the WebGL resources.

```tsx
import { useEffect, useRef } from "react";
import { createScreenCube, type Source } from "screen-cube";

export function Cube({ sources }: { sources: Source[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cube = createScreenCube(ref.current!, { sources });
    return () => cube.dispose();
  }, [sources]);
  return <canvas ref={ref} aria-hidden="true" style={{ width: "100%", height: "70vh" }} />;
}
```

### Driven by scroll

`spread` pulls the cube apart, shrinks it and turns it away; going back returns it to exactly the same pose.

```ts
const hero = document.querySelector("header")!;
addEventListener("scroll", () => {
  const progress = Math.min(1, Math.max(0, scrollY / hero.offsetHeight));
  cube.update({ spread: progress });
}, { passive: true });
```

## API

### `createScreenCube(canvas, options?): ScreenCube`

Starts the cube on `canvas` and returns its handle. Throws if `sources` is empty or the browser gives no WebGL.

| option | default | |
| --- | --- | --- |
| `sources` | `defaultSources` | `{ title?, color?, image?, video?, start? }[]`, one per channel. |
| `program` | `defaultProgram` | `(screen, epoch, count) => channel`: what each screen shows, per epoch. See below. |
| `accent` | `#d6fb41` | Any CSS colour. The cards' text and a light on the cube. |
| `bodyColor` | `#111311` | The cube's plastic. |
| `twist` | `{ duration: 0.72, rest: 0.55, next: randomTwist }` | The quarter turns: seconds each takes, seconds between them, and `(previous) => Twist` to pick the next. `false` keeps the cube solved, except for turns asked for with `twist()`. |
| `drift` | `{ speed: 0.2, settle: 1.8 }` | The idle turn: radians a second about the vertical (negative reverses), and how fast a fling eases back to it. `false` holds still. |
| `drag` | `{ target: canvas, speed: 0.0075, inertia: true }` | The element that takes the drag, radians per pixel, and whether a fling carries on. `false` switches dragging off. Drags starting on links, buttons, inputs and videos are left alone. |
| `lineup` | `{ every: 5.5, ripple: 1.4 }` | Seconds between line-ups, and the most a screen lags the others when switching (0 cuts at once). `false` keeps every screen on its first channel. |
| `look` | `defaultLook` | `(screen) => { tint?, mirror?, zoom? }`: each screen's treatment, decided once. `plainLook` leaves every picture as it is. `tint` 0 is none, 1–5 magenta, cyan, lime, orange, blue; `zoom` 1 is the whole square. |
| `pose` | a corner toward the viewer | The starting orientation, a quaternion `[x, y, z, w]` as in `state.pose`. |
| `spreadShape` | `{ distance: 2.8, shrink: 0.25, turn: 1.9, dim: 0.35 }` | What `spread: 1` does: how far apart the cubies move (cubie widths), the fraction of size they lose, the radians the cube swings, the fraction of brightness the screens lose. |
| `layout` | `fit 0.72, lift 0` | `({ width, height }) => { fit?, lift? }`, asked again on every resize. `fit` is the cube's size as a fraction of the canvas's shorter side; `lift` moves it up by that fraction of the height. |
| `maxVideos` | all; 3 on small/touch; 0 on Save-Data | Most videos to play at once. They are requested one after another, 350 ms apart. |
| `crossOrigin` | `"anonymous"` | `"anonymous"`, `"use-credentials"` or `null`. See [Cross-origin media](#cross-origin-media). |
| `resolution` | `256` | Pixels on a side for each channel on the sheet; capped so the sheet stays within 4096 px. |
| `maxPixelRatio` | `1.75` | The most the renderer's pixel ratio may reach. |
| `reducedMotion` | `prefers-reduced-motion` | A still cube, no videos, steady screens; dragging still works. Left unset, it follows the visitor's setting live. |
| `onError` | | `(error: Error) => void`, called once. The WebGL context was lost or a frame failed; the cube has stopped for good, and nothing but a new cube draws again. |
| `onTwist` | | `(twist, count) => void`, after each quarter turn finishes. |
| `onLineup` | | `(epoch) => void`, when a new line-up starts. |

### `ScreenCube`

| member | |
| --- | --- |
| `update({ paused?, spread?, reducedMotion?, twisting?, drifting?, draggable? })` | `paused` stops all work until set back; `spread` is 0–1; `reducedMotion` overrides the visitor's setting from then on. `twisting`, `drifting` and `draggable` switch random turns, the idle turn and dragging on and off; the first two start from the `twist` and `drift` options. |
| `twist(...moves)` | Plays these quarter turns next, in order, ahead of random ones; each is `{ axis: 0 \| 1 \| 2, layer: -1 \| 0 \| 1, turns: 1 \| -1 }`. Invalid ones are dropped. With motion reduced they land at once. Ignored once the cube has failed or been disposed. |
| `setPose(pose)` | Turns the whole cube to a quaternion `[x, y, z, w]` and stops any fling. Ignored once the cube has failed or been disposed. |
| `state` | `{ twists, epoch, playing, pose }`: quarter turns finished, line-ups so far, videos playing now, and the orientation as a quaternion `[x, y, z, w]`. |
| `dispose()` | Releases the renderer, listeners, textures and videos. The canvas stays in the page. Safe to call twice. |

While a drag is under way the canvas has `data-dragging="true"`, for a cursor:

```css
canvas { cursor: grab; }
canvas[data-dragging] { cursor: grabbing; }
```

### The programme

A program decides which channel each screen shows during each epoch. Its `Screen` has `face` (0–5), `row` and
`col` (0–2) for where it sits on the *solved* cube, a fixed `seed` in [0, 1), and its `index`. Because a twist
carries a screen around with it, a rule written in those terms is shuffled by the cube itself. Results are wrapped
into range, so any number is safe. When an epoch ends, the new line-up ripples across the screens rather than
cutting all at once.

```ts
import type { Program } from "screen-cube";

// The default, `defaultProgram`: each face of the solved cube shows one channel, moved on by one every epoch.
const faces: Program = (screen, epoch, count) => (screen.face + epoch) % count;

// A mosaic: every screen on its own channel.
const mosaic: Program = (screen, epoch, count) => Math.floor(screen.seed * count + epoch) % count;

// One channel everywhere, changing every epoch.
const together: Program = (_screen, epoch) => epoch;

createScreenCube(canvas, { sources, program: mosaic });
```

### Controlling the behaviour

Every motion can be tuned, switched off at the start, or switched while running:

```ts
import { createScreenCube, plainLook } from "screen-cube";

const cube = createScreenCube(canvas, {
  twist: { duration: 0.4, rest: 1.2 }, // quicker turns, longer pauses
  drift: false,                        // no idle turn
  drag: { inertia: false },            // the cube stops when let go
  lineup: { every: 8, ripple: 0 },     // channels change together every 8 s
  look: plainLook,                     // no tints, mirrors or zoom
  onTwist: (twist, count) => console.log(count, twist),
});

cube.update({ twisting: false });      // stop the random turns, e.g. while a menu is open
cube.twist({ axis: 1, layer: 1, turns: 1 }, { axis: 1, layer: 1, turns: -1 }); // a scripted move and back
cube.setPose([0, 0, 0, 1]);            // face on
```

A scripted sequence can also replace the random one entirely:

```ts
const moves = [{ axis: 0, layer: 1, turns: 1 }, { axis: 1, layer: -1, turns: -1 }] as const;
let n = 0;
createScreenCube(canvas, { twist: { next: () => moves[n++ % moves.length] } });
```

Also exported: `defaultSources`, `defaultProgram`, `defaultLook`, `plainLook`, `randomTwist`, and the types
`ScreenCube`, `ScreenCubeOptions`, `ScreenCubeInput`, `ScreenCubeState`, `Pose`, `Source`, `Program`, `Screen`, `Twist`,
`Axis`, `Look`, `LookFor`.

## Behaviour and cost

- **Off screen, nothing runs.** The frame loop stops while the canvas is scrolled out of view, the tab is hidden, or
  the cube is paused, and the videos pause with it.
- **Videos load late.** No video is requested until the cube is on screen and moving.
- **One upload per new frame.** Video frames are copied to the shared sheet only when a new one was presented
  (`requestVideoFrameCallback` where available).
- **Reduced motion** renders a single still frame, and again only when something changes, such as a drag.
- **Touch.** On the default drag target the canvas gets `touch-action: pan-y`, so a page still scrolls vertically
  over it while a sideways drag turns the cube. A touch that starts out more vertical than horizontal is left to the
  page and does not turn the cube.
- **A drag lasts only while the cube can take one.** Pausing, hiding the tab, scrolling the cube away, a failure,
  `dispose()` or `update({ draggable: false })` drops a drag under way, without a fling.
- **Accessibility.** The cube is decoration and says nothing to assistive technology; mark the canvas
  `aria-hidden="true"`, or give it `role="img"` and an `aria-label` if it carries meaning.

### Cross-origin media

The pictures are copied onto a canvas and uploaded to WebGL, so media from another origin must be served with CORS
headers (`Access-Control-Allow-Origin`), or the browser refuses the upload. Same-origin media needs nothing.

A picture that cannot be uploaded is left out, with a warning in the console, and its channel keeps its card. With the
default `crossOrigin: "anonymous"` the browser already refuses to load such media; with `null` it loads, and the cube
checks each picture before it reaches the shared texture, so one bad source cannot freeze the others.

## How it works

Each moving part is a small state machine, written as a table of states by events instead of a `switch`
(`src/machine.ts`). Each step is a pure function returning the next state and the effects to carry out.

| part | states | moved by |
| --- | --- | --- |
| lifecycle (`src/lifecycle.ts`) | `running`, `still`, `halted`, `failed`, `disposed` | page conditions, failure, `dispose()` |
| drag (`src/drag.ts`) | `idle`, `pressed`, `dragging` | pointer events |
| twist (`src/twister.ts`) | `resting`, `turning` | time, `twist()` |
| orbit (`src/orbit.ts`) | `drifting`, `coasting`, `resting` | time, a drag's fling, `setPose()` |
| lineup (`src/lineup.ts`) | `showing`, `rippling` | time |

`stepCube` (`src/cube-machine.ts`) runs all five as one product automaton: it alone decides how they move together,
for instance that time passes only while `running` and that a drag holds the idle turn. `createScreenCube` keeps that
one state, sends it the page's events, and carries out what comes back: settling a turn, switching a screen, drawing.

`test/cube-machine.test.ts` model-checks the product. With the continuous values (clock, pose, how far a turn has
got) abstracted away it is finite, about ten thousand states; the test visits every one reachable under 23 kinds of
event and checks five invariants on each step, among them that a failed cube never moves and that a drag is only
ever under way on a cube on show. A broken invariant fails the test with the shortest run of events that breaks it.
Only the first concrete state to reach each abstract one is checked, so this explores the product; it does not prove it.

## Develop

```sh
pnpm install
pnpm build && pnpm dev   # demo/ runs against dist/, what would be published, on 127.0.0.1:5188
pnpm build:demo          # both demo pages, built into site/
pnpm test
pnpm typecheck
```

The demo at `/` is a scroll-through landing page: it opens on the Rubik's colours and changes what the screens show,
the program and the spread as you scroll. The playground at `/playground/` has a control for every runtime option;
it takes `?video=/clip.mp4` to put a clip on every other channel, and its buttons, or the keys `R L U D F B M E S`
(with Shift for counter-clockwise), turn a face. Both expose the cube as `window.cube` for the console. Every push to `main` deploys them to
[GitHub Pages](https://yeonseong-lee.github.io/cube/) (`.github/workflows/pages.yml`).

Tested with three 0.170 and 0.187 in desktop Chrome, and in Safari on the iOS 17.2 simulator (rendering, muted
inline video, touch drag and scroll, reduced motion). Real iOS and Android devices, and other three versions, are
untested.

## License

MIT
