import type { Orbit } from "./orbit";

export interface DragOptions {
  /** The element a drag starts on. */
  target: HTMLElement;
  /** Gets `data-dragging` while a drag is under way, and `touch-action: pan-y` when it is the target. */
  canvas: HTMLCanvasElement;
  orbit: Orbit;
  /** Radians per pixel dragged. */
  speed: number;
  /** Whether a fling carries on after letting go. */
  inertia: boolean;
  /** Asked when a pointer goes down; false ignores it. */
  allowed: () => boolean;
  /** The cube turned and needs drawing. */
  moved: () => void;
}

/** Turns `orbit` by dragging on `target`. Owns its listeners and gives them back on `detach`. */
export function attachDrag(options: DragOptions) {
  const { target, canvas, orbit } = options;
  let drag: { id: number; x: number; y: number; time: number; moved: boolean; scrolls: boolean } | null = null;

  const end = () => {
    drag = null;
    delete canvas.dataset.dragging;
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || !options.allowed()) return;
    if ((event.target as Element).closest("a, button, input, video")) return;
    // Whether a touch here may also scroll the page vertically, which the browser decides for itself.
    const scrolls = event.pointerType !== "mouse" &&
      /auto|manipulation|pan-y/.test(getComputedStyle(event.currentTarget as Element).touchAction);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, moved: false, scrolls };
  };
  const move = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    // A touch that sets off more down than across is the page scrolling; leave the cube where it is.
    if (!drag.moved && drag.scrolls && Math.abs(dy) > Math.abs(dx)) {
      drag = null;
      return;
    }
    if (!drag.moved) canvas.dataset.dragging = "true";
    drag.moved = true;
    const seconds = Math.max(0.008, (event.timeStamp - drag.time) / 1000);
    const yaw = dx * options.speed, pitch = dy * options.speed;
    orbit.rotate(yaw, pitch);
    // The last movement carries on as inertia after the pointer lets go.
    orbit.fling(yaw / seconds, pitch / seconds);
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.time = event.timeStamp;
    options.moved();
  };
  const up = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.moved && !options.inertia) orbit.stop();
    end();
  };

  // Let a page still scroll vertically over a canvas that is turned by dragging sideways.
  const touchAction = canvas.style.touchAction;
  if (target === canvas && !touchAction) canvas.style.touchAction = "pan-y";
  target.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);

  return {
    /** A pointer is down on the cube; the idle turn waits until it lets go. */
    get active() { return drag !== null; },
    /** Drops a drag under way, as if the pointer had let go without a fling. */
    cancel: end,
    detach() {
      end();
      target.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      canvas.style.touchAction = touchAction;
    },
  };
}

export type Drag = ReturnType<typeof attachDrag>;
