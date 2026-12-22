// Colour palettes, and rounding a colour picture to one (section 8).
//
// A picture is three arrays of light: red, green and blue. Palettes are lists
// of [r, g, b] sRGB numbers. A rounded picture is one palette index per dot.

import { KERNELS, lightToSrgb, random, SRGB_TO_LIGHT } from "./dither.js";

const hex = list => list.split(" ").map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)));

export const PALETTES = {
  // These two are worked out from the picture, by pick().
  picked: { label: "Picked for dithering" },
  averages: { label: "Picked for plain rounding" },
  pure: { label: "8 pure colours", colours: hex("000000 ff0000 00ff00 0000ff ffff00 ff00ff 00ffff ffffff") },
  cga: { label: "Early PC, 4 colours (CGA)", colours: hex("000000 55ffff ff55ff ffffff") },
  ega: {
    label: "Later PC, 16 colours (EGA)",
    colours: hex("000000 0000aa 00aa00 00aaaa aa0000 aa00aa aa5500 aaaaaa 555555 5555ff 55ff55 55ffff ff5555 ff55ff ffff55 ffffff"),
  },
  greens: { label: "Handheld greens, 4 shades", colours: hex("0f380f 306230 8bac0f 9bbc0f") },
  paper: { label: "E-paper: black, white, red, yellow", colours: hex("000000 ffffff c8102e f2c500") },
};

/**
 * Pick a palette for a picture: "averages" or "picked", as in PALETTES.
 * The same picture always gives the same list.
 */
export function pick(kind, planes, count) {
  const next = random(5);
  const sample = Array.from({ length: 1000 }, () => {
    const i = Math.floor(next() * planes[0].length);
    return planes.map(p => p[i]);
  });
  const averages = pickAverages(sample.map(c => c.map(lightToSrgb)), count);
  return kind === "averages" ? averages : fitToDither(sample, averages);
}

/**
 * The best colours for plain rounding: each is the average of the parts of the
 * picture nearest to it (k-means). This works on sRGB numbers, because they are
 * spaced roughly as eyes see shades, and the question is which looks closest.
 */
function pickAverages(sample, count) {
  const far = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
  // Start from colours far apart: the darkest, then always the one furthest
  // from those already chosen.
  const sum = c => c[0] + c[1] + c[2];
  let centres = [sample.reduce((a, c) => (sum(c) < sum(a) ? c : a))];
  const gap = sample.map(c => far(c, centres[0]));
  while (centres.length < count) {
    const pick = sample[gap.reduce((best, v, i) => (v > gap[best] ? i : best), 0)];
    centres.push(pick);
    sample.forEach((c, i) => (gap[i] = Math.min(gap[i], far(c, pick))));
  }
  for (let round = 0; round < 8; round++) {
    const totals = centres.map(() => [0, 0, 0, 0]);
    for (const c of sample) {
      let best = 0;
      for (let k = 1; k < centres.length; k++) if (far(c, centres[k]) < far(c, centres[best])) best = k;
      const t = totals[best];
      t[0] += c[0]; t[1] += c[1]; t[2] += c[2]; t[3]++;
    }
    centres = centres.map((c, k) => (totals[k][3] ? totals[k].slice(0, 3).map(v => v / totals[k][3]) : c));
  }
  return centres.map(c => c.map(Math.round)).sort((a, b) => sum(a) - sum(b));
}

// How much a mix's speckle matters next to its average being right. Joel
// Yliluoma's dithering article adds a penalty like this when choosing pairs of
// colours to mix. This size gave the least error on the page's photos, both
// close up and from afar.
const SPECKLE = 0.03;

/**
 * The best colours for dithering. Averages are a poor choice for that: dots can
 * only make colours between the palette's own, so anything brighter or stronger
 * than every average is out of reach.
 *
 * So judge a palette by its mixes. For each sample colour, find the mix a
 * dither would use. Then, keeping those mixes, work out the palette that brings
 * them closest to the sample while keeping each mix's colours near each other.
 * That's a set of linear equations. New colours change the mixes, so repeat. All
 * of it is in amounts of light, which is how dots add up in the eye.
 */
