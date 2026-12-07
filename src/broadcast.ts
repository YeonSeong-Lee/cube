import { CanvasTexture, NoColorSpace } from "three";
import type { Screen } from "./cube-state";

/** One channel of the cube. Give it a `video` to play, an `image` to show until then, or both. */
export interface Source {
  /** Shown on the card until a picture arrives, and the only thing shown if none ever does. */
  title?: string;
  /** The card's own colour, any CSS colour. Default a near-black. */
  color?: string;
  /** A still, used while the video loads and for devices that never play it. */
  image?: string;
  video?: string;
  /** Seconds into the video where it loops back to, for a recording that opens on something dull. */
  start?: number;
}

/** Chooses the channel (0 … count - 1) that `screen` shows during `epoch`. */
export type Program = (screen: Screen, epoch: number, count: number) => number;

/**
 * The default line-up: each face of the solved cube shows one channel, and every epoch moves the
 * whole line-up on by one. The twists then shuffle the faces into a mosaic.
 */
export const defaultProgram: Program = (screen, epoch, count) => (screen.face + epoch) % count;

/**
 * The six colours of a Rubik's cube, in face order (+x, -x, +y, -y, +z, -z): right red, left orange,
 * up white, down yellow, front green, back blue. With {@link defaultProgram} each face starts on one colour, as
 * on a solved cube, though the screens' own tints still shift some of them.
 */
export const defaultSources: readonly Source[] = Object.freeze(
  ["#c41e3a", "#ff5800", "#ffffff", "#ffd500", "#009e60", "#0051ba"].map((color) => Object.freeze({ color })),
);

/** Folds any number, however a program computed it, onto a channel that exists. */
export const wrapChannel = (value: number, count: number) => {
  const whole = Math.floor(Number.isFinite(value) ? value : 0);
  return ((whole % count) + count) % count;
};

/** How the pictures are packed into the one sheet every screen samples. */
export function sheetLayout(count: number, resolution = 256) {
  const columns = Math.max(1, Math.ceil(Math.sqrt(count)));
  const rows = Math.ceil(count / columns);
  // Keep the sheet within the smallest texture limit that still matters, 4096 pixels a side.
  const cell = Math.max(32, Math.min(resolution, Math.floor(4096 / Math.max(columns, rows))));
  return { columns, rows, cell };
}

export interface BroadcastOptions {
  resolution?: number;
  crossOrigin: "anonymous" | "use-credentials" | null;
  accent: string;
  /** Called when a picture arrived while nothing else was asking for a frame. */
  changed: () => void;
}

