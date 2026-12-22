// Where pictures come from. Each is kept as amounts of light, in black and white
// (and in colour once section 8 asks), so shrinking it to dots averages light,
// not sRGB numbers.

import { SRGB_TO_LIGHT } from "./dither.js";
import { forgetPhoto, KEEP_MS, keepPhoto, keptPhoto } from "./own-photo.js";

export const WIDTH = 960, HEIGHT = 720;
const COMMONS = "https://commons.wikimedia.org/wiki/File:";

export const PICTURES = {
  fox: {
    label: "Fox", file: "photos/fox.jpg", alt: "A red fox looking at the camera",
    credit: "Lissa Haggblom, U.S. Fish and Wildlife Service", page: `${COMMONS}Red_fox_furbearing_mammal.jpg`,
  },
  sea: {
    label: "Sea at sunset", file: "photos/sea.jpg", alt: "Sunset over a calm sea with patches of ice",
    credit: "Michael Van Woert, NOAA", page: `${COMMONS}Sunset_over_the_Ross_Sea_-_NOAA.jpg`,
  },
  mountains: {
    label: "Mountains", file: "photos/mountains.jpg", alt: "Dark, snow-streaked mountains under a bright evening sky",
    credit: "Tim Rains, National Park Service", page: `${COMMONS}Mountain_Range_-_Sunset.jpg`,
  },
  ball: { label: "Drawn ball", draw: drawBall, alt: "A smoothly shaded ball" },
  gradient: { label: "Gradient", draw: drawGradient, alt: "A smooth gradient from black to white" },
};

const cache = new Map();

const listeners = [];
/** Called with true when the reader's own photo arrives, and false when it goes. */
export const onOwnPhoto = f => listeners.push(f);

let expiry, deadline = Infinity;
function share(picture, left) {
  cache.set("own", Promise.resolve(picture));
  clearTimeout(expiry);
  deadline = Date.now() + left;
  expiry = setTimeout(forgetOwnPhoto, left);
  listeners.forEach(f => f(true));
}

/**
 * Use the reader's own photo in every section, as the picture "own", and keep
 * it on this device for 24 hours. Resolves to whether it could be kept.
 */
export async function setOwnPhoto(blob) {
  const canvas = await crop(blob);
  const picture = read(canvas);
  const kept = keepPhoto(canvas);
  share(picture, KEEP_MS);
  return kept;
}

/** Bring back a photo kept from an earlier visit, if its time isn't up. */
export async function restoreOwnPhoto() {
  const kept = keptPhoto();
  if (!kept) return;
  try { share(await readImage(kept.blob), kept.left); } catch { forgetPhoto(); }
}

export function forgetOwnPhoto() {
  clearTimeout(expiry);
  deadline = Infinity;
  forgetPhoto();
  if (cache.delete("own")) listeners.forEach(f => f(false));
}

// Timers stop while a phone sleeps, so check again whenever the page is shown.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() >= deadline) forgetOwnPhoto();
});

/** Load one of PICTURES, or "own". Resolves to { light, w, h }. */
export function loadPicture(name) {
  if (!cache.has(name)) {
    const p = PICTURES[name];
    const job = p.draw ? Promise.resolve(p.draw()) : fetch(p.file).then(r => {
      if (!r.ok) throw new Error(`${p.file}: ${r.status}`);
      return r.blob();
    }).then(readImage);
    job.catch(() => cache.delete(name));  // let a failed download be tried again
    cache.set(name, job);
  }
  return cache.get(name);
}

/** Read an image file, cropped to 4:3. It never leaves this device. */
export const readImage = async blob => read(await crop(blob));