function fitToDither(sample, start) {
  const n = start.length;
  // Eyes notice a small slip in a dark colour more than in a pale one.
  const matters = sample.map(c => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.02) ** (-4 / 3));
  const share = new Float64Array(n), mixed = [0, 0, 0];
  let list = light(start), best = list, least = Infinity;
  for (let round = 0; round <= 14; round++) {
    // Each row: how the colours are used together, then red, green and blue wanted.
    // The tiny start values hold still any colour that no mix uses.
    const rows = list.map((c, k) => {
      const row = new Float64Array(n + 3);
      row[k] = 1e-3;
      for (let j = 0; j < 3; j++) row[n + j] = 1e-3 * c[j];
      return row;
    });
    let error = 0;
    sample.forEach((want, i) => {
      share.fill(0);
      for (const k of mixFor(want, list, TRIAL)) share[k] += 1 / TRIAL;
      const seen = toEye(want);
      mixed.fill(0);
      for (let a = 0; a < n; a++) {
        if (!share[a]) continue;
        for (let j = 0; j < 3; j++) mixed[j] += share[a] * list[a][j];
        error += SPECKLE * share[a] * eyeGap(toEye(list[a]), seen);
        const w = matters[i] * share[a];
        for (let b = 0; b < n; b++) rows[a][b] += w * share[b];
        rows[a][a] += w * SPECKLE;
        for (let j = 0; j < 3; j++) rows[a][n + j] += w * (1 + SPECKLE) * want[j];
      }
      error += eyeGap(toEye(mixed), seen);
    });
    if (error < least) { least = error; best = list; }
    list = solve(rows).map(c => c.map(v => Math.min(1, Math.max(0, v))));
  }
  return best.map(c => c.map(lightToSrgb))
    .sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
}

/** Solve linear equations by elimination. Each row ends with three answers. */
function solve(rows) {
  const n = rows.length;
  for (let i = 0; i < n; i++) {
    let top = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(rows[r][i]) > Math.abs(rows[top][i])) top = r;
    [rows[i], rows[top]] = [rows[top], rows[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const f = rows[r][i] / rows[i][i];
      if (f) for (let c = i; c < n + 3; c++) rows[r][c] -= f * rows[i][c];
    }
  }
  return rows.map((row, i) => [0, 1, 2].map(j => row[n + j] / row[i]));
}

