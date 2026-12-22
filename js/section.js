// Sections 1 and 2: one flat grey beside its black-or-white version.
//
// State: grey (amount of light, 0–1), noise (0–1.5; 1 spans black to white),
// zoom (1 is close up, smaller is further away), blur (Squint).

import { Demo, fit, paint, percent } from "./demo.js";
import { greyCss, noiseField, roundWithNoise } from "./dither.js";
import { wave } from "./drift.js";

const DOT = 8;  // CSS pixels per dot, close up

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

let seed = 1;

export class GreySection extends Demo {
  constructor(root, config) {
    super(root, { ...config, state: { noise: 0, zoom: 1, blur: false, ...config.state } });
  }

  build(stage) {
    stage.innerHTML = `
      <div class="pair">
        <figure><div class="canvas-wrap original" role="img" aria-label="The original grey"></div>
          <figcaption>Original</figcaption></figure>
        <figure><div class="canvas-wrap"><canvas role="img" aria-label="The same grey using only black and white"></canvas></div>
          <figcaption>${this.config.caption}</figcaption></figure>
      </div>
      <div class="canvas-actions"></div>
      <div class="controls"></div>
      <div class="readout">
        <div class="swatch-wrap"><div class="swatch" data-swatch="in"></div><span>Original</span></div>
        <div class="swatch-wrap"><div class="swatch" data-swatch="out"></div><span>From afar</span></div>
        <dl>
          <dt>Light in the original</dt><dd data-out="in"></dd>
          <dt>Light after rounding</dt><dd data-out="out"></dd>
          <dt>Mistake</dt><dd data-out="error"></dd>
        </dl>
        <div class="actions"></div>
      </div>`;
    this.noise = noiseField(seed);
    this.canvas = this.$("canvas");
    this.buildControls(this.config.controls.map(name => CONTROLS[name]));
    this.buildButtons();
    if (this.config.newNoise) {
      this.button(this.$(".canvas-actions"), "New noise", () => {
        this.noise = noiseField(++seed);
        this.schedule();
      });
    }
    this.buildSquint(9);
  }

  watched() { return this.canvas; }

  // Slow enough that section 1, where the whole square flips between black and
  // white, changes only every several seconds (never a flash).
  animate(t, from) {
    const phase = Math.asin(Math.max(-1, Math.min(1, (from.grey - 0.5) / 0.4)));
    this.state.grey = 0.5 + 0.4 * wave(t, 14, phase);
  }

  draw() {
    const { grey, noise, zoom, blur } = this.state;
    const { canvas } = this;
    const size = fit(canvas, DOT * zoom);
    const n = size.cols * size.rows;
    if (this.bits?.length !== n) this.bits = new Uint8Array(n);
    const share = roundWithNoise(grey, noise, this.noise, size.cols, size.rows, this.bits);
    paint(canvas, size, i => this.bits[i] * 255);
    canvas.style.filter = blur ? this.squint : "none";
    canvas.parentElement.style.background = greyCss(share);  // blurred edges fade into this

    this.$(".original").style.background = greyCss(grey);
    this.$("[data-swatch=in]").style.background = greyCss(grey);
    this.$("[data-swatch=out]").style.background = greyCss(share);
    this.$("[data-out=in]").textContent = `${(grey * 100).toFixed(1)}%`;
    this.$("[data-out=out]").textContent = `${(share * 100).toFixed(1)}%`;
    const e = +((share - grey) * 100).toFixed(1);
    this.$("[data-out=error]").textContent =
      e === 0 ? "none" : `${Math.abs(e).toFixed(1)} points too ${e > 0 ? "light" : "dark"}`;
  }
}
