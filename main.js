// The Greenhouse Loft: a rooftop greenhouse where six animal coworkers spend
// the day. Two work at desks under the windows, three chat on sofas around a
// low table, and a hedgehog on a library ladder writes emoji sums on the
// chalkboard.
//
// The scene is drawn in a 1600 x 900 space, scaled to fit the window.
// Everything moves from the wall-clock time and date (who speaks, what the
// board says, day and night, rain), so every page shows about the same scene
// without sending anything through the room.

const W = 1600;
const H = 900;
const FLOOR = 740;
const FRAME_MS = 33;

const C = {
  frame: "#1f1a14",
  plaster: "#eadcc1",
  plasterLow: "#d6c19c",
  copper: "#b0703f",
  patina: "#6fa597",
  wood: "#9a6a43",
  woodDark: "#6b4529",
  woodLight: "#c0905f",
  floor: "#a5714a",
  moss: "#5f7f45",
  mossDark: "#3f5a33",
  leaf: "#4c7a43",
  leafDark: "#355c35",
  leafLight: "#8fb46a",
  clay: "#c27a52",
  linen: "#efe6d2",
  ochre: "#d9a441",
  rust: "#b8643f",
  sage: "#8ea17a",
  ink: "#3b2f22",
  chalk: "#f1efe6",
};

const canvas = document.getElementById("scene");
const ctx = canvas.getContext("2d");

// ---------------------------------------------------------------- helpers

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A number in [0, 1) that depends only on `a` and `b`.
function hash(a, b) {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function hex(color) {
  const n = parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a, b, t) {
  const [x, y] = [hex(a), hex(b)];
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function rgba(color, alpha) {
  const [r, g, b] = hex(color);
  return `rgba(${r},${g},${b},${alpha})`;
}

function fill(style) {
  ctx.fillStyle = style;
  ctx.fill();
}

function rect(x, y, w, h, r, style) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  fill(style);
}

function circle(x, y, r, style) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fill(style);
}

function ellipse(x, y, rx, ry, style, rotation = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
  fill(style);
}

function poly(points, style) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.closePath();
  fill(style);
}

function line(x1, y1, x2, y2, style, width) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.stroke();
}

// A vertical gradient from `top` at y0 to `bottom` at y1.
function vgrad(y0, y1, top, bottom) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  return g;
}

