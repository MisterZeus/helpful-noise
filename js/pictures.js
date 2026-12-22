// Where pictures come from. Each is kept as amounts of light (black and white),
// so shrinking it to dots averages light, not sRGB numbers.

import { SRGB_TO_LIGHT } from "./dither.js";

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
/** Share the reader's own photo with every section, as the picture "own". */
export function setOwnPhoto(picture) {
  cache.set("own", Promise.resolve(picture));
  listeners.forEach(f => f());
}
export const onOwnPhoto = f => listeners.push(f);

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
export async function readImage(blob) {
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
  const { data } = ctx.getImageData(0, 0, WIDTH, HEIGHT);
  const light = new Float32Array(WIDTH * HEIGHT);
  for (let i = 0; i < light.length; i++) {
    light[i] = 0.2126 * SRGB_TO_LIGHT[data[i * 4]]
      + 0.7152 * SRGB_TO_LIGHT[data[i * 4 + 1]]
      + 0.0722 * SRGB_TO_LIGHT[data[i * 4 + 2]];
  }
  brighten(light);
  return { light, w: WIDTH, h: HEIGHT };
}

/**
 * Stretch a photo to run from black to white and, if it's dark, lift its
 * middle shades until it averages about 38% light. Most photos give off far less than
 * half the light of white, so in pure black and white they'd be mostly black.
 */
function brighten(light) {
  const sorted = Float32Array.from({ length: 20000 }, (_, i) => light[Math.floor((i * light.length) / 20000)]).sort();
  const low = sorted[100], range = Math.max(0.02, sorted[19899] - low);
  const stretch = v => Math.min(1, Math.max(0, (v - low) / range));
  const mean = g => sorted.reduce((s, v) => s + stretch(v) ** g, 0) / sorted.length;
  let lo = 0.4, hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (mean(mid) > 0.38) lo = mid;
    else hi = mid;
  }
  for (let i = 0; i < light.length; i++) light[i] = stretch(light[i]) ** hi;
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
  return { light, w, h };
}

/** Black to white, in even steps to the eye. */
function drawGradient() {
  const w = WIDTH, h = HEIGHT, light = new Float32Array(w * h);
  for (let i = 0; i < light.length; i++) {
    const s = (i % w) / (w - 1);
    light[i] = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }
  return { light, w, h };
}
