import type { Source } from "screen-cube";

// Every channel is drawn here, on a 256-pixel square canvas, and handed to the cube as a data URL:
// no assets to fetch, nothing cross-origin.
const SIZE = 256;
const MONO = "600 {px}px 'JetBrains Mono', ui-monospace, monospace";
const mono = (px: number) => MONO.replace("{px}", String(px));

function draw(paint: (g: CanvasRenderingContext2D, s: number) => void): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d")!;
  paint(g, SIZE);
  return canvas.toDataURL("image/png");
}

function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, color: string,
  align: CanvasTextAlign = "center") {
  g.font = mono(px);
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** SMPTE colour bars, the three-band version. */
const bars = (accent: string) => draw((g, s) => {
  const top = ["#c0c0c0", "#c0c000", "#00c0c0", "#00c000", "#c000c0", "#c00000", "#0000c0"];
  const mid = ["#0000c0", "#131313", "#c000c0", "#131313", "#00c0c0", "#131313", "#c0c0c0"];
  const w = s / 7;
  top.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * w, 0, w + 1, s * 0.67); });
  mid.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * w, s * 0.67, w + 1, s * 0.08); });
  const low = ["#00214c", "#ffffff", "#32006a", "#131313", "#090909", "#131313", "#1d1d1d", "#131313"];
  const lw = [1.25, 1.25, 1.25, 1.25, 1 / 3, 1 / 3, 1 / 3, 1].map((f) => f * w);
  let x = 0;
  low.forEach((c, i) => { g.fillStyle = c; g.fillRect(x, s * 0.75, lw[i] + 1, s * 0.25); x += lw[i]; });
  label(g, "CH 01", s - 10, s * 0.875, 15, accent, "right");
});

/** A test card: grid, circle, ramps and a name. */
const testCard = (accent: string) => draw((g, s) => {
  g.fillStyle = "#3a3d3b";
  g.fillRect(0, 0, s, s);
  g.strokeStyle = "#e9eae4";
  g.lineWidth = 1.5;
  for (let i = 0; i <= 8; i++) {
    const p = (i * s) / 8;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, s); g.moveTo(0, p); g.lineTo(s, p); g.stroke();
  }
  g.fillStyle = "#151615";
  g.beginPath(); g.arc(s / 2, s / 2, s * 0.36, 0, Math.PI * 2); g.fill();
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const v = Math.round((i / (steps - 1)) * 255);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(s * 0.2 + (i * s * 0.6) / steps, s * 0.56, s * 0.6 / steps + 1, s * 0.1);
  }
  const hues = ["#ff2d55", "#ffcc00", "#00d4ff", "#4cd964"];
  hues.forEach((c, i) => { g.fillStyle = c; g.fillRect(s * 0.2 + (i * s * 0.6) / 4, s * 0.31, s * 0.15 + 1, s * 0.08); });
  g.strokeStyle = "#e9eae4";
  g.lineWidth = 2;
  g.beginPath(); g.arc(s / 2, s / 2, s * 0.36, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(s / 2, s * 0.14); g.lineTo(s / 2, s * 0.86); g.stroke();
  g.fillStyle = "#111";
  g.fillRect(s * 0.27, s * 0.43, s * 0.46, s * 0.12);
  label(g, "SCREEN·CUBE", s / 2, s * 0.49, 15, accent);
});