/** Light to Oklab (Björn Ottosson, 2020), where equal distances look about equal. */
function toEye([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const eyeGap = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

const light = palette => palette.map(c => c.map(v => SRGB_TO_LIGHT[v]));

function nearest(list, r, g, b) {
  let best = 0, least = Infinity;
  for (let k = 0; k < list.length; k++) {
    const c = list[k];
    const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
    if (d < least) { least = d; best = k; }
  }
  return best;
}

/** Plain rounding: the closest-looking colour, judged on sRGB numbers. */
export function roundColours([r, g, b], palette) {
  return Uint8Array.from(r, (_, i) => nearest(palette, lightToSrgb(r[i]), lightToSrgb(g[i]), lightToSrgb(b[i])));
}

// How many parts a mix is made of. One part in 16 is a big step for a dark colour,
// in amounts of light. 64 is fine enough, and four times the work.
const MIX = 64;
const TRIAL = 16;  // enough for judging a palette

/** The ways to turn a tile's number into a colour, for the pattern methods. */
export const MIXINGS = { careful: "Careful mix", pair: "Best pair", nudge: "Simple nudge" };

/** Colours from a palette that average to the one wanted, each making up for the last. */
function mixFor(want, list, parts) {
  const debt = [0, 0, 0], mix = [];
  for (let n = 0; n < parts; n++) {
    const k = nearest(list, want[0] + debt[0], want[1] + debt[1], want[2] + debt[2]);
    mix.push(k);
    for (let c = 0; c < 3; c++) debt[c] += want[c] - list[k][c];
  }
  return mix;
}

/**
 * Finds the best two palette colours to mix, for each colour wanted: the closest
 * mix, with a small penalty for two colours that look far apart, as in Joel
 * Yliluoma's article. A strong penalty looks smooth but gets the colour wrong.
 */
function pairMixer(list) {
  const PENALTY = 0.01, KEEP = 6;
  const eye = list.map(toEye), n = list.length, count = (n * (n + 1)) / 2;
  const first = new Uint8Array(count), second = new Uint8Array(count), apart = new Float64Array(count);
  let made = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++, made++) {
      first[made] = i;
      second[made] = j;
      apart[made] = PENALTY * eyeGap(eye[i], eye[j]);
    }
  }
  const spread = t => (t > 0 && t < 1 ? Math.abs(t - 0.5) + 0.5 : 0);
  return want => {
    // Judging every pair in Oklab is slow. Near the wanted colour, a gap to the
    // eye is close to a weighted sum of gaps in light, so shortlist with that.
    const [rr, gg, bb, rg, rb, gb] = eyeWeights(want);
    const short = [];
    for (let k = 0; k < count; k++) {
      const a = list[first[k]], b = list[second[k]];
      const ar = b[0] - a[0], ag = b[1] - a[1], ab = b[2] - a[2];
      const wr = want[0] - a[0], wg = want[1] - a[1], wb = want[2] - a[2];
      const pr = rr * ar + rg * ag + rb * ab, pg = rg * ar + gg * ag + gb * ab, pb = rb * ar + gb * ag + bb * ab;
      const length = pr * ar + pg * ag + pb * ab;
      const t = length > 0 ? Math.min(1, Math.max(0, (pr * wr + pg * wg + pb * wb) / length)) : 0;
      const dr = wr - t * ar, dg = wg - t * ag, db = wb - t * ab;
      const gap = rr * dr * dr + gg * dg * dg + bb * db * db + 2 * (rg * dr * dg + rb * dr * db + gb * dg * db)
        + apart[k] * spread(t);
      if (short.length < KEEP || gap < short[KEEP - 1].gap) {
        let at = short.length;
        while (at > 0 && short[at - 1].gap > gap) at--;
        short.splice(at, 0, { gap, k, t });
        if (short.length > KEEP) short.pop();
      }
    }
    const seen = toEye(want);
    let best, parts, least = Infinity;
    for (const { k, t } of short) {
      const a = list[first[k]], b = list[second[k]], whole = Math.round(MIX * t), s = whole / MIX;
      const gap = eyeGap(toEye([0, 1, 2].map(c => a[c] + s * (b[c] - a[c]))), seen) + apart[k] * spread(s);
      if (gap < least) { least = gap; best = k; parts = whole; }
    }
    return Array.from({ length: MIX }, (_, m) => (m < parts ? second[best] : first[best]));
  };
}

/**
 * How much small changes in red, green and blue light show, near one colour: the
 * six different numbers of the matrix that turns them into a squared Oklab gap.
 */
function eyeWeights(at) {
  const STEP = 1e-3;
  const base = toEye(at.map(v => v + STEP));  // kept off pure black, where eyes are infinitely sharp here
  const by = [0, 1, 2].map(c => {
    const moved = toEye(at.map((v, i) => v + STEP + (i === c ? STEP : 0)));
    return moved.map((v, i) => (v - base[i]) / STEP);
  });
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  return [dot(by[0], by[0]), dot(by[1], by[1]), dot(by[2], by[2]), dot(by[0], by[1]), dot(by[0], by[2]), dot(by[1], by[2])];
}

/**
 * The old, simple way: add the tile's number to the colour, then round to the
 * nearest. The nudge is as wide as the biggest gap between the palette's reds,
 * greens or blues. It works on sRGB numbers, as old software did, and it only
 * suits a palette whose colours are evenly spread.
 */