export function createBroadcast(sources: readonly Source[], options: BroadcastOptions) {
  const { columns, rows, cell } = sheetLayout(sources.length, options.resolution);
  const canvas = document.createElement("canvas");
  canvas.width = columns * cell;
  canvas.height = rows * cell;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("screen-cube: a 2D canvas is unavailable");
  const texture = new CanvasTexture(canvas);
  // The screen shader works on the stored values directly, so nothing is converted on upload.
  texture.colorSpace = NoColorSpace;
  texture.flipY = false;
  const origin = (index: number) => ({ x: (index % columns) * cell, y: Math.floor(index / columns) * cell });

  /** Paints one square of the sheet from the middle of a picture of any shape. */
  const cover = (source: CanvasImageSource, width: number, height: number, index: number) => {
    const side = Math.min(width, height);
    const { x, y } = origin(index);
    context.drawImage(source, (width - side) / 2, (height - side) / 2, side, side, x, y, cell, cell);
  };
  const card = (index: number, { title = "", color = "#141614" }: Source) => {
    const { x, y } = origin(index);
    context.fillStyle = color;
    context.fillRect(x, y, cell, cell);
    if (!title) return;
    context.fillStyle = options.accent;
    context.font = `500 ${Math.round(cell * 0.117)}px system-ui, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(title, x + cell / 2, y + cell / 2, cell - cell * 0.125);
  };

  /**
   * Whether a picture can go on the sheet. One from another origin without CORS headers would taint
   * it, and a tainted canvas is never uploaded again: every screen would freeze, not only its own.
   * The test spends a throwaway 1px canvas, since a canvas once tainted stays so.
   */
  const readable = (source: CanvasImageSource, index: number) => {
    const probe = document.createElement("canvas").getContext("2d");
    if (!probe) return true;
    probe.drawImage(source, 0, 0, 1, 1);
    try {
      probe.getImageData(0, 0, 1, 1);
      return true;
    } catch {
      const { image, video } = sources[index];
      console.warn(`screen-cube: ${video ?? image} is from another origin without CORS headers; its card is shown instead`);
      return false;
    }
  };

  let disposed = false;
  let fresh = true;
  const players: ({ video: HTMLVideoElement; fresh: boolean; shown: boolean; blocked?: boolean } | undefined)[] = [];
  // Cards fill every square, so a channel with no picture, or one that fails to load, is still a screen.
  sources.forEach((source, index) => card(index, source));
  sources.forEach((source, index) => {
    if (!source.image) return;
    const image = new Image();
    image.decoding = "async";
    if (options.crossOrigin) image.crossOrigin = options.crossOrigin;
    image.onload = () => {
      // Once a video frame has landed, the still must not paint over it.
      if (disposed || players[index]?.shown || !readable(image, index)) return;
      cover(image, image.naturalWidth, image.naturalHeight, index);
      fresh = true;
      options.changed();
    };
    image.src = source.image;
  });

  // The players are real elements in the page, 1px and invisible: some browsers will not play a detached video.
  const host = document.createElement("div");
  host.className = "screen-cube-videos";
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
  let wanted = false;
  let timers: number[] = [];
  const play = (video: HTMLVideoElement) => { void video.play().catch(() => {}); };
  const tune = (index: number) => {
    const source = sources[index];
    if (disposed || !source.video || players[index]) return;
    const video = document.createElement("video");
    const player = { video, fresh: false, shown: false };
    players[index] = player;
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.tabIndex = -1;
    const start = source.start ?? 0;
    video.loop = !start;
    if (start) {
      video.addEventListener("loadedmetadata", () => { video.currentTime = start; }, { once: true });
      video.addEventListener("ended", () => { video.currentTime = start; if (wanted) play(video); });
    }
    // Only frames that were actually presented are copied, not every display refresh.
    const arrived = () => {
      player.fresh = true;
      if (!disposed) video.requestVideoFrameCallback(arrived);
    };
    if (typeof video.requestVideoFrameCallback === "function") video.requestVideoFrameCallback(arrived);
    else video.addEventListener("timeupdate", () => { player.fresh = true; });
    if (options.crossOrigin) video.crossOrigin = options.crossOrigin;
    video.src = source.video;
    host.append(video);
    if (wanted) play(video);
  };

  return {
    texture,
    grid: { columns, rows },
    /** Requests up to `limit` recordings in all, one after another, and keeps them running. */
    start(limit: number) {
      if (!host.isConnected) document.body.append(host);
      const pending = sources.map((source, index) => (source.video && !players[index] ? index : -1))
        .filter((index) => index >= 0)
        .slice(0, Math.max(0, limit - players.filter(Boolean).length));
      timers.push(...pending.map((index, order) => window.setTimeout(() => tune(index), order * 350)));
    },
    setPlaying(on: boolean) {
      if (wanted === on) return;
      wanted = on;
      for (const player of players) {
        if (!player || player.blocked) continue;
        if (on) play(player.video);
        else player.video.pause();
      }
    },
    /** Copies any new video frames onto the sheet; true when it needs uploading again. */
    update() {
      for (const [index, player] of players.entries()) {
        if (!player?.fresh || player.blocked || player.video.readyState < 2) continue;
        player.fresh = false;
        // A video's origin cannot change, so its first frame decides for good.
        if (!player.shown && !readable(player.video, index)) {
          player.blocked = true;
          player.video.pause();
          continue;
        }
        player.shown = true;
        cover(player.video, player.video.videoWidth, player.video.videoHeight, index);
        fresh = true;
      }
      if (!fresh) return false;
      fresh = false;
      texture.needsUpdate = true;
      return true;
    },
    get playing() {
      return players.filter((player) => player && !player.video.paused).length;
    },
    dispose() {
      disposed = true;
      timers.forEach(clearTimeout);
      timers = [];
      for (const player of players) {
        if (!player) continue;
        player.video.pause();
        player.video.removeAttribute("src");
        player.video.load();
      }
      host.remove();
      texture.dispose();
    },
  };
}

export type Broadcast = ReturnType<typeof createBroadcast>;