function glow(x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function shadow(x, y, rx, ry, alpha = 0.22) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(40,25,10,${alpha})`);
  g.addColorStop(1, "rgba(40,25,10,0)");
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

// A leaf with a darker half and a midrib, so it reads as a leaf, not a blob.
function leaf(x, y, len, width, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -width, len, 0);
  ctx.quadraticCurveTo(len * 0.5, width, 0, 0);
  fill(color);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, width, len, 0);
  ctx.closePath();
  fill("rgba(20,40,20,0.18)");
  line(0, 0, len * 0.9, 0, "rgba(230,240,200,0.35)", 1);
  ctx.restore();
}

// A fern frond: a curved spine with leaflets that shrink toward the tip.
function frond(x, y, len, angle, color, sway = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + sway);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -len * 0.12, len, len * 0.08);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let t = 0.1; t < 0.95; t += 0.09) {
    const px = len * t;
    const py = -len * 0.12 * 2 * t * (1 - t) + len * 0.08 * t * t;
    const size = (1 - t) * len * 0.22 + 3;
    leaf(px, py, size, size * 0.28, -1.1, color);
    leaf(px, py, size, size * 0.28, 1.1, color);
  }
  ctx.restore();
}

function graphemes(text) {
  if (typeof Intl.Segmenter === "function") {
    return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

// ---------------------------------------------------------- time and sky

function hourOf(now) {
  const d = new Date(now);
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

// [hour, top colour, horizon colour]
const SKY = [
  [0, "#1b2140", "#2c3560"],
  [5, "#2c3560", "#7a5c7d"],
  [6.5, "#f0a88e", "#f5d9ad"],
  [8, "#93c8dc", "#dcebe4"],
  [16, "#93c8dc", "#e6eedd"],
  [18, "#eeb27c", "#f4d79e"],
  [19.5, "#b4687a", "#e29d7f"],
  [21, "#2c3560", "#45507a"],
  [24, "#1b2140", "#2c3560"],
];

function skyColors(hour, rainy) {
  let i = 0;
  while (SKY[i + 1][0] <= hour) i++;
  const [h0, top0, low0] = SKY[i];
  const [h1, top1, low1] = SKY[i + 1];
  const t = (hour - h0) / (h1 - h0);
  const top = mix(top0, top1, t);
  const low = mix(low0, low1, t);
  return rainy ? [mix(top, "#8a8f9c", 0.45), mix(low, "#a9adb5", 0.45)] : [top, low];
}

// 0 in daylight, 1 at night.
function darkness(hour) {
  if (hour < 5 || hour >= 21) return 1;
  if (hour < 7) return 1 - (hour - 5) / 2;
  if (hour < 18.5) return 0;
  return (hour - 18.5) / 2.5;
}

// About one day in four is rainy, the same for everyone in one time zone.
function rainyToday(now) {
  const d = new Date(now);
  return hash(d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(), 11) < 0.25;
}

// ------------------------------------------------------------ fixed props

const rand = mulberry32(7);
const WINDOWS = [
  { x: 90, y: 130, w: 330, h: 470 },
  { x: 1180, y: 130, w: 330, h: 470 },
];
const ROOF = 92;

const city = {
  far: [],
  stars: Array.from({ length: 70 }, () => ({ x: rand() * W, y: rand() * 420, r: 0.8 + rand() * 1.5 })),
  clouds: Array.from({ length: 6 }, (_, i) => ({ x: i * 320 + rand() * 120, y: 30 + rand() * 260, s: 0.6 + rand() * 0.6 })),
  flowers: Array.from({ length: 10 }, (_, i) => ({ x: 70 + i * 150 + rand() * 60, h: 26 + rand() * 30 })),
};
for (let x = 60; x < 1560; ) {
  const w = 40 + rand() * 70;
  city.far.push({ x, w, h: 50 + rand() * 140, kind: rand(), lit: Array.from({ length: 15 }, () => rand() < 0.45) });
  x += w + 6;
}

const moss = Array.from({ length: 260 }, () => ({ x: rand(), y: rand(), r: 3 + rand() * 7, tone: rand() }));
const mottling = Array.from({ length: 40 }, () => ({ x: rand() * W, y: ROOF + rand() * (FLOOR - ROOF), r: 40 + rand() * 120, a: rand() * 0.05, light: rand() < 0.5 }));
const planks = [];
for (let y = FLOOR; y < H; y += 32) {
  for (let x = -rand() * 200; x < W; ) {
    const w = 140 + rand() * 220;
    planks.push({ x, y, w, tone: rand() });
    x += w;
  }
}
const motes = Array.from({ length: 36 }, () => ({ x: rand(), y: rand(), s: 0.5 + rand() }));

// Paper grain, drawn once and laid over every frame.
const grain = (() => {
  const g = document.createElement("canvas");
  g.width = g.height = 256;
  const gctx = g.getContext("2d");
  const image = gctx.createImageData(256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = 110 + rand() * 120;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
    image.data[i + 3] = 255;
  }
  gctx.putImageData(image, 0, 0);
  return ctx.createPattern(g, "repeat");
})();

// ---------------------------------------------------------------- outside

function archPath(x, y, w, h) {
  const r = w / 2;
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, 0);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function drawOutside(now, hour, d, rainy) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, ROOF);
  for (const w of WINDOWS) archPath(w.x, w.y, w.w, w.h);
  ctx.clip();

  const [top, low] = skyColors(hour, rainy);
  ctx.fillStyle = vgrad(0, 600, top, low);
  ctx.fillRect(0, 0, W, 610);

  if (d > 0.2) {
    for (const s of city.stars) {
      ctx.globalAlpha = (d - 0.2) * (0.6 + 0.4 * Math.sin(now / 700 + s.x));
      circle(s.x, s.y, s.r, "#fff8e0");
    }
    ctx.globalAlpha = 1;
  }

  if (!rainy) {
    if (hour >= 6 && hour < 19.5) {
      const p = (hour - 6) / 13.5;
      const [x, y] = [100 + p * 1400, 560 - Math.sin(p * Math.PI) * 520];
      glow(x, y, 160, "#fff1c1", 0.5);
      circle(x, y, 36, "#fff4cf");
    } else {
      const p = ((hour + 4.5) % 24) / 10.5;
      const [x, y] = [100 + p * 1400, 560 - Math.sin(p * Math.PI) * 500];
      glow(x, y, 90, "#e8ecff", 0.25);
      circle(x, y, 26, "#f2efe2");
      circle(x - 8, y - 6, 5, "#ddd8c6");
      circle(x + 9, y + 8, 4, "#ddd8c6");
    }
  }

  const cloudColor = rainy ? "#c3c7cf" : mix("#fbf7ef", "#59618a", d);
  ctx.globalAlpha = rainy ? 0.9 : 0.75;
  for (const c of city.clouds) {
    const x = ((c.x + now * 0.004 * c.s) % 1900) - 150;
    ellipse(x, c.y, 70 * c.s, 20 * c.s, cloudColor);
    ellipse(x + 44 * c.s, c.y - 12 * c.s, 46 * c.s, 24 * c.s, cloudColor);
    ellipse(x - 40 * c.s, c.y - 5 * c.s, 36 * c.s, 16 * c.s, cloudColor);
  }
  ctx.globalAlpha = 1;

  // A solar airship crosses every 10 minutes.
  const ax = ((now / 600_000) % 1) * 2000 - 200;
  const ay = 210 + Math.sin(now / 9000) * 12;
  const hull = mix("#e8dcc4", "#5a5f78", d);
  ellipse(ax, ay, 70, 20, hull);
  rect(ax - 50, ay - 21, 100, 6, 3, mix("#3f6c8a", "#232c48", d));
  rect(ax - 14, ay + 18, 28, 10, 3, mix(C.copper, "#3a3040", d));
  poly([[ax - 70, ay], [ax - 92, ay - 14], [ax - 92, ay + 14]], hull);

  // A small flock of birds now and then.
  if (d < 0.6) {
    const bx = ((now / 45_000) % 1) * 2200 - 300;
    for (let k = 0; k < 5; k++) {
      const x = bx - k * 26;
      const y = 150 + k * 9 + Math.sin(now / 400 + k) * 4;
      const flap = Math.sin(now / 120 + k) * 4;
      ctx.beginPath();
      ctx.moveTo(x - 7, y - flap);
      ctx.quadraticCurveTo(x - 3, y - 2, x, y);
      ctx.quadraticCurveTo(x + 3, y - 2, x + 7, y - flap);
      ctx.strokeStyle = rgba(C.ink, 0.6);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // Far rooftops, hazy with distance: vertical gardens, solar roofs, and lit
  // windows after dark.
  const haze = mix(low, "#ffffff", 0.15);
  const building = mix(mix("#c9b49c", haze, 0.35), "#2b3050", d);
  for (const b of city.far) {
    const top = 590 - b.h;
    ctx.fillStyle = vgrad(top, 600, building, mix(building, "#6a5a4a", 0.2 * (1 - d)));
    ctx.fillRect(b.x, top, b.w, b.h + 10);
    if (b.kind < 0.35) {
      for (let px = b.x + 4; px < b.x + b.w - 16; px += 18) {
        poly([[px, top], [px + 15, top], [px + 11, top - 9], [px - 4, top - 9]], mix(mix("#45708f", haze, 0.3), "#1c2a48", d));
      }
    } else {
      for (let px = b.x + 6; px < b.x + b.w - 2; px += 11) circle(px, top - 2, 7, mix(mix(C.leafLight, haze, 0.3), "#2d4a3a", d));
    }
    if (b.kind > 0.6) {
      for (let y = top + 6; y < 585; y += 10) circle(b.x + 6 + Math.sin(y) * 2, y, 5, mix(mix(C.leaf, haze, 0.3), "#24382c", d));
    }
    for (let i = 0; i < b.lit.length; i++) {
      const wx = b.x + 14 + (i % 3) * ((b.w - 20) / 3);
      const wy = top + 14 + Math.floor(i / 3) * 22;
      if (wy > 580) break;
      rect(wx, wy, 7, 10, 1, d > 0.3 && b.lit[i] ? "#ffd27a" : mix(mix("#b39a84", haze, 0.3), "#232842", d));
    }
  }

  for (const [x, tip, len, speed] of [
    [300, 340, 58, 0.0009],
    [1380, 310, 72, 0.0007],
  ]) {
    const tower = mix("#f4f1ea", "#8a90a8", d);
    poly([[x - 4, 600], [x + 4, 600], [x + 2, tip], [x - 2, tip]], tower);
    for (let k = 0; k < 3; k++) {
      const a = now * speed + (k * Math.PI * 2) / 3;
      line(x, tip, x + Math.cos(a) * len, tip + Math.sin(a) * len, tower, 4);
    }
    circle(x, tip, 4, tower);
  }

  // The neighbouring roof garden just below the sills.
  ctx.fillStyle = vgrad(560, 600, mix("#a8664c", "#3f2d3a", d), mix("#7c4a38", "#2a2030", d));
  ctx.fillRect(0, 562, W, 40);
  for (const f of city.flowers) {
    line(f.x, 562, f.x, 562 - f.h, mix(C.leafDark, "#24382c", d), 3);
    leaf(f.x, 562 - f.h * 0.5, 14, 5, -0.6, mix(C.leaf, "#24382c", d));
    circle(f.x, 562 - f.h, 9, mix("#e9b62c", "#5b5030", d));
    circle(f.x, 562 - f.h, 4, mix("#6b3e1f", "#2a2020", d));
  }

  if (rainy) {
    ctx.strokeStyle = "rgba(230,236,245,0.5)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 220; i++) {
      const x = (i * 137.5) % W;
      const y = (i * 53 + now * 0.7) % 620;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4, y + 16);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// --------------------------------------------------------- the structure

function drawWall() {
  ctx.fillStyle = vgrad(ROOF, FLOOR, C.plaster, C.plasterLow);
  ctx.fillRect(0, ROOF, W, FLOOR - ROOF);
  for (const m of mottling) {
    ctx.globalAlpha = m.a;
    circle(m.x, m.y, m.r, m.light ? "#ffffff" : "#b59a72");
  }
  ctx.globalAlpha = 1;
  // A low clay skirting.
  ctx.fillStyle = vgrad(FLOOR - 60, FLOOR, "#c99a74", "#a9775a");
  ctx.fillRect(0, FLOOR - 60, W, 60);
}

function drawRoof() {
  // Glazing bars of the greenhouse roof, then the beam that carries them.
  for (let x = 40; x < W; x += 80) line(x, 0, x + (x - 800) * 0.04, ROOF, rgba(C.patina, 0.9), 4);
  line(0, 30, W, 30, rgba(C.patina, 0.7), 3);
  line(0, 62, W, 62, rgba(C.patina, 0.7), 3);
  ctx.fillStyle = vgrad(ROOF - 6, ROOF + 18, C.wood, C.woodDark);
  ctx.fillRect(0, ROOF - 6, W, 24);
}

function drawWindowFrames() {
  for (const { x, y, w, h } of WINDOWS) {
    const r = w / 2;
    const cx = x + r;
    ctx.beginPath();
    archPath(x, y, w, h);
    ctx.strokeStyle = C.copper;
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = C.patina;
    ctx.beginPath();
    // A sunburst in the arch, an Art Nouveau curve below it, and a grid.
    ctx.arc(cx, y + r, r * 0.28, Math.PI, 0);
    for (let k = 1; k < 6; k++) {
      const a = Math.PI + (k / 6) * Math.PI;
      ctx.moveTo(cx + Math.cos(a) * r * 0.28, y + r + Math.sin(a) * r * 0.28);
      ctx.lineTo(cx + Math.cos(a) * r, y + r + Math.sin(a) * r);
    }
    ctx.moveTo(x, y + r);
    ctx.lineTo(x + w, y + r);
    ctx.moveTo(x, y + r + 20);
    ctx.bezierCurveTo(x + w * 0.3, y + r + 70, x + w * 0.7, y + r + 70, x + w, y + r + 20);
    for (const fx of [0.25, 0.5, 0.75]) {
      ctx.moveTo(x + w * fx, y + r);
      ctx.lineTo(x + w * fx, y + h);
    }
    ctx.moveTo(x, y + h - 120);
    ctx.lineTo(x + w, y + h - 120);
    ctx.stroke();
    ctx.fillStyle = vgrad(y + h - 6, y + h + 14, C.woodLight, C.woodDark);
    ctx.fillRect(x - 16, y + h - 6, w + 32, 18);
  }
}

// Herbs and cherry tomatoes in planters on the sills.
function drawSillPlanters(now) {
  for (const { x, w, y, h } of WINDOWS) {
    const base = y + h - 6;
    for (let px = x + 8; px < x + w - 8; px += 16) {
      const sway = Math.sin(now / 1800 + px) * 0.05;
      leaf(px, base - 10, 16, 5, -1.9 + sway, C.leaf);
      leaf(px + 4, base - 10, 14, 5, -1.2 + sway, C.leafLight);
      if (px % 48 < 16) circle(px + 6, base - 20, 4, "#c8452f");
    }
    ctx.fillStyle = vgrad(base - 14, base, C.clay, "#9c5a3c");
    ctx.fillRect(x + 4, base - 14, w - 8, 14);
  }
}

// Moss panels beside the chalkboard, with ferns and mushrooms that glow at
// night.
const MOSS_PANELS = [
  { x: 446, y: 140, w: 92, h: 330 },
  { x: 1062, y: 140, w: 92, h: 330 },
];

function mushrooms(p) {
  return [0, 1, 2].map((k) => [p.x + 20 + k * 25, p.y + p.h - 30 - (k % 2) * 60]);
}

function drawMossPanels(now) {
  for (const p of MOSS_PANELS) {
    rect(p.x - 6, p.y - 6, p.w + 12, p.h + 12, 6, C.woodDark);
    rect(p.x, p.y, p.w, p.h, 3, C.mossDark);
    for (const m of moss) {
      circle(p.x + m.x * p.w, p.y + m.y * p.h, m.r * 0.8, m.tone < 0.5 ? C.moss : m.tone < 0.8 ? C.leaf : C.leafLight);
    }
    for (let k = 0; k < 4; k++) {
      const left = k % 2 === 0;
      frond(left ? p.x + 8 : p.x + p.w - 8, p.y + 40 + k * 80, 60, left ? -0.2 : Math.PI + 0.2, C.leafLight, Math.sin(now / 1600 + k) * 0.05);
    }
    for (const [x, y] of mushrooms(p)) {
      rect(x - 2, y, 4, 10, 2, C.linen);
      ctx.beginPath();
      ctx.ellipse(x, y, 9, 6, 0, Math.PI, 0);
      fill("#d8c9a8");
    }
  }
}

// --------------------------------------------------------- the chalkboard

const BOARD = { x: 560, y: 150, w: 480, h: 250 };

const PHRASES = [
  "☀️ + 🌱 = 🍅",
  "🐝 → 🌼 → 🍯",
  "🌧️ → 🪣 → 🌿",
  "🚲 + 🔋 = 💡",
  "🍂 + 🪱 = 🌱",
  "🍄 🤝 🌳",
  "🌬️ + ⚙️ = ⚡",
  "🐌 < 🐢 < 🦔",
  "🌙 + ☕ = 📝",
  "🧵 + 🧦 = 🧦✨",
  "🌻 ↻ ☀️",
  "🫖 = ❤️",
].map(graphemes);

const PHRASE_MS = 12_000;
const WRITE_END = 5_000;
const HOLD_END = 9_500;
const ERASE_END = 11_300;
const EMOJI_FONT = "system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";
const CHALK_FONT = `50px ${EMOJI_FONT}`;
const BASELINE = 300;

function phraseAt(cycle) {
  return PHRASES[Math.floor(hash(cycle, 5) * PHRASES.length)];
}

// Where each glyph of `glyphs` sits, centred on the board.
function layout(glyphs) {
  ctx.font = CHALK_FONT;
  const widths = glyphs.map((g) => (g === " " ? 18 : ctx.measureText(g).width + 4));
  const total = widths.reduce((a, b) => a + b, 0);
  let x = BOARD.x + BOARD.w / 2 - total / 2;
  return glyphs.map((g, i) => {
    const at = { glyph: g, x, w: widths[i] };
    x += widths[i];
    return at;
  });
}

// What the board shows at `now`, and where the hedgehog's paw is.
function boardState(now) {
  const cycle = Math.floor(now / PHRASE_MS);
  const t = now % PHRASE_MS;
  const glyphs = layout(phraseAt(cycle));
  const left = glyphs[0].x;
  const end = glyphs[glyphs.length - 1];
  const right = end.x + end.w;
  if (t < WRITE_END) {
    const progress = (t / WRITE_END) * glyphs.length;
    const index = Math.floor(progress);
    const g = glyphs[index];
    return { glyphs, written: index, partial: progress - index, eraseX: null, pen: [g.x + g.w * (progress - index), BASELINE - 18], tool: "chalk" };
  }
  if (t < HOLD_END) return { glyphs, written: glyphs.length, partial: 0, eraseX: null, pen: [right + 10, BASELINE + 40], tool: "rest" };
  if (t < ERASE_END) {
    const p = (t - HOLD_END) / (ERASE_END - HOLD_END);
    const x = left - 20 + p * (right - left + 40);
    return { glyphs, written: glyphs.length, partial: 0, eraseX: x, pen: [x, BASELINE - 18 + Math.sin(t / 60) * 14], tool: "eraser" };
  }
  // Roll back to where the next phrase starts.
  const next = layout(phraseAt(cycle + 1))[0].x;
  const p = (t - ERASE_END) / (PHRASE_MS - ERASE_END);
  return { glyphs: [], written: 0, partial: 0, eraseX: null, pen: [right + 20 + (next - right - 20) * p, BASELINE + 40], tool: "rest" };
}

function drawBoard(state) {
  const { x, y, w, h } = BOARD;
  // The rail the library ladder hangs from.
  line(x - 100, y - 10, x + w + 100, y - 10, C.copper, 4);
  rect(x - 12, y - 8, w + 24, h + 24, 6, C.woodDark);
  ctx.fillStyle = vgrad(y, y + h, "#34453c", "#26332c");
  ctx.fillRect(x, y, w, h);
  // Doodles that never get erased.
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = C.chalk;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x + 36, y + 36, 12, 0, Math.PI * 2);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    ctx.moveTo(x + 36 + Math.cos(a) * 17, y + 36 + Math.sin(a) * 17);
    ctx.lineTo(x + 36 + Math.cos(a) * 24, y + 36 + Math.sin(a) * 24);
  }
  ctx.moveTo(x + w - 60, y + h - 30);
  ctx.quadraticCurveTo(x + w - 40, y + h - 60, x + w - 20, y + h - 30);
  ctx.stroke();
  ctx.font = "italic 20px 'Chalkboard SE', 'Segoe Print', 'Bradley Hand', cursive";
  ctx.fillStyle = C.chalk;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("sums of the day", x + 62, y + 44);
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.font = CHALK_FONT;
  for (let i = 0; i < state.glyphs.length; i++) {
    const g = state.glyphs[i];
    // A glyph fades out while the eraser passes over it.
    const erased = state.eraseX === null ? 0 : Math.min(1, Math.max(0, (state.eraseX - g.x) / g.w));
    ctx.globalAlpha = 0.88 * (1 - erased);
    if (erased === 1) continue;
    if (i < state.written) ctx.fillText(g.glyph, g.x, BASELINE);
    else if (i === state.written && state.partial > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(g.x, y, g.w * state.partial, h);
      ctx.clip();
      ctx.fillText(g.glyph, g.x, BASELINE);
      ctx.restore();
    }
  }
  ctx.restore();
  rect(x - 4, y + h + 6, w + 8, 10, 3, C.wood);
  rect(x + 40, y + h + 1, 16, 6, 2, C.chalk);
  rect(x + 70, y + h + 1, 26, 7, 2, "#8a6a50");
}

// The hedgehog, seen from behind, on a short ladder that hooks on the rail,
// rests on the shelf, and rolls along both.
const SHELF_Y = 468;
function drawHedgehog(state, now) {
  const [px, py] = state.pen;
  const step = 440;
  const rail = BOARD.y - 10;
  const lean = 40;
  const hx = Math.min(Math.max(px + 52, BOARD.x + 50), BOARD.x + BOARD.w - 40);
  const at = (y) => hx - lean + ((y - rail) / (SHELF_Y - rail)) * lean;
  const topX = at(rail);
  for (const dx of [-26, 26]) line(topX + dx, rail, topX + lean + dx, SHELF_Y, C.woodDark, 6);
  for (let y = rail + 40; y < SHELF_Y - 10; y += 40) line(at(y) - 26, y, at(y) + 26, y, C.wood, 5);
  circle(topX - 26, rail, 5, C.copper);
  circle(topX + 26, rail, 5, C.copper);

  const bob = state.tool === "eraser" ? Math.sin(now / 60) * 1.5 : 0;
  const x = at(step);
  rect(x - 16, step - 18, 12, 20, 5, "#6b4a35");
  rect(x + 4, step - 18, 12, 20, 5, "#6b4a35");
  ctx.fillStyle = vgrad(step - 84, step - 14, "#dc9a8e", "#b9766c");
  ctx.beginPath();
  ctx.roundRect(x - 30, step - 84 + bob, 60, 70, 20);
  ctx.fill();
  // The back of the head: all spines.
  const hy = step - 104 + bob;
  const spikes = [];
  for (let k = 0; k < 30; k++) {
    const a = (k / 30) * Math.PI * 2;
    const r = k % 2 ? 42 : 32;
    spikes.push([x + Math.cos(a) * r, hy + Math.sin(a) * r * 0.95]);
  }
  poly(spikes, "#6b4a35");
  ellipse(x, hy, 30, 28, "#7d5a42");
  ellipse(x - 8, hy - 10, 10, 6, "rgba(255,240,220,0.12)");
  circle(x - 26, hy - 4, 6, "#d9b88a");
  circle(x + 26, hy - 4, 6, "#d9b88a");

  // The arm reaches the board with chalk or the eraser.
  const [sx, sy] = [x - 18, step - 70 + bob];
  if (state.tool === "rest") {
    line(sx, sy, x - 34, step - 30, "#c98a80", 12);
    circle(x - 34, step - 30, 7, "#ecd2a8");
  } else {
    line(sx, sy, px, py, "#c98a80", 12);
    circle(px, py, 7, "#ecd2a8");
    if (state.tool === "chalk") rect(px - 3, py - 12, 6, 12, 2, C.chalk);
    else rect(px - 14, py - 8, 28, 14, 3, "#8a6a50");
  }
  line(x + 18, sy, x + 30, step - 30, "#c98a80", 12);
}

// Seed jars, books, a terrarium, a solar lantern, and herbs.
function drawShelf() {
  ctx.fillStyle = vgrad(SHELF_Y, SHELF_Y + 14, C.woodLight, C.woodDark);
  ctx.fillRect(560, SHELF_Y, 480, 14);
  for (const [x, h, color] of [
    [590, 34, "#c8a23c"],
    [614, 28, "#9c5a3c"],
    [636, 38, "#6f8f4e"],
  ]) {
    rect(x, 468 - h, 20, h, 4, rgba("#dfeee8", 0.55));
    rect(x + 2, 468 - h * 0.6, 16, h * 0.6, 3, color);
    rect(x - 1, 468 - h - 4, 22, 6, 2, C.woodDark);
  }
  for (const [x, w, h, color] of [
    [680, 14, 46, C.rust],
    [695, 12, 40, C.sage],
    [708, 16, 50, C.ochre],
    [725, 12, 42, C.patina],
  ]) {
    rect(x, 468 - h, w, h, 2, color);
  }
  ellipse(800, 444, 30, 26, rgba("#e4f2ec", 0.45));
  leaf(790, 456, 18, 6, -2.2, C.leafLight);
  leaf(800, 458, 20, 7, -1.3, C.leaf);
  frond(806, 460, 26, -1.0, C.leafDark);
  rect(870, 440, 22, 28, 4, C.copper);
  rect(866, 434, 30, 8, 3, "#2f4a6b");
  for (const x of [930, 975]) {
    poly([[x - 14, 448], [x + 14, 448], [x + 11, 468], [x - 11, 468]], C.clay);
    for (let k = 0; k < 5; k++) leaf(x, 448, 20, 6, -Math.PI / 2 + (k - 2) * 0.45, k % 2 ? C.leaf : C.leafLight);
  }
}

// --------------------------------------------------------------- plants

function hangingPlant(x, rope, now, i) {
  ctx.save();
  ctx.translate(x, ROOF + 12);
  ctx.rotate(Math.sin(now / 1700 + i) * 0.03);
  line(-12, rope, 0, 0, C.ink, 1.5);
  line(12, rope, 0, 0, C.ink, 1.5);
  for (const dx of [-15, -5, 6, 16]) {
    const len = 80 + (((dx + 20) * 9) % 70);
    const sway = Math.sin(now / 1300 + dx) * 6;
    ctx.beginPath();
    ctx.moveTo(dx, rope + 8);
    ctx.quadraticCurveTo(dx + sway, rope + len / 2, dx * 1.5, rope + len);
    ctx.strokeStyle = C.leafDark;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (let y = 12; y < len; y += 13) {
      const t = y / len;
      const lx = dx + sway * Math.sin(t * Math.PI) + dx * 0.5 * t;
      leaf(lx, rope + y, 12, 5, y % 26 ? 0.5 : Math.PI - 0.5, y % 26 ? C.leaf : C.leafLight);
    }
  }
  for (let k = 0; k < 7; k++) leaf(0, rope, 18, 7, -Math.PI / 2 + (k - 3) * 0.4, k % 2 ? C.leafLight : C.leaf);
  ctx.fillStyle = vgrad(rope, rope + 28, C.clay, "#94523a");
  ctx.beginPath();
  ctx.moveTo(-20, rope);
  ctx.lineTo(20, rope);
  ctx.lineTo(15, rope + 28);
  ctx.lineTo(-15, rope + 28);
  ctx.fill();
  ctx.restore();
}

function monstera(x, flip, now) {
  shadow(x, FLOOR + 2, 60, 8);
  for (let k = 0; k < 7; k++) {
    const a = -Math.PI / 2 + (k - 3) * 0.36 * flip + Math.sin(now / 2100 + k) * 0.02;
    const len = 100 + (k % 3) * 28;
    const [ex, ey] = [x + Math.cos(a) * len, 680 + Math.sin(a) * len];
    line(x, 680, ex, ey, C.leafDark, 2.5);
    leaf(ex - Math.cos(a) * 26, ey - Math.sin(a) * 26, 64, 24, a, k % 2 ? C.leaf : C.leafDark);
  }
  ctx.fillStyle = vgrad(670, FLOOR, C.linen, "#cfc3a8");
  ctx.beginPath();
  ctx.moveTo(x - 42, 672);
  ctx.lineTo(x + 42, 672);
  ctx.lineTo(x + 32, FLOOR);
  ctx.lineTo(x - 32, FLOOR);
  ctx.fill();
  rect(x - 46, 666, 92, 10, 3, C.patina);
}

function fiddleLeaf(x, now) {
  shadow(x, FLOOR + 2, 50, 7);
  line(x, FLOOR - 50, x + 4, 330, C.woodDark, 5);
  for (let k = 0; k < 16; k++) {
    const y = 340 + k * 22;
    const angle = k % 2 ? -0.5 : Math.PI + 0.5;
    leaf(x + 2, y, 46 - k, 20 - k * 0.5, angle + Math.sin(now / 2000 + k) * 0.03, k % 3 ? C.leaf : C.leafDark);
  }
  ctx.fillStyle = vgrad(FLOOR - 60, FLOOR, C.clay, "#8a4c32");
  ctx.beginPath();
  ctx.moveTo(x - 36, FLOOR - 60);
  ctx.lineTo(x + 36, FLOOR - 60);
  ctx.lineTo(x + 28, FLOOR);
  ctx.lineTo(x - 28, FLOOR);
  ctx.fill();
}

// Scalloped string lights hanging from the roof beam.
const HOOKS = Array.from({ length: 7 }, (_, i) => 80 + i * 240);
const BULBS = [];
for (let i = 0; i < HOOKS.length - 1; i++) {
  for (let k = 1; k < 6; k++) {
    const t = k / 6;
    BULBS.push([HOOKS[i] + (HOOKS[i + 1] - HOOKS[i]) * t, ROOF + 18 + 4 * t * (1 - t) * 30]);
  }
}

function drawStringLights() {
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 0; i < HOOKS.length - 1; i++) {
    ctx.moveTo(HOOKS[i], ROOF + 18);
    ctx.quadraticCurveTo((HOOKS[i] + HOOKS[i + 1]) / 2, ROOF + 18 + 60, HOOKS[i + 1], ROOF + 18);
  }
  ctx.stroke();
  for (const [x, y] of BULBS) ellipse(x, y + 7, 4, 6, "#f6e0a6");
}

// A vine along the roof beam.
function drawBeamVine(now) {
  for (let x = 0; x < W; x += 22) {
    const y = ROOF + 14 + Math.sin(x / 70) * 6;
    leaf(x, y, 16, 6, Math.PI / 2 + Math.sin(x + now / 2500) * 0.3, x % 44 ? C.leaf : C.leafLight);
  }
}

function drawFloor() {
  for (const p of planks) {
    ctx.fillStyle = mix(C.floor, p.tone < 0.5 ? "#8c5c3b" : "#b8845a", Math.abs(p.tone - 0.5));
    ctx.fillRect(p.x, p.y, p.w - 2, 30);
  }
  ctx.fillStyle = vgrad(FLOOR, FLOOR + 40, "rgba(40,20,10,0.25)", "rgba(40,20,10,0)");
  ctx.fillRect(0, FLOOR, W, 40);
  // A round jute rug under the conversation corner.
  for (let k = 0; k < 6; k++) ellipse(800, 790, 330 - k * 50, 56 - k * 8.5, k % 2 ? "#c9ab7a" : "#b8955f");
}

// ------------------------------------------------------------- coworkers

const eye = (x, y, r, blink, look) => {
  if (blink) line(x - r, y, x + r, y, C.ink, 2);
  else {
    circle(x + look, y, r, C.ink);
    circle(x + look + r * 0.35, y - r * 0.35, r * 0.35, "#fff");
  }
};

// A soft highlight from the windows' light, so heads read as round.
function sheen(x, y, rx, ry) {
  ellipse(x, y, rx, ry, "rgba(255,245,225,0.14)", -0.3);
}

const ANIMALS = {
  redPanda: {
    fur: "#b8542f",
    sweater: C.ochre,
    mouth: [0, 19, 7],
    head(x, y, s) {
      for (const k of [-1, 1]) {
        circle(x + k * 26, y - 24, 13, this.fur);
        circle(x + k * 26, y - 24, 7, C.linen);
      }
      ellipse(x, y, 36, 31, this.fur);
      sheen(x - 12, y - 14, 14, 8);
      for (const k of [-1, 1]) {
        ellipse(x + k * 14, y - 15, 7, 4, C.linen);
        ellipse(x + k * 16, y + 8, 6, 12, "#6b2f1c", k * -0.35);
      }
      ellipse(x, y + 12, 17, 12, C.linen);
      eye(x - 13, y - 2, 4, s.blink, s.look);
      eye(x + 13, y - 2, 4, s.blink, s.look);
      ellipse(x, y + 7, 5, 3.5, C.ink);
    },
  },
  otter: {
    fur: "#7a5236",
    sweater: C.patina,
    mouth: [0, 19, 6],
    head(x, y, s) {
      circle(x - 28, y - 16, 8, "#5d3d27");
      circle(x + 28, y - 16, 8, "#5d3d27");
      ellipse(x, y, 34, 30, this.fur);
      sheen(x - 12, y - 14, 13, 7);
      ellipse(x, y + 11, 22, 15, "#e6d3b0");
      eye(x - 12, y - 6, 4, s.blink, s.look);
      eye(x + 12, y - 6, 4, s.blink, s.look);
      rect(x - 6, y + 2, 12, 8, 4, C.ink);
      for (const k of [-1, 1]) {
        line(x + k * 10, y + 13, x + k * 30, y + 10, "#5d3d27", 1);
        line(x + k * 10, y + 16, x + k * 30, y + 18, "#5d3d27", 1);
      }
      ellipse(x - 6, y - 27, 30, 10, "#7c3a3f", -0.12);
      circle(x - 6, y - 37, 3, "#7c3a3f");
    },
  },
  owl: {
    fur: "#8a6a4a",
    sweater: "#7c3a3f",
    mouth: [0, 23, 4],
    head(x, y, s) {
      poly([[x - 34, y - 12], [x - 30, y - 42], [x - 14, y - 26]], this.fur);
      poly([[x + 34, y - 12], [x + 30, y - 42], [x + 14, y - 26]], this.fur);
      ellipse(x, y, 37, 33, this.fur);
      sheen(x - 12, y - 16, 14, 8);
      circle(x - 14, y, 15, "#efe1c6");
      circle(x + 14, y, 15, "#efe1c6");
      for (const k of [-1, 1]) {
        if (s.blink) line(x + k * 14 - 8, y, x + k * 14 + 8, y, C.ink, 2.5);
        else {
          circle(x + k * 14, y, 9, "#e0aa3a");
          circle(x + k * 14 + s.look, y, 5, C.ink);
        }
      }
      poly([[x - 5, y + 10], [x + 5, y + 10], [x, y + 20]], "#d8863a");
    },
  },
  frog: {
    fur: "#78a656",
    sweater: C.linen,
    mouth: [0, 10, 13],
    head(x, y, s) {
      circle(x - 17, y - 22, 14, this.fur);
      circle(x + 17, y - 22, 14, this.fur);
      ellipse(x, y, 40, 27, this.fur);
      sheen(x - 14, y - 10, 16, 7);
      for (const k of [-1, 1]) {
        circle(x + k * 17, y - 23, 9, "#fdfaf0");
        if (s.blink) line(x + k * 17 - 7, y - 23, x + k * 17 + 7, y - 23, C.ink, 2);
        else ellipse(x + k * 17 + s.look * 0.7, y - 23, 5, 4, C.ink);
      }
      if (s.talk === 0) {
        ctx.beginPath();
        ctx.arc(x, y - 8, 24, Math.PI * 0.2, Math.PI * 0.8);
        ctx.strokeStyle = "#3f6b2e";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.globalAlpha = 0.45;
      circle(x - 26, y + 6, 5, "#e88a7a");
      circle(x + 26, y + 6, 5, "#e88a7a");
      ctx.globalAlpha = 1;
    },
  },
  capybara: {
    fur: "#a87b52",
    sweater: C.sage,
    mouth: [0, 28, 6],
    head(x, y, s) {
      ellipse(x - 24, y - 28, 7, 6, "#8f6542");
      ellipse(x + 24, y - 28, 7, 6, "#8f6542");
      rect(x - 32, y - 32, 64, 62, 24, this.fur);
      sheen(x - 12, y - 16, 14, 8);
      rect(x - 24, y + 2, 48, 30, 14, "#8f6542");
      ellipse(x - 8, y + 12, 3, 4, C.ink);
      ellipse(x + 8, y + 12, 3, 4, C.ink);
      eye(x - 16, y - 12, 3.5, s.blink, s.look * 0.5);
      eye(x + 16, y - 12, 3.5, s.blink, s.look * 0.5);
      if (!s.blink) {
        line(x - 21, y - 15, x - 11, y - 15, this.fur, 3);
        line(x + 11, y - 15, x + 21, y - 15, this.fur, 3);
      }
      circle(x, y - 40, 9, "#e8862c");
      leaf(x + 2, y - 48, 10, 4, -0.5, C.leaf);
    },
  },
};

function drawHead(animal, x, y, s) {
  animal.head(x, y, s);
  if (s.talk > 0) {
    const [dx, dy, rx] = animal.mouth;
    ellipse(x + dx, y + dy, rx, 1.5 + s.talk * 6, "#4a2422");
  }
}

function blinkAt(now, i, slow = false) {
  return now % (3800 + i * 370) < (slow ? 320 : 140);
}

function mug(x, y, color) {
  rect(x - 9, y - 18, 18, 20, 4, color);
  ctx.beginPath();
  ctx.arc(x + 10, y - 9, 6, -Math.PI / 2, Math.PI / 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
}

// An arm from the shoulder through the elbow to the paw, with no paw drawn:
// the paw is out of sight.
function bentArm(sx, sy, ex, ey, px, py, sweater) {
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.lineTo(px, py);
  ctx.strokeStyle = sleeve(sweater);
  ctx.lineWidth = 15;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

// Sleeves a shade darker than the sweater, so arms read against the body.
function sleeve(sweater) {
  return mix(sweater, "#3a2a1a", 0.14);
}

function arm(x1, y1, x2, y2, sweater, fur) {
  line(x1, y1, x2, y2, sleeve(sweater), 15);
  circle(x2, y2, 8, fur);
}

function sweaterFill(color, y0, y1) {
  return vgrad(y0, y1, color, mix(color, "#3a2a1a", 0.25));
}

// Light sources the night pass draws glows for, collected while drawing.
const lampLights = [];
const fireflies = [];

// ---- desks

const BOOK_MS = 45_000;
const PAGE_MS = 6_000;

// [title lines, cover colour, emblem]. Every BOOK_MS the otter picks up the
// next one.
const BOOKS = [
  [["RUBBER DUCKS", "a debugging memoir"], "#c48a2e", "dot"],
  [["STANDUPS FOR", "MEERKATS"], "#a8643a", "sun"],
  [["BEES IN THE", "BACKLOG"], "#b8862c", "dot"],
  [["SQUIRRELS", "on runway"], "#7a4b32", "leaf"],
  [["THE BEAVER'S", "guide to shipping"], "#5e4a3a", "moon"],
  [["OCTOPUS", "on multitasking"], "#6a4a7a", "dot"],
  [["THE ANT WHO", "WROTE THE DOCS"], "#4f6f45", "leaf"],
  [["HERDING CATS", "a manager's memoir"], "#3e5a73", "moon"],
  [["THE PANGOLIN", "pitch deck"], "#8a3f3f", "sun"],
  [["SNAIL MAIL", "async by nature"], "#5e7a4a", "leaf"],
  [["MIGRATING", "WITH GEESE"], "#4a6f8a", "moon"],
  [["THE FROG WHO", "refactored the pond"], "#355c45", "leaf"],
  [["CROWS TALK", "notes on community"], "#2f3b52", "moon"],
  [["THE ELEPHANT", "in the retro"], "#6a6a8a", "dot"],
  [["WOLVES WHO", "LISTEN WELL"], "#4f7f86", "sun"],
  [["THE BURROW", "how warrens grow"], "#7c5a7a", "sun"],
];

function bookAt(now) {
  return BOOKS[Math.floor(hash(Math.floor(now / BOOK_MS), 13) * BOOKS.length)];
}

// The otter at the left desk reads a big book held up in both paws, its
// cover toward us. Reading: eyes scan and a page flicks over the top now and
// then. Peeking: the book drops to look over it. Sipping: one paw holds the
// book, the other the mug.
function drawReader(animal, x, i, s, now) {
  const mode = s.action === "work" ? "read" : s.action === "look" ? "peek" : "sip";
  const top = 568 + (mode === "peek" ? 16 : 0);
  const mid = top + 34;
  const left = [x - 58, mid];
  let right = [x + 58, mid];
  let mugAt = null;
  if (mode === "sip") {
    const up = (Math.sin(now / 900 + i) + 1) / 2;
    right = [x + 40 - up * 4, 596 - up * 34];
    mugAt = right;
  }
  // Arms behind the book; paws in front where they hold it.
  for (const [px, py] of [left, right]) line(x + Math.sign(px - x) * 32, 590, px, py, sleeve(animal.sweater), 15);

  const [titleLines, cover, emblem] = bookAt(now);
  ctx.save();
  ctx.translate(x, mid);
  ctx.rotate(mode === "sip" ? -0.05 : 0);
  rect(-60, -34, 14, 68, [3, 0, 0, 3], mix(cover, "#1a1410", 0.35));
  rect(-46, -37, 106, 4, 1, C.linen);
  rect(-48, -34, 6, 68, 1, mix(cover, "#1a1410", 0.5));
  ctx.fillStyle = vgrad(-34, 34, mix(cover, "#ffffff", 0.08), mix(cover, "#1a1410", 0.18));
  ctx.beginPath();
  ctx.roundRect(-42, -34, 102, 68, [0, 4, 4, 0]);
  ctx.fill();
  ctx.strokeStyle = rgba(C.linen, 0.5);
  ctx.lineWidth = 1;
  ctx.strokeRect(-37, -29, 92, 58);
  // The title sits left of centre, clear of the paw on the right edge.
  const ex = 5;
  ctx.fillStyle = rgba(C.linen, 0.85);
  if (emblem === "sun") {
    circle(ex, 14, 5, rgba(C.linen, 0.85));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      line(ex + Math.cos(a) * 7, 14 + Math.sin(a) * 7, ex + Math.cos(a) * 10, 14 + Math.sin(a) * 10, rgba(C.linen, 0.85), 1.2);
    }
  } else if (emblem === "moon") {
    circle(ex, 14, 6, rgba(C.linen, 0.85));
    circle(ex + 3, 12, 5, mix(cover, "#1a1410", 0.1));
  } else if (emblem === "leaf") {
    leaf(ex - 8, 16, 16, 5, -0.4, rgba(C.linen, 0.85));
  } else {
    circle(ex, 14, 3, rgba(C.linen, 0.85));
  }
  ctx.fillStyle = C.linen;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 9px Georgia, 'Times New Roman', serif";
  ctx.fillText(titleLines[0], ex, -16, 82);
  ctx.font = /^[a-z]/.test(titleLines[1]) ? "italic 8px Georgia, serif" : "bold 9px Georgia, 'Times New Roman', serif";
  ctx.fillText(titleLines[1], ex, -4, 82);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.restore();

  // A page flicking over the top edge.
  const flip = now % PAGE_MS;
  if (mode === "read" && flip < 500) {
    const p = flip / 500;
    const tipX = x + 55 - p * 106;
    poly([[x, top - 2], [tipX, top - 4 - Math.sin(p * Math.PI) * 16], [tipX + (p < 0.5 ? -8 : 8), top - 2]], "#fbf8f0");
  }

  circle(left[0], left[1], 8, animal.fur);
  circle(right[0], right[1], 8, animal.fur);
  if (mugAt !== null) mug(mugAt[0] + 4, mugAt[1] + 10, C.linen);
}

function deskBehaviour(i, now) {
  const r = hash(i + 1, Math.floor((now + i * 1777) / 7000));
  const action = r < 0.65 ? "work" : r < 0.85 ? "sip" : "look";
  const look = action === "look" ? Math.sin(now / 900 + i) * 3 : -1;
  return { action, blink: blinkAt(now, i), look, talk: 0 };
}

// `side` is -1 when the desk's window side is on the left.
function drawDeskWorker(animal, x, i, side, device, now) {
  const s = deskBehaviour(i, now);
  // The reader's eyes scan the page, or look out over the book.
  if (device === "book") s.look = s.action === "work" ? Math.sin(now / 700) * 2.5 : s.action === "look" ? 0 : -1;
  shadow(x, FLOOR + 2, 110, 10);
  rect(x - 48, 560, 96, 80, 14, C.woodDark);
  ctx.fillStyle = sweaterFill(animal.sweater, 574, 646);
  ctx.beginPath();
  ctx.roundRect(x - 40, 574, 80, 72, 22);
  ctx.fill();
  drawHead(animal, x, 540, s);

  ctx.fillStyle = vgrad(636, 650, C.woodLight, C.wood);
  ctx.fillRect(x - 90, 636, 180, 14);
  ctx.fillStyle = vgrad(650, FLOOR, C.wood, C.woodDark);
  ctx.fillRect(x - 84, 650, 168, FLOOR - 650);
  ctx.strokeStyle = rgba(C.woodDark, 0.9);
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 70, 664, 140, 36);
  circle(x, 682, 4, C.copper);

  if (device === "laptop") {
    // Typing on a laptop seen from the front, the forearms go behind the lid
    // and only the elbows show, so the arms are drawn before the lid.
    if (s.action === "work") {
      const tap = (k) => Math.max(0, Math.sin(now / 70 + i * 2 + k * Math.PI)) * 2;
      for (const k of [-1, 1]) bentArm(x + k * 32, 592, x + k * 50, 620 - tap(k), x + k * 18, 626, animal.sweater);
    }
    // A laptop seen from behind, with a leaf sticker.
    ctx.fillStyle = vgrad(588, 632, "#c9c4b8", "#a7a296");
    ctx.beginPath();
    ctx.roundRect(x - 34, 590, 68, 42, 5);
    ctx.fill();
    leaf(x - 8, 612, 16, 6, -0.6, C.leaf);
    rect(x - 42, 631, 84, 5, 2, "#8f8a80");
  }

  // A lamp on the window side, a fern on the other.
  const lx = x + side * 66;
  rect(lx - 12, 628, 24, 8, 3, C.copper);
  line(lx, 630, lx - side * 6, 596, C.copper, 3);
  ctx.beginPath();
  ctx.ellipse(lx - side * 6, 596, 20, 11, 0, Math.PI, 0);
  fill(C.patina);
  lampLights.push([lx - side * 6, 600]);
  const fx = x - side * 66;
  for (let k = 0; k < 5; k++) frond(fx, 618, 30, -Math.PI / 2 + (k - 2) * 0.5, C.leaf, Math.sin(now / 1500 + k) * 0.04);
  rect(fx - 10, 616, 20, 20, 3, C.clay);
  if (device === "book") {
    // The reader's mug waits behind the book.
    if (s.action !== "sip") mug(x - side * 44, 634, C.linen);
    drawReader(animal, x, i, s, now);
    return;
  }
  if (s.action !== "sip") mug(x - side * 44, 634, C.linen);

  // Resting paws go on the desk beside the laptop.
  const rest = 46;
  const drop = 14;
  if (s.action === "work") {
    // The typist's arms are behind the lid.
  } else if (s.action === "sip") {
    arm(x - 32, 590, x - rest, 614 + drop, animal.sweater, animal.fur);
    const up = (Math.sin(now / 900 + i) + 1) / 2;
    const [mx, my] = [x + 26 - up * 6, 600 - up * 30];
    arm(x + 32, 590, mx, my, animal.sweater, animal.fur);
    mug(mx + 4, my + 10, C.linen);
  } else {
    arm(x - 32, 590, x - rest, 616 + drop, animal.sweater, animal.fur);
    arm(x + 32, 590, x + rest, 616 + drop, animal.sweater, animal.fur);
  }
}

// ---- the conversation corner

const TURN_MS = 3_800;
const BUBBLES = ["🌱", "💡", "🐝", "☕", "🎶", "🍄", "🌻", "🚲", "🤔", "✨", "🌈", "🐌", "🧁", "🪴"];

// `dir` is the way the sitter faces: 1 right, -1 left, 0 out of the picture.
const SEATS = [
  { animal: ANIMALS.redPanda, x: 575, dir: 1 },
  { animal: ANIMALS.frog, x: 800, dir: 0 },
  { animal: ANIMALS.owl, x: 1025, dir: -1 },
];

// Who speaks at `now`, whether everyone laughs, and what the speech bubble
// shows, if anything.
function conversation(now) {
  const turn = Math.floor(now / TURN_MS);
  const t = (now % TURN_MS) / TURN_MS;
  const speaker = Math.floor(hash(turn, 9) * SEATS.length);
  const laugh = hash(turn, 21) < 0.12;
  const showing = t > 0.12 && t < 0.8;
  let bubble = null;
  if (showing && laugh) bubble = "😂";
  else if (showing && hash(turn, 4) < 0.55) bubble = BUBBLES[Math.floor(hash(turn, 6) * BUBBLES.length)];
  return { speaker, laugh, bubble };
}

function talkState(k, now, talk) {
  const speaking = talk.speaker === k || talk.laugh;
  const open = speaking ? Math.abs(Math.sin(now / (talk.laugh ? 70 : 95) + k)) : 0;
  const toward = Math.sign(SEATS[talk.speaker].x - SEATS[k].x);
  const look = talk.speaker === k ? (SEATS[k].dir === 0 ? Math.sin(now / 1200) * 3 : SEATS[k].dir * 3) : toward * 3;
  return { blink: blinkAt(now, k + 7, SEATS[k].animal === ANIMALS.owl), look, talk: open > 0.3 ? open : 0, speaking };
}

function bubble(x, y, glyph) {
  ctx.globalAlpha = 0.95;
  rect(x - 28, y - 46, 56, 44, 16, C.linen);
  poly([[x - 8, y - 4], [x + 6, y - 4], [x - 4, y + 10]], C.linen);
  ctx.globalAlpha = 1;
  ctx.font = `26px ${EMOJI_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(glyph, x, y - 23);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

// A sofa end seen in profile: the backrest on the side away from the table,
// and the arm that hides the sitter's lap.
function sofaEnd(x0, x1, dir, fabric) {
  const back = dir > 0 ? x0 : x1 - 48;
  const style = vgrad(500, FLOOR - 40, mix(fabric, "#ffffff", 0.12), mix(fabric, "#2a1a10", 0.25));
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.roundRect(back, 498, 48, 202, [24, 24, 8, 8]);
  ctx.fill();
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.roundRect(x0, 596, x1 - x0, 104, dir > 0 ? [10, 26, 10, 10] : [26, 10, 10, 10]);
  ctx.fill();
  line(x0 + 14, 606, x1 - 14, 606, "rgba(255,255,255,0.15)", 3);
  for (const lx of [x0 + 14, x1 - 26]) rect(lx, 700, 12, FLOOR - 700, 3, C.woodDark);
}

function drawLounger(seat, s, now, talk) {
  const { animal, x, dir } = seat;
  const nod = !s.speaking && Math.sin(now / 500 + x) > 0.85 ? 3 : 0;
  const bob = talk.laugh ? Math.abs(Math.sin(now / 80 + x)) * 3 : 0;
  ctx.fillStyle = sweaterFill(animal.sweater, 545, 627);
  ctx.beginPath();
  ctx.roundRect(x - 32, 545 - bob, 64, 82, 22);
  ctx.fill();
  drawHead(animal, x + dir * 4, 512 - bob + nod, s);
}

function loungerArm(seat, s, now) {
  const { animal, x, dir } = seat;
  const gesture = s.speaking ? (Math.sin(now / 260 + x) + 1) / 2 : 0;
  if (dir === 0) {
    // The frog holds a mug on the table.
    arm(x - 30, 572, x - 14, 618 - gesture * 18, animal.sweater, animal.fur);
    arm(x + 30, 572, x + 14, 618 - gesture * 18, animal.sweater, animal.fur);
    mug(x, 626 - gesture * 18, C.ochre);
    return;
  }
  arm(x + dir * 8, 566, x + dir * (44 + gesture * 12), 592 - gesture * 34, animal.sweater, animal.fur);
}

function drawLounge(now) {
  const talk = conversation(now);
  const states = SEATS.map((_, k) => talkState(k, now, talk));

  // The frog on a pouf behind the low table.
  ellipse(800, 652, 56, 18, "#8f6f9a");
  drawLounger(SEATS[1], states[1], now, talk);
  shadow(800, FLOOR + 4, 120, 10);
  rect(792, 648, 16, 84, 4, C.woodDark);
  ellipse(800, 734, 50, 8, C.woodDark);
  ctx.fillStyle = vgrad(626, 650, C.woodLight, C.wood);
  ctx.beginPath();
  ctx.ellipse(800, 640, 100, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  // A teapot and a small solar lantern on the table.
  ellipse(738, 626, 18, 14, C.patina);
  poly([[752, 624], [766, 614], [768, 618], [756, 630]], C.patina);
  circle(738, 610, 4, C.copper);
  rect(856, 600, 18, 30, 4, "rgba(255,244,208,0.7)");
  rect(852, 594, 26, 7, 2, "#2f4a6b");
  lampLights.push([865, 615]);
  loungerArm(SEATS[1], states[1], now);

  shadow(585, FLOOR + 4, 120, 10);
  drawLounger(SEATS[0], states[0], now, talk);
  sofaEnd(480, 690, 1, "#7d9a6a");
  loungerArm(SEATS[0], states[0], now);

  shadow(1015, FLOOR + 4, 120, 10);
  drawLounger(SEATS[2], states[2], now, talk);
  sofaEnd(910, 1120, -1, "#c2774a");
  loungerArm(SEATS[2], states[2], now);

  if (talk.bubble !== null) bubble(SEATS[talk.speaker].x + (SEATS[talk.speaker].dir < 0 ? -36 : 36), 460, talk.bubble);
}

// ---- butterflies by day, fireflies at night

function drawFlyers(now, d) {
  const homes = [
    [470, 520],
    [1140, 500],
    [800, 560],
    [250, 420],
  ];
  homes.forEach(([hx, hy], k) => {
    const x = hx + Math.sin(now / 2300 + k * 2) * 90 + Math.sin(now / 700 + k) * 12;
    const y = hy + Math.sin(now / 1700 + k * 3) * 50;
    if (d < 0.5) {
      ctx.globalAlpha = 1 - d * 2;
      const flap = Math.abs(Math.sin(now / 90 + k));
      const color = [C.ochre, C.patina, "#d98a8a", "#e8c36a"][k];
      ellipse(x - 5 * flap, y - 2, 6 * flap + 1, 5, color, -0.3);
      ellipse(x + 5 * flap, y - 2, 6 * flap + 1, 5, color, 0.3);
      line(x, y - 5, x, y + 4, C.ink, 1.5);
      ctx.globalAlpha = 1;
    }
    if (d > 0.3) fireflies.push([x, y, (d - 0.3) * ((Math.sin(now / 600 + k * 1.7) + 1) / 2)]);
  });
}

// ------------------------------------------------------------- the frame

let scale = 1;
let originX = 0;
let originY = 0;

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  scale = Math.min(canvas.width / W, canvas.height / H);
  originX = (canvas.width - W * scale) / 2;
  originY = (canvas.height - H * scale) / 2;
}

// Sunbeams from the windows, with dust drifting in them.
function drawLightShafts(now, d, rainy) {
  const strength = (1 - d) * (rainy ? 0.35 : 1);
  if (strength <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const { x, w } of WINDOWS) {
    // The beam fades in below the sill and out across the floor, so it has
    // no hard top edge on the glass.
    const g = ctx.createLinearGradient(0, 400, 0, H);
    g.addColorStop(0, "rgba(255,230,170,0)");
    g.addColorStop(0.4, `rgba(255,230,170,${0.14 * strength})`);
    g.addColorStop(1, "rgba(255,230,170,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + 20, 400);
    ctx.lineTo(x + w - 10, 400);
    ctx.lineTo(x + w + 200, H);
    ctx.lineTo(x + 180, H);
    ctx.closePath();
    ctx.fill();
    for (const m of motes) {
      const t = (m.y + (now / 40_000) * m.s) % 1;
      const mx = x + 40 + m.x * (w - 40) + t * 240 + Math.sin(now / 3000 + m.x * 9) * 10;
      circle(mx, 200 + t * 620, 1.4, `rgba(255,245,210,${0.5 * strength * Math.sin(t * Math.PI)})`);
    }
  }
  ctx.restore();
}

function drawNight(d) {
  if (d <= 0) return;
  ctx.fillStyle = `rgba(24,24,54,${0.45 * d})`;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const [x, y] of BULBS) glow(x, y + 7, 30, "#ffcf7a", 0.32 * d);
  for (const [x, y] of lampLights) glow(x, y + 20, 150, "#ffd98a", 0.28 * d);
  for (const p of MOSS_PANELS) for (const [x, y] of mushrooms(p)) glow(x, y, 26, "#7ff0d8", 0.45 * d);
  for (const [x, y, a] of fireflies) glow(x, y, 16, "#d8ff8a", 0.8 * a);
  ctx.restore();
  for (const [x, y] of BULBS) ellipse(x, y + 7, 4, 6, "#fff1c4");
  for (const [x, y, a] of fireflies) circle(x, y, 2, `rgba(240,255,190,${a})`);
}

// Paper grain and a vignette over everything.
function drawFinish() {
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = grain;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  const v = ctx.createRadialGradient(W / 2, H / 2, 320, W / 2, H / 2, 980);
  v.addColorStop(0, "rgba(40,25,10,0)");
  v.addColorStop(1, "rgba(40,25,10,0.38)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

function draw(now) {
  const hour = hourOf(now);
  const d = darkness(hour);
  const rainy = rainyToday(now);
  lampLights.length = 0;
  fireflies.length = 0;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = C.frame;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, originX, originY);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.clip();

  drawWall();
  drawOutside(now, hour, d, rainy);
  drawRoof();
  drawWindowFrames();
  drawSillPlanters(now);
  drawMossPanels(now);
  const board = boardState(now);
  drawBoard(board);
  drawShelf();
  drawHedgehog(board, now);
  drawStringLights();
  drawBeamVine(now);
  hangingPlant(255, 40, now, 0);
  hangingPlant(1345, 40, now, 1);
  hangingPlant(492, 20, now, 2);
  hangingPlant(1108, 20, now, 3);
  drawFloor();
  fiddleLeaf(36, now);
  fiddleLeaf(1564, now);
  drawDeskWorker(ANIMALS.otter, 255, 0, -1, "book", now);
  drawDeskWorker(ANIMALS.capybara, 1345, 1, 1, "laptop", now);
  drawLounge(now);
  monstera(440, 1, now);
  monstera(1160, -1, now);
  drawFlyers(now, d);
  drawLightShafts(now, d, rainy);
  drawNight(d);
  drawFinish();
  ctx.restore();
}

let last = 0;
function frame(t) {
  if (t - last >= FRAME_MS) {
    last = t;
    draw(Date.now());
  }
  requestAnimationFrame(frame);
}

window.addEventListener("resize", resize);
resize();
requestAnimationFrame(frame);
