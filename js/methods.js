// Every way of turning a picture into a few shades, by name, in the order the
// page introduces them.

import { diffuse, KERNELS, lightToSrgb, noiseField, roundPicture, shades } from "./dither.js";
import { TILES } from "./patterns.js";

export const METHODS = {
  original: "Original",
  plain: "Plain rounding",
  random: "Random noise",
  bayer2: "Bayer grid, 2 × 2",
  bayer4: "Bayer grid, 4 × 4",
  bayer8: "Bayer grid, 8 × 8",
  halftone: "Halftone dots",
  floyd: "Floyd–Steinberg",
  atkinson: "Atkinson",
  blue: "Blue noise",
};

/** Every method the reader has met by the time `last` is introduced. */
export function upTo(last) {
  const names = Object.keys(METHODS);
  return names.slice(0, names.indexOf(last) + 1);
}

/** [value, label] pairs for a menu. */
export const menu = names => names.map(n => [n, METHODS[n]]);

let randomNoise;

/**
 * light: amount of light per dot, cols × rows. Returns sRGB numbers.
 * noise (0–1) is the strength of the dither. "plain" has none.
 */
export function applyMethod(name, light, cols, rows, { count, noise = 1 }) {
  if (name === "original") return Uint8Array.from(light, lightToSrgb);
  const palette = shades(count);
  if (KERNELS[name]) return diffuse(light, cols, rows, palette, KERNELS[name], noise);
  randomNoise ??= noiseField(3);
  return roundPicture(light, cols, rows, palette, name === "plain" ? 0 : noise,
    TILES[name] ?? randomNoise);
}
