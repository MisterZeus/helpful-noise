// Demo: what every section's picture area shares. State, controls, the
// buttons, Reset, Animate!, Squint, and not drawing until scrolled near.
//
// A subclass sets up its canvases in `build(stage)` and draws in `draw()`.
// `animate(seconds)` changes the state for Animate!, and may be left out.

import * as ui from "./controls.js";

export const percent = v => `${Math.round(v * 100)}%`;
export const points = v => `${(v * 100).toFixed(1)} points`;

let filters = 0;
let warnings = 0;

export class Demo {
  constructor(root, config) {
    this.config = config;
    this.state = { ...config.state };
    this.initial = { ...this.state };
    this.visible = false;  // the picture is on screen (Animate! waits for this)
    this.near = false;     // the demo has come close to the screen, so it draws
    const stage = document.createElement("div");
    stage.className = "stage";
    root.append(stage);
    this.stage = stage;
    this.build(stage);
    const observed = this.watched();
    new ResizeObserver(() => this.schedule()).observe(observed);
    new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      if (this.visible) this.schedule();
    }).observe(observed);
    const near = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      near.disconnect();
      this.near = true;
      this.arrive();
      this.schedule();
    }, { rootMargin: "1000px" });
    near.observe(stage);
  }

  get playLabel() { return "Animate!"; }

  /** Whether playing it flickers, which puts a warning beside the button. */
  get flashes() { return false; }

  $(selector) { return this.stage.querySelector(selector); }

  buildControls(descriptors) {
    const el = this.$(".controls");
    this.controls = descriptors.map(d =>
      ui[d.kind](el, this.state, d, key => { this.touched(); this.changed(key); }));
    this.controlFor = Object.fromEntries(descriptors.map((d, i) => [d.key, this.controls[i]]));
  }

  /** The reader took hold of something, which ends Animate!. */
  touched() { this.stop(); }

  /** The reader has come close for the first time: fetch or make what's needed. */
  arrive() {}

  /** A control moved. Subclasses can react to particular keys. */
  changed() { this.schedule(); }

  buildButtons() {
    const row = this.$(".canvas-actions");
    this.animateButton = this.button(row, this.playLabel, () => (this.playing ? this.stop() : this.play()));
    if (this.flashes) {
      const warning = document.createElement("span");
      warning.className = "flash-warning";
      warning.id = `flash-warning-${++warnings}`;
      warning.textContent = "Warning: flashing images";
      this.animateButton.before(warning);  // read before the button it warns about
      this.animateButton.setAttribute("aria-describedby", warning.id);
    }
    this.button(this.$(".readout .actions"), "Reset", () => {
      this.stop();
      Object.assign(this.state, this.initial);
      this.sync();
      this.changed();
    });
  }

  /** For sections with a picture the playground can also show. */
  buildPlaygroundButton() {
    const { openInPlayground } = this.config;
    if (!openInPlayground) return;
    this.button(this.$(".readout .actions"), "Open in playground", () => {
      this.stop();
      openInPlayground(this.state);
    });
  }

  button(parent, text, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", onClick);
    parent.append(b);
    return b;
  }

  sync() { this.controls.forEach(c => c.sync()); }

  // Squint is an SVG blur, which works in linear light, so the dots melt into
  // the shade the eye really sees. (CSS blur() would come out too dark.)
  buildSquint(blur) {
    const id = `squint-${++filters}`;
    const box = document.createElement("div");
    box.className = "filters";
    box.innerHTML = `<svg width="0" height="0" aria-hidden="true"><filter id="${id}" x="-5%" y="-5%"
      width="110%" height="110%" color-interpolation-filters="linearRGB"><feGaussianBlur
      stdDeviation="${blur}"/></filter></svg>`;
    this.stage.append(box);
    this.squint = `url(#${id})`;
  }

  play() {
    this.playing = true;
    this.animateButton.textContent = "Stop";
    const start = performance.now();
    const from = { ...this.state };
    const step = now => {
      if (!this.playing) return;
      if (this.visible) {
        this.animate((now - start) / 1000, from);
        this.sync();
        this.draw();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  stop() {
    this.playing = false;
    this.animateButton.textContent = this.playLabel;
  }

  schedule() {
    if (!this.near) return;
    this.frame ??= requestAnimationFrame(() => { this.frame = null; this.draw(); });
  }
}

/** Match a canvas's pixels to the screen's, and return its size in dots. */
export function fit(canvas, dotSize) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  // Whole screen pixels per dot, so no dot is ever blurred by resizing.
  const cell = Math.max(1, Math.round(dotSize * dpr));
  return { cell, cols: Math.ceil(w / cell), rows: Math.ceil(h / cell) };
}

const small = document.createElement("canvas");

/**
 * Paint dots onto a canvas. shadeAt(i) gives dot i's grey as 0–255.
 * With clipX (0–1), only paint to the right of that share of the width.
 */
export function paint(canvas, size, shadeAt, clipX = 0) {
  paintPixels(canvas, size, i => 0xff000000 | (shadeAt(i) * 0x010101), clipX);
}

/** The same in colour: pixelAt(i) gives dot i as 0xAABBGGRR. */
export function paintPixels(canvas, { cell, cols, rows }, pixelAt, clipX = 0) {
  small.width = cols;
  small.height = rows;
  const sctx = small.getContext("2d");
  const img = sctx.createImageData(cols, rows);
  const px = new Uint32Array(img.data.buffer);
  for (let i = 0; i < px.length; i++) px[i] = pixelAt(i);
  sctx.putImageData(img, 0, 0);
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.beginPath();
  ctx.rect(Math.round(clipX * canvas.width), 0, canvas.width, canvas.height);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, cols * cell, rows * cell);
  ctx.restore();
}
