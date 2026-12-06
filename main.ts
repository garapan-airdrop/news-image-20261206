// The World Today — Front Page of 6 December 2026.
// A deterministic newspaper front page drawn from scratch with Node's
// standard library only: a 5x7 bitmap font, a small vector canvas and a
// hand-rolled PNG encoder. No network, no timestamps, no randomness.
// Run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Output: <out>/entry.png, 1024x1024, byte-identical on every run.

import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

// ---------------------------------------------------------------- PNG ----
// CRC-32 (IEEE) table, built once at load.
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

// Encode raw RGB rows (filter byte 0 per scanline) as a PNG.
function encodePng(width: number, height: number, rgb: Buffer): Buffer {
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0;
    rgb.copy(raw, y * (1 + width * 3) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- Canvas ----
type RGB = [number, number, number];

const PAPER: RGB = [246, 241, 229];
const INK: RGB = [26, 24, 20];
const RED: RGB = [178, 34, 28];
const NAVY: RGB = [31, 58, 95];
const GOLD: RGB = [176, 132, 40];
const ORANGE: RGB = [224, 110, 30];
const GREY: RGB = [105, 105, 100];
const LIGHT: RGB = [232, 226, 210];
const TEAL: RGB = [32, 110, 102];

class Canvas {
  readonly w: number;
  readonly h: number;
  private buf: Buffer;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w; this.h = h;
    this.buf = Buffer.alloc(w * h * 3);
    this.fillRect(0, 0, w, h, bg);
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0]; this.buf[i + 1] = c[1]; this.buf[i + 2] = c[2];
  }
  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) this.set(i, j, c);
  }
  // Bresenham line, thickness in pixels.
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, t = 1): void {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, x = x0, y = y0;
    for (;;) {
      this.fillRect(x - ((t / 2) | 0), y - ((t / 2) | 0), t, t, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB, fill = true): void {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const d = x * x + y * y;
        if (fill ? d <= r * r : d <= r * r && d >= (r - 1) * (r - 1)) this.set(cx + x, cy + y, c);
      }
  }
  // Filled triangle.
  tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    const minX = Math.min(x0, x1, x2), maxX = Math.max(x0, x1, x2);
    const minY = Math.min(y0, y1, y2), maxY = Math.max(y0, y1, y2);
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (d === 0) return;
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++) {
        const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d;
        const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d;
        const g = 1 - a - b;
        if (a >= 0 && b >= 0 && g >= 0) this.set(x, y, c);
      }
  }
  toPng(): Buffer {
    return encodePng(this.w, this.h, this.buf);
  }
}

// -------------------------------------------------------------- Font -----
// 5x7 bitmap font, drawn from a clean-room glyph set. Each glyph is 7 rows
// of 5 bits ('#' = ink). Only the characters the page needs are defined.
const GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  ":": ["00000", "01100", "00000", "00000", "01100", "00000", "00000"],
  ";": ["00000", "01100", "00000", "01100", "01100", "00100", "01000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "$": ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "<": ["00010", "00100", "01000", "10000", "01000", "00100", "00010"],
  ">": ["01000", "00100", "00010", "00001", "00010", "00100", "01000"],
};

function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}

function drawText(cv: Canvas, s: string, x: number, y: number, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = GLYPHS[ch] ?? GLYPHS["?"];
    for (let r = 0; r < 7; r++)
      for (let col = 0; col < 5; col++)
        if (g[r][col] === "1")
          cv.fillRect(cx + col * scale, y + r * scale, scale, scale, c);
    cx += 6 * scale;
  }
}

function drawTextCentred(cv: Canvas, s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(cv, s, cx - ((textWidth(s, scale) / 2) | 0), y, scale, c);
}

