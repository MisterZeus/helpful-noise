// Repeating tiles of thresholds, used in place of random noise. Each is a
// square of numbers between 0 and 1, spread evenly, so every grey still gets
// its fair share of dots.

import { BLUE_NOISE, BLUE_NOISE_SIZE } from "./blue-noise.js";

/** Turn an order (0, 1, 2 …) into evenly spread numbers between 0 and 1. */
const spread = order => Float32Array.from(order, r => (r + 0.5) / order.length);

/** Bayer's grid: each doubling places the new dots as far apart as possible. */
export function bayerOrder(size) {
  if (size === 1) return [0];
  const half = size / 2, small = bayerOrder(half), out = [];
  const add = [[0, 2], [3, 1]];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      out.push(4 * small[(y % half) * half + (x % half)] + add[Math.floor(y / half)][Math.floor(x / half)]);
    }
  }
  return out;
}

/** Halftone: dots next to each other turn white in turn, so they grow as one. */
export function halftoneOrder(size) {
  const cells = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (2 * Math.PI * (x + 0.5)) / size, v = (2 * Math.PI * (y + 0.5)) / size;
      // The tiny extra terms only decide between equals.
      cells.push(Math.cos(u) + Math.cos(v) + 1e-3 * Math.sin(u) + 2e-3 * Math.sin(v));
    }
  }
  const order = [];
  cells.map((c, i) => [c, i]).sort((a, b) => a[0] - b[0]).forEach(([, i], r) => (order[i] = r));
  return order;
}

export const ORDERS = {
  bayer2: bayerOrder(2),
  bayer4: bayerOrder(4),
  bayer8: bayerOrder(8),
  halftone: halftoneOrder(6),
};

export const TILES = Object.fromEntries(Object.entries(ORDERS).map(([k, o]) => [k, spread(o)]));
TILES.blue = Float32Array.from(atob(BLUE_NOISE), c => (c.charCodeAt(0) + 0.5) / 256);
if (TILES.blue.length !== BLUE_NOISE_SIZE ** 2) throw new Error("The blue-noise tile is damaged");
