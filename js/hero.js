// The header: the title emerges from noise.
//
// Every dot has its own fixed random threshold. The picture starts as an even
// 50% grey (so the dots are pure noise) and fades towards the title, dark on a
// pale background, so dots settle one at a time. Nothing flashes.
// It plays once, in under five seconds; Replay runs it again. Readers who ask for
// reduced motion get the finished title. The real <h1> stays in the page for
// screen readers, and shows normally if this script doesn't run.

import { random } from "./dither.js";

const SECONDS = 4.8;
const BACKGROUND = 0.07;  // share of dots left scattered behind the title

export function initHero(hero) {
  if (!hero) return;
  const h1 = hero.querySelector("h1");
  const canvas = document.createElement("canvas");
  canvas.className = "hero-dots";
  canvas.setAttribute("aria-hidden", "true");
  hero.prepend(canvas);
  hero.classList.add("drawn");
  const ctx = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const dark = matchMedia("(prefers-color-scheme: dark)");

  const button = document.createElement("button");
  button.type = "button";
  button.className = "hero-pause";
  button.textContent = "Replay";
  button.setAttribute("aria-label", "Replay the title animation");
  hero.append(button);

  let cols, rows, target, noise, cell, small, start = performance.now(), frame = 0, last = 0, visible = true;

  function layout() {
    const r = hero.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    cell = Math.max(1, Math.round((r.width < 600 ? 3 : 5) * dpr));
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    cols = Math.ceil(canvas.width / cell);
    rows = Math.ceil(canvas.height / cell);

    // Draw the title at one pixel per dot to find which dots belong to it.
    const t = makeCanvas(cols, rows);
    const c = t.getContext("2d", { willReadFrequently: true });
    const lines = r.width < 760 ? h1.textContent.trim().split(/\s+/) : [h1.textContent.trim()];
    // The title gets the space above the card, in dots.
    const card = hero.querySelector(".hero-card").getBoundingClientRect();
    const room = ((card.top - r.top) * dpr) / cell;
    const font = px => `800 ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    c.font = font(100);
    const widest = Math.max(...lines.map(l => c.measureText(l).width));
    const size = Math.min((cols * 0.86 * 100) / widest, (room * 0.7) / lines.length);
    c.font = font(size);
    c.textAlign = "center";
    c.textBaseline = "middle";
    lines.forEach((l, i) => c.fillText(l, cols / 2, room / 2 + (i - (lines.length - 1) / 2) * size));
    const a = c.getImageData(0, 0, cols, rows).data;
    const next = random(7);
    target = new Float32Array(cols * rows);
    noise = new Float32Array(cols * rows);
    for (let i = 0; i < target.length; i++) {
      target[i] = BACKGROUND + (1 - BACKGROUND) * (a[i * 4 + 3] / 255);
      noise[i] = next();
    }
    small = makeCanvas(cols, rows);
  }

  function draw(progress) {
    const e = progress * progress * (3 - 2 * progress);
    const style = getComputedStyle(hero);
    const c = small.getContext("2d");
    const img = c.createImageData(cols, rows);
    const [r, g, b] = rgb(style.getPropertyValue("--ink"));
    for (let i = 0; i < target.length; i++) {
      if (0.5 + (target[i] - 0.5) * e <= noise[i]) continue;
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, cols * cell, rows * cell);
  }

  function tick(now) {
    // Once it's scrolled away there's nothing to watch, so finish at once.
    const p = still.matches || !visible ? 1 : Math.min(1, Math.max(0, (now - start) / 1000 / SECONDS));
    if (p === 1 || now - last > 30) {  // about 30 frames a second is plenty
      last = now;
      draw(p);
    }
    frame = p < 1 ? requestAnimationFrame(tick) : 0;
  }
  function run() {
    cancelAnimationFrame(frame);
    last = 0;
    button.hidden = still.matches;
    tick(performance.now());
  }

  button.addEventListener("click", () => { start = performance.now(); run(); });
  new ResizeObserver(() => { layout(); run(); }).observe(hero);
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(hero);
  still.addEventListener("change", run);
  dark.addEventListener("change", run);
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** "#rrggbb" to [r, g, b]. */
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.trim().slice(i, i + 2), 16));
