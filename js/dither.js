// Turning greys into black and white.
//
// Greys here are amounts of light: 0 is black, 1 is white, 0.5 is half the
// light (which looks fairly pale, because eyes aren't linear). Working in light
// means the share of white dots equals the light the eye gets from afar.

/** Amount of light (0–1) to an sRGB number (0–255). */
export function lightToSrgb(v) {
  const s = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(s * 255);
}
export const greyCss = v => { const s = lightToSrgb(v); return `rgb(${s},${s},${s})`; };

/** Small seeded random generator (mulberry32), so a field can be repeated. */
export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A square of random numbers from 0 to 1. It repeats beyond its edges. */
export const NOISE_SIZE = 1024;
export function noiseField(seed) {
  const next = random(seed);
  return Float32Array.from({ length: NOISE_SIZE * NOISE_SIZE }, next);
}

/**
 * Round one grey to black or white in cols × rows dots, after adding noise.
 * amount 0 is plain rounding. At 1 the noise spans the whole gap from black to
 * white, and the share of white dots equals the grey.
 * Fills `out` with 0 or 1 and returns the share that is white.
 */
export function roundWithNoise(grey, amount, noise, cols, rows, out) {
  let white = 0;
  for (let y = 0, i = 0; y < rows; y++) {
    const row = (y % NOISE_SIZE) * NOISE_SIZE;
    for (let x = 0; x < cols; x++, i++) {
      const n = noise[row + (x % NOISE_SIZE)] - 0.5;
      const w = grey + amount * n >= 0.5 ? 1 : 0;
      out[i] = w;
      white += w;
    }
  }
  return white / (cols * rows);
}