// Greedy word wrap; returns lines that fit maxW pixels at the given scale.
function wrapText(s: string, maxW: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (textWidth(next, scale) <= maxW || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawPara(cv: Canvas, s: string, x: number, y: number, maxW: number, scale: number, c: RGB, leading: number): number {
  const lines = wrapText(s, maxW, scale);
  for (let i = 0; i < lines.length; i++)
    drawText(cv, lines[i], x, y + i * leading, scale, c);
  return y + lines.length * leading;
}

// --------------------------------------------------------- Pictograms ----
// Small flat-colour scenes, one per story, drawn with the canvas primitives
// above. Each fits inside a (x, y, w, h) box and uses the story's accent.

function picTunnel(cv: Canvas, x: number, y: number, w: number, h: number): void {
  // Night sky, tunnel mouth, trapped bus and flames.
  cv.fillRect(x, y, w, h, [38, 38, 44]);
  cv.fillRect(x, y + h - 26, w, 26, [70, 66, 60]); // road
  cv.fillRect(x + 8, y + 8, w - 16, h - 34, [24, 24, 28]); // tunnel dark
  // Arch glow
  cv.tri(x + w / 2 - 34, y + h - 26, x + w / 2, y + 18, x + w / 2 + 34, y + h - 26, ORANGE);
  cv.tri(x + w / 2 - 20, y + h - 26, x + w / 2, y + 34, x + w / 2 + 20, y + h - 26, GOLD);
  cv.tri(x + w / 2 - 9, y + h - 26, x + w / 2, y + 52, x + w / 2 + 9, y + h - 26, [245, 220, 90]);
  // Bus silhouette caught in the smoke
  cv.fillRect(x + 14, y + h - 52, 52, 26, [200, 200, 195]);
  cv.fillRect(x + 18, y + h - 48, 10, 8, NAVY);
  cv.fillRect(x + 32, y + h - 48, 10, 8, NAVY);
  cv.fillRect(x + 46, y + h - 48, 10, 8, NAVY);
  // Smoke puffs
  cv.circle(x + w - 30, y + 22, 10, GREY);
  cv.circle(x + w - 48, y + 14, 7, GREY);
  cv.circle(x + 26, y + 20, 8, GREY);
}

function picGavel(cv: Canvas, x: number, y: number, w: number, h: number): void {
  // Scales of justice on a navy field: beam, two pans, pillar.
  cv.fillRect(x, y, w, h, NAVY);
  cv.fillRect(x + w / 2 - 3, y + 14, 6, h - 34, GOLD); // pillar
  cv.fillRect(x + 14, y + 22, w - 28, 5, GOLD); // beam
  cv.line(x + 16, y + 27, x + 16, y + 52, GOLD, 3);
  cv.line(x + w - 16, y + 27, x + w - 16, y + 52, GOLD, 3);
  cv.tri(x + 4, y + 52, x + 28, y + 52, x + 16, y + 66, GOLD);
  cv.tri(x + w - 28, y + 52, x + w - 4, y + 52, x + w - 16, y + 66, GOLD);
  cv.circle(x + w / 2, y + 14, 6, GOLD);
  cv.fillRect(x + 10, y + h - 14, w - 20, 6, GOLD); // base
}

function picRocket(cv: Canvas, x: number, y: number, w: number, h: number): void {
  // A missile rising over a desert horizon, warning-red sky.
  cv.fillRect(x, y, w, h, [196, 84, 52]);
  cv.fillRect(x, y + h - 30, w, 30, [122, 82, 44]); // dunes
  cv.tri(x, y + h - 30, x + w / 2, y + h - 52, x + w, y + h - 30, [150, 100, 55]);
  // Rocket body, diagonal
  const cx = x + w / 2, cy = y + h / 2 + 1;
  cv.tri(cx - 6, cy - 20, cx + 6, cy - 20, cx, cy - 38, [240, 238, 230]);
  cv.fillRect(cx - 6, cy - 20, 12, 30, [240, 238, 230]);
  cv.tri(cx - 6, cy + 10, cx - 16, cy + 22, cx - 6, cy + 16, RED);
  cv.tri(cx + 6, cy + 10, cx + 16, cy + 22, cx + 6, cy + 16, RED);
  cv.tri(cx - 5, cy + 10, cx + 5, cy + 10, cx, cy + 32, GOLD);
  cv.circle(cx, cy - 8, 3, RED);
  // Stars
  cv.circle(x + 16, y + 16, 2, [255, 240, 180]);
  cv.circle(x + w - 20, y + 26, 2, [255, 240, 180]);
  cv.circle(x + w - 40, y + 12, 2, [255, 240, 180]);
}

function picBars(cv: Canvas, x: number, y: number, w: number, h: number): void {
  // Rising casualty bars on a slate field, all inside the picture box.
  cv.fillRect(x, y, w, h, [52, 66, 82]);
  const base = y + h - 10;
  const bars: Array<[number, number, RGB]> = [
    [14, 20, [140, 160, 180]],
    [38, 32, [170, 185, 200]],
    [62, 44, [205, 215, 225]],
    [86, 56, RED],
  ];
  for (const [bx, bh, c] of bars) cv.fillRect(x + bx, base - bh, 16, bh, c);
  drawText(cv, "600K", x + 8, y + 6, 2, [255, 255, 255]);
}

function picMine(cv: Canvas, x: number, y: number, w: number, h: number): void {
  // A mountain, a mine mouth and a helmet lamp in the dark.
  cv.fillRect(x, y, w, h, [74, 60, 44]);
  cv.tri(x, y + h, x + w / 2, y + 8, x + w, y + h, [96, 80, 58]);
  cv.tri(x + w / 2 - 14, y + 26, x + w / 2 + 14, y + 26, x + w / 2, y + 8, [235, 228, 210]);
  cv.fillRect(x + w / 2 - 20, y + h - 34, 40, 34, [20, 18, 16]); // mine mouth
  cv.fillRect(x + w / 2 - 20, y + h - 34, 40, 5, [140, 120, 80]);
  cv.circle(x + w / 2, y + h - 16, 5, GOLD); // lamp
  cv.circle(x + 16, y + 16, 3, [255, 240, 180]);
  cv.circle(x + w - 18, y + 22, 3, [255, 240, 180]);
}

function picHouse(cv: Canvas, x: number, y: number, w: number, h: number): void {
  // The White House front: pediment, columns, flag.
  cv.fillRect(x, y, w, h, [214, 226, 232]);
  cv.tri(x + 10, y + 26, x + w / 2, y + 6, x + w - 10, y + 26, [245, 244, 238]);
  cv.fillRect(x + 10, y + 26, w - 20, 8, [245, 244, 238]);
  for (let i = 0; i < 4; i++) {
    const cx = x + 22 + i * ((w - 44) / 3);
    cv.fillRect(cx - 5, y + 34, 10, h - 44, [250, 249, 244]);
  }
  cv.fillRect(x + 8, y + h - 12, w - 16, 8, [245, 244, 238]);
  cv.line(x + w - 16, y + 6, x + w - 16, y + 30, INK, 2);
  cv.tri(x + w - 16, y + 6, x + w - 2, y + 11, x + w - 16, y + 16, RED);
  cv.circle(x + w / 2, y + 18, 4, NAVY);
}

// -------------------------------------------------------------- Layout ---
function rule(cv: Canvas, x: number, y: number, w: number, t: number, c: RGB): void {
  cv.fillRect(x, y, w, t, c);
}

function kicker(cv: Canvas, s: string, x: number, y: number, c: RGB): void {
  drawText(cv, s, x, y, 2, c);
}

// A story cell: kicker, headline (up to 3 lines), summary, optional picture.
function storyCell(
  cv: Canvas, x: number, y: number, w: number, h: number,
  kick: string, kc: RGB, head: string, body: string,
  pic: ((cv: Canvas, x: number, y: number, w: number, hh: number) => void) | null,
): void {
  let cy = y;
  kicker(cv, kick, x, cy, kc);
  cy += 22;
  const headLines = wrapText(head, w, 3);
  for (const ln of headLines.slice(0, 3)) {
    drawText(cv, ln, x, cy, 3, INK);
    cy += 26;
  }
  cy += 4;
  if (pic) {
    const pw = Math.min(150, w);
    const ph = 74;
    pic(cv, x, cy, pw, ph);
    const bx = x + pw + 12;
    drawPara(cv, body, bx, cy + 2, w - pw - 12, 2, INK, 19);
    cy += ph + 8;
  } else {
    cy = drawPara(cv, body, x, cy, w, 2, INK, 19);
  }
  void cy; void h;
}

// ------------------------------------------------------------- Content ---
// Verified from Reuters, CCTV/Xinhua, AP wires and major outlets reporting
// on the morning of Sunday 6 December 2026 (events of 5-6 Dec, first
// reported on 6 Dec in Asian time zones unless noted).

interface Story {
  kick: string;
  kc: RGB;
  head: string;
  body: string;
  pic: ((cv: Canvas, x: number, y: number, w: number, hh: number) => void) | null;
}

const LEAD: Story = {
  kick: "CHINA - DISASTER",
  kc: RED,
  head: "TUNNEL FIRE KILLS 26 IN CHINA",
  body: "A lorry caught fire in the Jikeng tunnel in Fujian late on Friday, trapping a bus and other vehicles in thick smoke. State media put the dead at 26; the driver was detained and an inquiry is under way.",
  pic: picTunnel,
};

const STORIES: Story[] = [
  {
    kick: "UNITED STATES - JUSTICE",
    kc: NAVY,
    head: "FORT HOOD SHOOTER EXECUTED",
    body: "Nidal Hasan was put to death by firing squad at Fort Hood, the US military's first execution since 1961.",
    pic: picGavel,
  },
  {
    kick: "MIDDLE EAST - ESCALATION",
    kc: RED,
    head: "SAUDI COALITION HITS BACK AS HOUTHIS THREATEN RIYADH",
    body: "A Saudi-led coalition hit back after the Houthis threatened Riyadh, raising fears of a wider Gulf war.",
    pic: picRocket,
  },
  {
    kick: "UKRAINE - WAR",
    kc: NAVY,
    head: "600,000 RUSSIAN TROOPS KILLED, SAYS UK SPY CHIEF",
    body: "Britain's spy chief said over 600,000 Russian troops have been killed in Ukraine as the war grinds on.",
    pic: picBars,
  },
  {
    kick: "PAKISTAN - ATTACK",
    kc: RED,
    head: "EIGHT KILLED IN MINE ATTACK",
    body: "Australian and South African nationals were among eight killed as gunmen stormed the Reko Diq mine in Balochistan.",
    pic: picMine,
  },
  {
    kick: "UNITED STATES - POLITICS",
    kc: NAVY,
    head: "TRUMP NAMES WALTZ PRESS SECRETARY",
    body: "President Trump picked UN ambassador Mike Waltz as his next White House press secretary from 1 January.",
    pic: picHouse,
  },
];

const ALSO: string[] = [
  "CHINA TESTS SATELLITE MISSILE SHIELD, REUTERS REPORTS",
  "UN CHIEF: HORMUZ COULD REOPEN IF US RESPECTS IRAN'S NUCLEAR RIGHTS",
  "BITCOIN FALLS BELOW $41,000, HALVED IN A MONTH",
];

// ---------------------------------------------------------------- Page ---
function buildPage(): Buffer {
  const W = 1024, H = 1024;
  const cv = new Canvas(W, H, PAPER);
  const M = 28; // margin

  // Outer double border.
  cv.fillRect(8, 8, W - 16, 3, INK);
  cv.fillRect(8, H - 11, W - 16, 3, INK);
  cv.fillRect(8, 8, 3, H - 16, INK);
  cv.fillRect(W - 11, 8, 3, H - 16, INK);

  // Masthead.
  drawTextCentred(cv, "THE WORLD TODAY", W / 2, 26, 7, INK);
  rule(cv, M, 96, W - 2 * M, 3, INK);
  rule(cv, M, 102, W - 2 * M, 1, INK);
  drawText(cv, "SUNDAY, 6 DECEMBER 2026", M, 114, 2, INK);
  drawText(cv, "FRONT PAGE", W - M - textWidth("FRONT PAGE", 2), 114, 2, RED);
  rule(cv, M, 138, W - 2 * M, 2, INK);

  // Lead story, full width.
  let y = 152;
  kicker(cv, LEAD.kick, M, y, LEAD.kc);
  y += 22;
  for (const ln of wrapText(LEAD.head, W - 2 * M, 4).slice(0, 2)) {
    drawText(cv, ln, M, y, 4, INK);
    y += 34;
  }
  y += 2;
  const leadPicW = 300, leadPicH = 168;
  picTunnel(cv, M, y, leadPicW, leadPicH);
  drawPara(cv, LEAD.body, M + leadPicW + 16, y + 4, W - 2 * M - leadPicW - 16, 2, INK, 20);
  y += leadPicH + 14;
  rule(cv, M, y, W - 2 * M, 2, INK);
  y += 14;

  // Grid: two columns, rows of two stories; last row: story 5 + Also today.
  const colW = (W - 2 * M - 24) / 2;
  const rowH = 178;
  for (let r = 0; r < 3; r++) {
    const ry = y + r * rowH;
    if (r < 2) {
      storyCell(cv, M, ry, colW, rowH, STORIES[r * 2].kick, STORIES[r * 2].kc, STORIES[r * 2].head, STORIES[r * 2].body, STORIES[r * 2].pic);
      storyCell(cv, M + colW + 24, ry, colW, rowH, STORIES[r * 2 + 1].kick, STORIES[r * 2 + 1].kc, STORIES[r * 2 + 1].head, STORIES[r * 2 + 1].body, STORIES[r * 2 + 1].pic);
    } else {
      storyCell(cv, M, ry, colW, rowH, STORIES[4].kick, STORIES[4].kc, STORIES[4].head, STORIES[4].body, STORIES[4].pic);
      // Also today box.
      const bx = M + colW + 24;
      cv.fillRect(bx, ry, colW, rowH - 12, LIGHT);
      cv.fillRect(bx, ry, colW, 3, GOLD);
      drawText(cv, "ALSO TODAY", bx + 12, ry + 12, 2, GOLD);
      let ay = ry + 38;
      for (const item of ALSO) {
        drawText(cv, "*", bx + 12, ay, 2, RED);
        ay = drawPara(cv, item, bx + 30, ay, colW - 44, 2, INK, 17);
        ay += 6;
      }
    }
    if (r < 2) rule(cv, M, y + (r + 1) * rowH - 8, W - 2 * M, 1, GREY);
  }
  y += 3 * rowH;

  // Footer.
  rule(cv, M, y + 2, W - 2 * M, 2, INK);
  drawText(cv, "SOURCES: REUTERS, CCTV/XINHUA, AP", M, y + 12, 1, GREY);
  drawText(cv, "THE WORLD TODAY - 6 DECEMBER 2026", W - M - textWidth("THE WORLD TODAY - 6 DECEMBER 2026", 1), y + 12, 1, GREY);

  return cv.toPng();
}

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "out";
  mkdirSync(outDir, { recursive: true });
  const png = buildPage();
  writeFileSync(`${outDir}/entry.png`, png);
}

main();


