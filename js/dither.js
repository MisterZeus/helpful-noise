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
export const NOISE_SIZE = 512;
export function noiseField(seed) {
  const next = random(seed);
  const field = new Float32Array(NOISE_SIZE * NOISE_SIZE);
  for (let i = 0; i < field.length; i++) field[i] = next();
  return field;
}

/** One field for every section to share, made when first needed. */
let shared;
export const plainNoise = () => (shared ??= noiseField(3));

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

/** An sRGB number (0–255) to an amount of light (0–1). */
export const SRGB_TO_LIGHT = Float32Array.from({ length: 256 }, (_, i) => {
  const s = i / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
});

/** `count` shades from black to white, evenly spaced to the eye, as sRGB numbers. */
export const shades = count =>
  Uint8Array.from({ length: count }, (_, i) => Math.round((255 * i) / (count - 1)));

/**
 * Round a picture to a few shades, after adding noise.
 * light: amount of light per dot, cols × rows. palette: shades() of sRGB numbers.
 * amount 0 is plain rounding; 1 is noise as wide as the gap between the two
 * shades either side, which keeps the average light right. noise is a square
 * of numbers from 0 to 1 (random, or a pattern) that repeats beyond its edges.
 * Returns the sRGB number of each dot.
 */
export function roundPicture(light, cols, rows, palette, amount, noise) {
  const out = new Uint8Array(cols * rows);
  const levels = Array.from(palette, s => SRGB_TO_LIGHT[s]);
  const top = levels.length - 2;
  const size = Math.round(Math.sqrt(noise.length));
  for (let y = 0, i = 0; y < rows; y++) {
    const row = (y % size) * size;
    for (let x = 0; x < cols; x++, i++) {
      const v = light[i];
      let k = 0;
      while (k < top && v >= levels[k + 1]) k++;
      const between = (v - levels[k]) / (levels[k + 1] - levels[k]);
      const n = noise[row + (x % size)] - 0.5;
      out[i] = palette[between + amount * n >= 0.5 ? k + 1 : k];
    }
  }
  return out;
}

/**
 * Error diffusion: where each dot's mistake goes, as [right, down, share].
 * Floyd–Steinberg passes all of it on. Atkinson passes on six eighths.
 */
export const KERNELS = {
  floyd: [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]],
  atkinson: [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]],
};

/**
 * Round a picture dot by dot, left to right and top to bottom, adding each
 * dot's mistake to neighbours that haven't been rounded yet. Mistakes that
 * would land outside the picture are lost. amount is how much of each mistake
 * to pass on (0–1). Returns sRGB numbers.
 */
export function diffuse(light, cols, rows, palette, kernel, amount = 1) {
  const out = new Uint8Array(cols * rows);
  const values = Float32Array.from(light);
  const levels = Array.from(palette, s => SRGB_TO_LIGHT[s]);
  const top = levels.length - 2;
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      const v = values[i];
      let k = 0;
      while (k < top && v >= levels[k + 1]) k++;
      if (v - levels[k] >= levels[k + 1] - v) k++;
      out[i] = palette[k];
      const mistake = v - levels[k];
      for (const [dx, dy, share] of kernel) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < cols && ny < rows) values[ny * cols + nx] += mistake * share * amount;
      }
    }
  }
  return out;
}

/**
 * How wrong a rounded picture looks from afar: the average difference in light
 * between it and the original, comparing blocks of 12 × 12 dots.
 */
export function mistakeFromAfar(light, rounded, cols, rows, block = 12) {
  let total = 0, blocks = 0;
  for (let by = 0; by < rows; by += block) {
    for (let bx = 0; bx < cols; bx += block) {
      const y1 = Math.min(rows, by + block), x1 = Math.min(cols, bx + block);
      let d = 0;
      for (let y = by; y < y1; y++) {
        for (let x = bx, i = y * cols + bx; x < x1; x++, i++) d += SRGB_TO_LIGHT[rounded[i]] - light[i];
      }
      const n = (y1 - by) * (x1 - bx);
      total += Math.abs(d);
      blocks += n;
    }
  }
  return total / blocks;
}
