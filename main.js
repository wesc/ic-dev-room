// A room script: an 8-bit yule log. The number of logs on the fire is shared
// in the room map; Stoke sends a message that flares everyone's fire; the
// flames grow with the loudest voice in the room; a slow wind, the same in
// every page, sways them.
// See packages/room-sdk/README.md for window.ic.

const NS = "http://www.w3.org/2000/svg";
const scene = document.getElementById("scene");
const $ = (id) => document.getElementById(id);

// PICO-8 colors.
const C = {
  black: "#000000", navy: "#1d2b53", plum: "#7e2553", green: "#008751",
  brown: "#ab5236", slate: "#5f574f", silver: "#c2c3c7", white: "#fff1e8",
  red: "#ff004d", orange: "#ffa300", yellow: "#ffec27", peach: "#ffccaa",
  // From PICO-8's extra palette.
  ember: "#ff6c24", bark: "#742f29",
};

const MAX_LOGS = 4;
const DEFAULT_LOGS = 2;
const TICK_MS = 1000 / 12;

// Draws a list of [x, y, width, height] rects as one path, so a layer is one
// element however many pixels it has.
function rects(list) {
  return list.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join("");
}

function layer(fill, d = "", opacity) {
  const path = document.createElementNS(NS, "path");
  path.setAttribute("fill", fill);
  path.setAttribute("d", d);
  if (opacity !== undefined) path.setAttribute("opacity", opacity);
  scene.append(path);
  return path;
}

// The room, drawn once. The fireplace opening is x 24 to 71, y 22 to 55.
function drawRoom() {
  layer(C.navy, rects([[0, 0, 96, 64]]));
  // Wallpaper dots.
  const dots = [];
  for (let row = 0, y = 3; y < 56; row++, y += 6) {
    for (let x = row % 2 ? 6 : 3; x < 96; x += 6) dots.push([x, y, 1, 1]);
  }
  layer(C.plum, rects(dots));
  // Bricks with mortar lines.
  layer(C.brown, rects([[16, 14, 64, 42]]));
  const mortar = [];
  for (let row = 0, y = 16; y < 56; row++, y += 3) {
    mortar.push([16, y, 64, 1]);
    for (let x = 16 + (row % 2 ? 2 : 5); x < 80; x += 6) mortar.push([x, y - 2, 1, 2]);
  }
  layer(C.slate, rects(mortar));
  layer(C.black, rects([[24, 22, 48, 34]]));
  // Mantel, hearth, and floor.
  layer(C.slate, rects([[12, 10, 72, 4], [10, 56, 76, 4]]));
  layer(C.silver, rects([[12, 10, 72, 1], [10, 56, 76, 1]]));
  layer(C.plum, rects([[0, 60, 96, 4]]));
  // Garland with berries along the mantel.
  const garland = [];
  for (let x = 12; x < 84; x += 2) garland.push([x, 14 + (x % 4 === 0 ? 1 : 0), 2, 1]);
  layer(C.green, rects(garland));
  const berries = [];
  for (let x = 15; x < 84; x += 8) berries.push([x, 16, 1, 1]);
  layer(C.red, rects(berries));
  // Two stockings.
  for (const x of [20, 70]) {
    layer(C.red, rects([[x, 17, 5, 7], [x - 2, 22, 4, 3]]));
    layer(C.white, rects([[x, 15, 5, 2]]));
  }
}

// The fire is a grid of heat values, spread upward each tick (the "doom
// fire" algorithm). Heat 0 is no fire; HEAT_MAX is the hottest.
const FW = 48;
const FH = 34;
const FX = 24;
const FY = 22;
const HEAT_MAX = 36;
const heat = new Uint8Array(FW * FH);
// Each color covers 6 heat values, from plum (1 to 5) to white (30 and up).
const FIRE_COLORS = [C.plum, C.red, C.ember, C.orange, C.yellow, C.white];
const colorOf = (value) => (value === 0 ? -1 : Math.min(FIRE_COLORS.length - 1, Math.floor(value / 6)));

let glow;
let fireLayers;
let logsLayer;
let logEnds;
let logBark;

function drawFireLayers() {
  glow = layer(C.orange, rects([[10, 57, 76, 7]]), 0);
  fireLayers = FIRE_COLORS.map((color) => layer(color));
  logsLayer = layer(C.brown);
  logBark = layer(C.bark);
  logEnds = layer(C.peach);
  layer(C.slate, rects([[26, 55, 44, 1], [28, 52, 1, 3], [67, 52, 1, 3]]));
}

// Log positions in the order they are added: two on the grate, one across
// them, one on top. Gaps between them let the flames show.
const LOGS = [
  [31, 52, 16, 3],
  [49, 52, 16, 3],
  [37, 49, 22, 3],
  [42, 46, 12, 3],
];

function drawLogs(count) {
  const shown = LOGS.slice(0, count);
  logsLayer.setAttribute("d", rects(shown));
  logBark.setAttribute("d", rects(shown.map(([x, y, w]) => [x + 1, y + 2, w - 2, 1])));
  logEnds.setAttribute("d", rects(shown.flatMap(([x, y, w]) => [[x, y + 1, 1, 1], [x + w - 1, y + 1, 1, 1]])));
}