function nudgeColours([r, g, b], cols, palette, tile, amount) {
  const size = Math.round(Math.sqrt(tile.length));
  const reach = [0, 1, 2].map(c => {
    const v = palette.map(p => p[c]).sort((p, q) => p - q);
    return amount * v.reduce((most, x, i) => (i ? Math.max(most, x - v[i - 1]) : 0), 0);
  });
  return Uint8Array.from(r, (_, i) => {
    const x = i % cols, y = (i - x) / cols;
    const t = tile[(y % size) * size + (x % size)] - 0.5;
    return nearest(palette, lightToSrgb(r[i]) + t * reach[0], lightToSrgb(g[i]) + t * reach[1], lightToSrgb(b[i]) + t * reach[2]);
  });
}

/**
 * Dither with a square tile of numbers from 0 to 1 (random, Bayer, blue).
 * For each colour, first find 64 palette colours that average to it. The careful
 * way chooses one at a time, making up for the mistakes so far (Thomas Knoll's
 * method). Sort them dark to light, and let the tile's number choose one.
 * An amount below 1 keeps the choice nearer the middle of the 64.
 */
export function patternColours(planes, cols, palette, tile, amount = 1, mixing = "careful") {
  if (mixing === "nudge") return nudgeColours(planes, cols, palette, tile, amount);
  const [r, g, b] = planes;
  const size = Math.round(Math.sqrt(tile.length));
  const list = light(palette);
  const mixer = mixing === "pair" ? pairMixer(list) : want => mixFor(want, list, MIX);
  const bright = list.map(c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
  const mixes = new Map();  // colours close enough to look alike share a mix
  const out = new Uint8Array(r.length);
  for (let i = 0; i < out.length; i++) {
    const R = lightToSrgb(r[i]) >> 2, G = lightToSrgb(g[i]) >> 2, B = lightToSrgb(b[i]) >> 2;
    const key = (R << 12) | (G << 6) | B;
    let mix = mixes.get(key);
    if (!mix) {
      mix = mixer([R, G, B].map(v => SRGB_TO_LIGHT[Math.round((v * 255) / 63)]));
      mix.sort((p, q) => bright[p] - bright[q]);
      mixes.set(key, mix);
    }
    const x = i % cols, y = (i - x) / cols;
    const t = 0.5 + amount * (tile[(y % size) * size + (x % size)] - 0.5);
    out[i] = mix[Math.min(MIX - 1, Math.floor(t * MIX))];
  }
  return out;
}

/** Error diffusion in colour: red, green and blue each pass on `amount` of their mistake. */
export function diffuseColours(planes, cols, rows, palette, kernel = KERNELS.floyd, amount = 1) {
  const [r, g, b] = planes.map(p => Float32Array.from(p));
  const list = light(palette);
  const out = new Uint8Array(r.length);
  // Colours the palette can't mix leave a debt that never clears, so cap it.
  const cap = v => Math.min(1.25, Math.max(-0.25, v));
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      const R = cap(r[i]), G = cap(g[i]), B = cap(b[i]);
      const k = nearest(list, R, G, B), c = list[k];
      out[i] = k;
      for (const [dx, dy, part] of kernel) {
        const share = part * amount;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx;
        r[j] += (R - c[0]) * share;
        g[j] += (G - c[1]) * share;
        b[j] += (B - c[2]) * share;
      }
    }
  }
  return out;
}

/** mistakeFromAfar for colour: the average over red, green and blue. */
export function colourMistake(planes, shown, palette, cols, rows, block = 12) {
  const list = light(palette);
  let total = 0;
  for (let by = 0; by < rows; by += block) {
    for (let bx = 0; bx < cols; bx += block) {
      const d = [0, 0, 0];
      for (let y = by; y < Math.min(rows, by + block); y++) {
        for (let x = bx; x < Math.min(cols, bx + block); x++) {
          const i = y * cols + x, c = list[shown[i]];
          for (let k = 0; k < 3; k++) d[k] += c[k] - planes[k][i];
        }
      }
      total += Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]);
    }
  }
  return total / (3 * cols * rows);
}