/** A film leader's countdown frame. */
const countdown = (n: number) => draw((g, s) => {
  g.fillStyle = "#cfcabb";
  g.fillRect(0, 0, s, s);
  g.strokeStyle = "#1d1b17";
  g.lineWidth = 3;
  g.beginPath(); g.arc(s / 2, s / 2, s * 0.38, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(s / 2, s / 2, s * 0.3, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.stroke();
  // The sweep, a quarter gone.
  g.fillStyle = "rgba(29,27,23,0.28)";
  g.beginPath(); g.moveTo(s / 2, s / 2); g.arc(s / 2, s / 2, s * 0.3, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * (10 - n)) / 10); g.fill();
  g.font = `700 ${s * 0.42}px 'Instrument Serif', Georgia, serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#1d1b17";
  g.fillText(String(n), s / 2, s * 0.53);
});

/** A channel ident: big number, call sign, a programme line. */
const ident = (number: string, name: string, line: string, bg: string, fg: string) => draw((g, s) => {
  const grad = g.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0, bg);
  grad.addColorStop(1, "#050605");
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  g.font = `400 ${s * 0.62}px 'Instrument Serif', Georgia, serif`;
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.fillStyle = fg;
  g.fillText(number, s * 0.08, s * 0.62);
  g.fillRect(s * 0.08, s * 0.72, s * 0.84, 2);
  label(g, name, s * 0.08, s * 0.8, 17, fg, "left");
  label(g, line, s * 0.08, s * 0.89, 11, "rgba(255,255,255,0.6)", "left");
});

/** An oscilloscope trace on phosphor green. */
const scope = () => draw((g, s) => {
  g.fillStyle = "#03110a";
  g.fillRect(0, 0, s, s);
  g.strokeStyle = "rgba(80,255,160,0.16)";
  g.lineWidth = 1;
  for (let i = 1; i < 10; i++) {
    const p = (i * s) / 10;
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, s); g.moveTo(0, p); g.lineTo(s, p); g.stroke();
  }
  g.shadowColor = "#5dffa8";
  g.shadowBlur = 10;
  g.strokeStyle = "#8dffc0";
  g.lineWidth = 2.5;
  g.beginPath();
  for (let x = 0; x <= s; x += 2) {
    const t = x / s;
    const y = s / 2 + Math.sin(t * Math.PI * 6) * s * 0.22 * Math.sin(t * Math.PI) + Math.sin(t * Math.PI * 23) * 6;
    x ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.stroke();
  g.shadowBlur = 0;
  label(g, "1 kHz  −18 dBFS", 10, s - 14, 11, "#5dffa8", "left");
});

/** Blue "no signal" screen. */
const noSignal = () => draw((g, s) => {
  g.fillStyle = "#1430c8";
  g.fillRect(0, 0, s, s);
  label(g, "NO SIGNAL", s / 2, s / 2 - 6, 24, "#f2f4ff");
  label(g, "AV 2", s / 2, s / 2 + 22, 13, "rgba(242,244,255,0.7)");
});

/** A clock face, the station clock before the news. */
const clock = (accent: string) => draw((g, s) => {
  g.fillStyle = "#0b0c0b";
  g.fillRect(0, 0, s, s);
  const c = s / 2;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const big = i % 5 === 0;
    g.fillStyle = big ? "#f3f1e8" : "rgba(243,241,232,0.35)";
    g.beginPath();
    g.arc(c + Math.sin(a) * s * 0.4, c - Math.cos(a) * s * 0.4, big ? 4.5 : 2, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "#f3f1e8";
  g.lineCap = "round";
  const hand = (turn: number, length: number, width: number) => {
    const a = turn * Math.PI * 2;
    g.lineWidth = width;
    g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.sin(a) * length, c - Math.cos(a) * length); g.stroke();
  };
  hand(8.98 / 12, s * 0.2, 7);
  hand(59 / 60, s * 0.32, 5);
  g.strokeStyle = accent;
  hand(42 / 60, s * 0.34, 2);
  label(g, "NEWS", c, s * 0.7, 13, accent);
});

/** The channels, in order. The page's accent colours the cards' captions. */
export function storyChannels(accent: string): Source[] {
  return [
    { title: "Bars", image: bars(accent) },
    { title: "Test card", image: testCard(accent) },
    { title: "Leader", image: countdown(3) },
    { title: "Channel 4", image: ident("4", "KCUB", "late film · 23:40", "#4a1d5c", "#ffd4f4") },
    { title: "Scope", image: scope() },
    { title: "No signal", image: noSignal() },
    { title: "Clock", image: clock(accent) },
    { title: "Channel 9", image: ident("9", "WSCR", "weather at the top", "#0d4b46", "#c9fff3") },
    { title: "Leader 2", image: countdown(7) },
  ];
}