// Wind in cells per row, positive to the right. Two slow sine waves with
// periods of 37 s and 23 s, so the sway does not repeat in an obvious
// rhythm. It is a function of the clock, so every page in the room shows the
// same wind without sending anything.
const WIND_MAX = 0.16;
function wind(ms) {
  const t = ms / 1000;
  return WIND_MAX * (0.65 * Math.sin((2 * Math.PI * t) / 37) + 0.35 * Math.sin((2 * Math.PI * t) / 23 + 1.3));
}

// Each cell pulls heat from a random cell below it: below-left, below, or
// below-right. Pulling, rather than pushing heat up, means no two cells write
// the same target, so later columns do not win. Going top row first, each row
// reads the row below before it changes, so heat rises one row per tick.
// Pulling from the left moves heat right, so the wind makes left more likely
// by `w / 2` and right less likely by the same amount.
function spread(w) {
  const left = 1 / 3 + w / 2;
  const right = 1 / 3 - w / 2;
  for (let y = 0; y < FH - 1; y++) {
    for (let x = 0; x < FW; x++) {
      const r = Math.random();
      const shift = r < left ? -1 : r < 1 - right ? 0 : 1;
      const from = Math.min(FW - 1, Math.max(0, x + shift));
      // Cools by 0.8 a row on average, so the hottest fire reaches the top of the opening and no higher.
      const cooling = (Math.random() < 0.5 ? 1 : 0) + (Math.random() < 0.3 ? 1 : 0);
      heat[y * FW + x] = Math.max(0, heat[(y + 1) * FW + from] - cooling);
    }
  }
}

// Heats the bottom row. The pile spans the middle of the grid; heat tapers
// toward its edges so the fire is not a rectangle.
function feed(intensity) {
  const row = (FH - 1) * FW;
  for (let x = 0; x < FW; x++) {
    const fromCenter = Math.abs(x - (FW - 1) / 2) / (FW / 2);
    const taper = Math.max(0, 1 - fromCenter * fromCenter * 1.4);
    const jitter = 0.75 + Math.random() * 0.25;
    heat[row + x] = Math.round(HEAT_MAX * intensity * taper * jitter);
  }
}

// One path per fire color. Runs of equal color in a row merge into one rect.
function paint() {
  const d = FIRE_COLORS.map(() => []);
  for (let y = 0; y < FH; y++) {
    let x = 0;
    while (x < FW) {
      const level = colorOf(heat[y * FW + x]);
      let end = x + 1;
      while (end < FW && colorOf(heat[y * FW + end]) === level) end++;
      if (level >= 0) d[level].push(`M${FX + x} ${FY + y}h${end - x}v1h${x - end}z`);
      x = end;
    }
  }
  fireLayers.forEach((path, i) => path.setAttribute("d", d[i].join("")));
}

let loudest = 0;
let flare = 0;

function logs() {
  return ic.get("logs") ?? DEFAULT_LOGS;
}

function intensity() {
  // No logs: the fire is out, but stoking or talking still raises embers.
  const base = logs() === 0 ? 0 : 0.45 + logs() * 0.12;
  return Math.min(1, base + Math.min(0.35, loudest * 1.5) + flare);
}

function tick() {
  const level = intensity();
  feed(level);
  spread(wind(Date.now()));
  paint();
  glow.setAttribute("opacity", (level * (0.15 + Math.random() * 0.08)).toFixed(2));
  flare *= 0.9;
  if (flare < 0.01) flare = 0;
}

// Adds `delta` logs with a cas loop, so two people adding at once both count.
async function changeLogs(delta) {
  for (;;) {
    const record = ic.record("logs");
    const current = record?.value ?? DEFAULT_LOGS;
    const next = Math.max(0, Math.min(MAX_LOGS, current + delta));
    if (next === current) return;
    if (await ic.cas("logs", record?.version ?? 0, next)) return;
  }
}

function nameOf(participantId) {
  return ic.participants().find((p) => p.participantId === participantId)?.name ?? "someone";
}

function drawStatus() {
  const count = logs();
  drawLogs(count);
  $("add").disabled = count >= MAX_LOGS;
  $("remove").disabled = count <= 0;
  const names = ic.participants().map((p) => p.name);
  const fire = count === 0 ? "The fire is out" : `${count} log${count === 1 ? "" : "s"} on the fire`;
  $("status").textContent = `${fire} · ${names.join(", ")} by the fire`;
}

let noteTimer = 0;
function note(text) {
  $("note").textContent = text;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => ($("note").textContent = ""), 3000);
}

$("add").onclick = () => void changeLogs(1);
$("remove").onclick = () => void changeLogs(-1);
$("stoke").onclick = () => void ic.send({ type: "stoke" });

ic.on("message", ({ from, body }) => {
  if (body?.type !== "stoke") return;
  flare = 0.5;
  note(`${from === "owner" ? "The owner" : nameOf(from)} stoked the fire`);
});
ic.on("speaking", (levels) => {
  loudest = Math.max(0, ...Object.values(levels));
});
for (const event of ["change", "join", "leave", "resync"]) ic.on(event, drawStatus);

drawRoom();
drawFireLayers();
ic.ready.then(() => {
  drawStatus();
  setInterval(tick, TICK_MS);
});
