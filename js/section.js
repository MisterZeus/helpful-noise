// GreySection: one flat grey beside its black-or-white version, with sliders,
// a readout, Reset and Animate!.
//
// State: grey (amount of light, 0–1), noise (0–1.5; 1 spans black to white),
// zoom (1 is close up, smaller is further away), blur (Squint).

import * as ui from "./controls.js";
import { greyCss, noiseField, roundWithNoise } from "./dither.js";
import { wave } from "./drift.js";

const DOT = 8;  // CSS pixels per dot, close up
const percent = v => `${Math.round(v * 100)}%`;

const CONTROLS = {
  grey: { kind: "range", key: "grey", label: "Light", min: 0, max: 1, step: 0.01, format: percent },
  noise: { kind: "range", key: "noise", label: "Noise", min: 0, max: 1.5, step: 0.01, format: percent },
  zoom: {
    kind: "range", key: "zoom", label: "Step back", min: 0, max: 100, step: 1,
    // Slider right = further away, on a log scale from 100% down to 5%.
    toSlider: z => (100 * Math.log(z)) / Math.log(0.05),
    fromSlider: s => 0.05 ** (s / 100),
    format: percent,
  },
  blur: { kind: "toggle", key: "blur", label: "Squint (blur)" },
};

let count = 0;
let seed = 1;
let sharedNoise;

export class GreySection {
  constructor(root, config) {
    this.config = config;
    this.state = { noise: 0, zoom: 1, blur: false, ...config.state };
    this.initial = { ...this.state };
    this.noise = sharedNoise ??= noiseField(seed);
    this.visible = false;
    this.build(root);
    new ResizeObserver(() => this.schedule()).observe(this.canvas);
    new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      if (this.visible) this.schedule();
    }).observe(this.canvas);
    this.draw();
  }

  build(root) {
    const stage = document.createElement("div");
    stage.className = "stage";
    const id = ++count;
    stage.innerHTML = `
      <div class="pair">
        <figure><div class="canvas-wrap original" role="img" aria-label="The original grey"></div>
          <figcaption>Original</figcaption></figure>
        <figure><div class="canvas-wrap"><canvas role="img" aria-label="The same grey using only black and white"></canvas></div>
          <figcaption>${this.config.caption}</figcaption></figure>
      </div>
      <div class="canvas-actions"><button type="button" class="animate">Animate!</button></div>
      <div class="controls"></div>
      <div class="readout">
        <div class="swatch-wrap"><div class="swatch" data-swatch="in"></div><span>Original</span></div>
        <div class="swatch-wrap"><div class="swatch" data-swatch="out"></div><span>From afar</span></div>
        <dl>
          <dt>Light in the original</dt><dd data-out="in"></dd>
          <dt>Light after rounding</dt><dd data-out="out"></dd>
          <dt>Mistake</dt><dd data-out="error"></dd>
        </dl>
        <div class="actions"><button type="button" class="reset">Reset</button></div>
      </div>
      <svg width="0" height="0" aria-hidden="true" class="filters"><filter id="squint-${id}" x="-5%" y="-5%"
        width="110%" height="110%" color-interpolation-filters="linearRGB"><feGaussianBlur stdDeviation="9"/></filter></svg>`;
    root.append(stage);
    const $ = s => stage.querySelector(s);
    this.filter = `url(#squint-${id})`;
    this.original = $(".original");
    this.canvas = $("canvas");
    this.ctx = this.canvas.getContext("2d");
    this.small = document.createElement("canvas");
    this.swatches = { in: $("[data-swatch=in]"), out: $("[data-swatch=out]") };
    this.out = { in: $("[data-out=in]"), out: $("[data-out=out]"), error: $("[data-out=error]") };
    this.controls = this.config.controls.map(name => {
      const d = CONTROLS[name];
      return ui[d.kind]($(".controls"), this.state, d, () => { this.stop(); this.schedule(); });
    });
    this.animateButton = $(".animate");
    this.animateButton.addEventListener("click", () => (this.playing ? this.stop() : this.play()));
    $(".reset").addEventListener("click", () => {
      this.stop();
      Object.assign(this.state, this.initial);
      this.sync();
    });
    if (this.config.newNoise) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "New noise";
      b.addEventListener("click", () => { this.noise = noiseField(++seed); this.schedule(); });
      $(".canvas-actions").append(b);
    }
  }

  sync() {
    this.controls.forEach(c => c.sync());
    this.schedule();
  }

  // --- Animate! -------------------------------------------------------------
  // Slow enough that section 1, where the whole square flips between black and
  // white, changes only every several seconds (never a flash).

  play() {
    this.playing = true;
    this.animateButton.textContent = "Stop";
    const start = performance.now();
    const phase = Math.asin(Math.max(-1, Math.min(1, (this.state.grey - 0.5) / 0.4)));
    const step = now => {
      if (!this.playing) return;
      this.state.grey = 0.5 + 0.4 * wave((now - start) / 1000, 14, phase);
      this.controls.forEach(c => c.sync());
      if (this.visible) this.draw();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  stop() {
    this.playing = false;
    this.animateButton.textContent = "Animate!";
  }

  // --- drawing --------------------------------------------------------------

  schedule() {
    this.frame ??= requestAnimationFrame(() => { this.frame = null; this.draw(); });
  }

  draw() {
    const { grey, noise, zoom, blur } = this.state;
    const { canvas, ctx, small } = this;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }

    // Whole device pixels per dot, so no dot is ever blurred by resizing.
    const cell = Math.max(1, Math.round(DOT * zoom * dpr));
    const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell);
    if (this.bits?.length !== cols * rows) this.bits = new Uint8Array(cols * rows);
    const share = roundWithNoise(grey, noise, this.noise, cols, rows, this.bits);
    small.width = cols;
    small.height = rows;
    const sctx = small.getContext("2d");
    const img = sctx.createImageData(cols, rows);
    const px = new Uint32Array(img.data.buffer);
    for (let i = 0; i < px.length; i++) px[i] = this.bits[i] ? 0xffffffff : 0xff000000;
    sctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, cols * cell, rows * cell);
    canvas.style.filter = blur ? this.filter : "none";
    canvas.parentElement.style.background = greyCss(share);  // blurred edges fade into this

    this.original.style.background = greyCss(grey);
    this.swatches.in.style.background = greyCss(grey);
    this.swatches.out.style.background = greyCss(share);
    this.out.in.textContent = `${(grey * 100).toFixed(1)}%`;
    this.out.out.textContent = `${(share * 100).toFixed(1)}%`;
    const e = +((share - grey) * 100).toFixed(1);
    this.out.error.textContent = e === 0 ? "none" : `${Math.abs(e).toFixed(1)} points too ${e > 0 ? "light" : "dark"}`;
  }
}