async function crop(blob) {
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";  // behind see-through images
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.imageSmoothingQuality = "high";
  const scale = Math.max(WIDTH / bmp.width, HEIGHT / bmp.height);
  const w = bmp.width * scale, h = bmp.height * scale;
  ctx.drawImage(bmp, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
  bmp.close();
  return canvas;
}

function read(canvas) {
  const { data } = canvas.getContext("2d").getImageData(0, 0, WIDTH, HEIGHT);
  const light = new Float32Array(WIDTH * HEIGHT);
  for (let i = 0; i < light.length; i++) {
    light[i] = 0.2126 * SRGB_TO_LIGHT[data[i * 4]]
      + 0.7152 * SRGB_TO_LIGHT[data[i * 4 + 1]]
      + 0.0722 * SRGB_TO_LIGHT[data[i * 4 + 2]];
  }
  brighten(light);
  return { light, w: WIDTH, h: HEIGHT, data };
}

/** A picture's red, green and blue light, as three separate arrays. */
export function inColour(picture) {
  if (picture.colour) return picture.colour;
  const { light, data } = picture;
  if (!data) return (picture.colour = [light, light, light]);
  const planes = [0, 1, 2].map(() => new Float32Array(light.length));
  // Brightened more gently than in black and white, which would wash the colours
  // out: scale until the brightest colours just reach full light, then lift
  // the darker ones a little.
  const strongest = Float32Array.from({ length: 20000 }, (_, n) => {
    const i = Math.floor((n * light.length) / 20000) * 4;
    return Math.max(SRGB_TO_LIGHT[data[i]], SRGB_TO_LIGHT[data[i + 1]], SRGB_TO_LIGHT[data[i + 2]]);
  }).sort();
  const gain = 1 / Math.max(0.05, strongest[19899]);
  const lift = Float32Array.from(SRGB_TO_LIGHT, v => Math.min(1, v * gain) ** 0.8);
  for (let i = 0; i < light.length; i++) {
    for (let k = 0; k < 3; k++) planes[k][i] = lift[data[i * 4 + k]];
  }
  picture.data = null;  // no longer needed
  return (picture.colour = planes);
}

/**
 * Stretch a photo to run from black to white and, if it's dark, lift its
 * middle shades until it averages about 38% light. Most photos give off far less than
 * half the light of white, so in pure black and white they'd be mostly black.
 */
function brighten(light) {
  const sorted = Float32Array.from({ length: 4000 }, (_, i) => light[Math.floor((i * light.length) / 4000)]).sort();
  const low = sorted[20], range = Math.max(0.02, sorted[3979] - low);
  const stretch = v => Math.min(1, Math.max(0, (v - low) / range));
  const mean = g => sorted.reduce((s, v) => s + stretch(v) ** g, 0) / sorted.length;
  let lo = 0.4, hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (mean(mid) > 0.38) lo = mid;
    else hi = mid;
  }
  // Look the powers up in a table, closely spaced in the shadows: working out
  // 700,000 of them would hold up a phone.
  const table = Float32Array.from({ length: 4097 }, (_, i) => (i / 4096) ** (2 * hi));
  for (let i = 0; i < light.length; i++) light[i] = table[Math.round(Math.sqrt(stretch(light[i])) * 4096)];
}

/** Shrink a picture to cols × rows dots by averaging its light. */
export function toDots({ light, w, h }, cols, rows) {
  const out = new Float32Array(cols * rows);
  for (let y = 0, i = 0; y < rows; y++) {
    const y0 = Math.floor((y * h) / rows), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / rows));
    for (let x = 0; x < cols; x++, i++) {
      const x0 = Math.floor((x * w) / cols), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / cols));
      let sum = 0;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) sum += light[v * w + u];
      out[i] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

/** A ball on a grey floor, worked out exactly so its shading is truly smooth. */
function drawBall() {
  const w = WIDTH, h = HEIGHT, light = new Float32Array(w * h);
  const cx = w * 0.5, cy = h * 0.46, r = h * 0.34;
  const lx = -0.45, ly = -0.62, lz = 0.643;  // direction of the lamp
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const dx = (x - cx) / r, dy = (y - cy) / r, d2 = dx * dx + dy * dy;
      if (d2 < 1) {
        const facing = dx * lx + dy * ly + Math.sqrt(1 - d2) * lz;
        light[i] = 0.02 + 0.95 * Math.max(0, facing) ** 1.2;
      } else {
        // Background: lightest at the top, darker below, with a soft shadow.
        const sx = (x - cx - r * 0.35) / (r * 1.25), sy = (y - cy - r * 0.98) / (r * 0.3);
        light[i] = (0.42 - 0.22 * (y / h)) * (1 - 0.8 * Math.exp(-(sx * sx + sy * sy) * 1.6));
      }
    }
  }
  // In colour, an orange ball in a blue room.
  const inside = i => (((i % w) - cx) / r) ** 2 + ((Math.floor(i / w) - cy) / r) ** 2 < 1;
  const colour = [[1.75, 0.55], [0.82, 1], [0.35, 2.3]].map(([ball, room]) =>
    light.map((v, i) => Math.min(1, v * (inside(i) ? ball : room))));
  return { light, w, h, colour };
}

/** Black to white, in even steps to the eye. */
function drawGradient() {
  const w = WIDTH, h = HEIGHT, light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) {
    const s = (i % w) / (w - 1);
    light[i] = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }
  // In colour, every hue from left to right, paler towards the top.
  const colour = [0, 1 / 3, 2 / 3].map(shift => light.map((_, i) => {
    const hue = ((i % w) / w + 1 - shift) % 1, down = Math.floor(i / w) / (h - 1);
    const full = Math.min(1, Math.max(0, Math.abs(hue * 6 - 3) - 1));
    return down < 0.5 ? full + (1 - full) * (1 - 2 * down) ** 2 : full * (2 - 2 * down) ** 2;
  }));
  return { light, w, h, colour };
}
