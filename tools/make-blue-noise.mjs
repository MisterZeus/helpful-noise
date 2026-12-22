// Makes js/blue-noise.js: a 128 × 128 blue-noise tile that repeats without
// seams, by the void-and-cluster method (Robert Ulichney, 1993).
//
//   node tools/make-blue-noise.mjs > js/blue-noise.js
//
// The idea: keep a map of how crowded each spot is (a blurred picture of the
// dots so far). To rank the dots, always take the next dot from the most
// crowded spot, or add the next one to the emptiest.

import { random } from "../js/dither.js";

const N = 128, SIZE = N * N, SIGMA = 1.5, REACH = 9;
const next = random(11);

const kernel = [];
for (let dy = -REACH; dy <= REACH; dy++) {
  for (let dx = -REACH; dx <= REACH; dx++) {
    kernel.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / (2 * SIGMA * SIGMA))]);
  }
}

const dots = new Uint8Array(SIZE);
const crowd = Float64Array.from({ length: SIZE }, () => next() * 1e-6);  // tiny values break ties
function set(i, on) {
  dots[i] = on;
  const x = i % N, y = (i - x) / N, sign = on ? 1 : -1;
  for (const [dx, dy, w] of kernel) crowd[((y + dy + N) % N) * N + ((x + dx + N) % N)] += sign * w;
}
function find(on) {  // the most crowded dot, or the emptiest gap
  let best = -1;
  for (let i = 0; i < SIZE; i++) {
    if (dots[i] !== on) continue;
    if (best < 0 || (on ? crowd[i] > crowd[best] : crowd[i] < crowd[best])) best = i;
  }
  return best;
}

// Start with a tenth of the dots at random, then even them out.
const start = Math.floor(SIZE / 10);
for (let n = 0; n < start;) {
  const i = Math.floor(next() * SIZE);
  if (!dots[i]) { set(i, 1); n++; }
}
for (;;) {
  const from = find(1);
  set(from, 0);
  const to = find(0);
  set(to, 1);
  if (to === from) break;
}

const rank = new Uint16Array(SIZE);
const first = dots.slice();
for (let r = start - 1; r >= 0; r--) { const i = find(1); set(i, 0); rank[i] = r; }
first.forEach((on, i) => { if (on) set(i, 1); });
for (let r = start; r < SIZE; r++) { const i = find(0); set(i, 1); rank[i] = r; }

const bytes = Uint8Array.from(rank, r => Math.floor((r * 256) / SIZE));
const text = Buffer.from(bytes).toString("base64").match(/.{1,100}/g);
console.log(`// A ${N} × ${N} blue-noise tile, one byte per dot, in base64.
// Made by tools/make-blue-noise.mjs. Don't edit by hand.
export const BLUE_NOISE_SIZE = ${N};
export const BLUE_NOISE = [
${text.map(t => `  "${t}",`).join("\n")}
].join("");`);
