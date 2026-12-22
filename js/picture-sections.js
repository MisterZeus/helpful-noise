// Section 3 (a gradient) and section 4 (a picture), rounded to a few shades.
//
// State: count (number of shades), noise (0–1; 1 is as wide as the gap between
// neighbouring shades), dot (CSS pixels per dot), blur (Squint). Section 4 adds
// picture, against (what's left of the divider) and split (where it is, 0–1).

import { Demo, fit, paint, percent, points } from "./demo.js";
import { PX } from "./controls.js";
import { greyCss, lightToSrgb, mistakeFromAfar, noiseField, roundPicture, shades } from "./dither.js";
import { PICTURES, loadPicture, readImage, toDots } from "./pictures.js";
import { wave } from "./drift.js";

const COUNT = { kind: "range", key: "count", label: "Shades", min: 2, max: 16, format: v => `${v}` };
const NOISE = { kind: "range", key: "noise", label: "Noise", min: 0, max: 1, step: 0.01, format: percent };
const DOT = { kind: "range", key: "dot", label: "Dot size", min: 0.5, max: 8, step: 0.5, format: v => `${v} ${PX}` };
const BLUR = { kind: "toggle", key: "blur", label: "Squint (blur)" };

const READOUT = `
  <div class="readout">
    <dl>
      <dt class="wide"><abbr title="The average difference in light from the original, once your eye blends each patch of 12 by 12 dots together. 100 points is the gap from black to white">Mistake from afar</abbr></dt>
      <dt>Plain rounding</dt><dd data-out="plain"></dd>
      <dt>With noise</dt><dd data-out="noisy"></dd>
    </dl>
    <div class="actions"></div>
  </div>`;

const average = a => a.reduce((s, v) => s + v, 0) / a.length;

export class RampSection extends Demo {
  build(stage) {
    const strip = (name, caption, label) => `
      <figure><div class="canvas-wrap"><canvas data-strip="${name}" role="img" aria-label="${label}"></canvas></div>
        <figcaption>${caption}</figcaption></figure>`;
    stage.innerHTML = `
      <div class="strips">
        ${strip("original", "Original", "A smooth gradient from black to white")}
        ${strip("plain", "Rounded", "The gradient rounded to a few shades, showing hard-edged bands")}
        ${strip("noisy", "Noise, then rounding", "The gradient with noise added before rounding, looking smooth from afar")}
      </div>
      <div class="canvas-actions"></div>
      <div class="controls"></div>${READOUT}`;
    this.noise = noiseField(2);
    this.strips = ["original", "plain", "noisy"].map(n => this.$(`[data-strip=${n}]`));
    this.buildControls([COUNT, NOISE, DOT, BLUR]);
    this.buildButtons();
    this.buildSquint(6);
  }

  watched() { return this.strips[2]; }

  // The noise swells from nothing to full and back, so the bands melt.
  animate(t) { this.state.noise = 0.5 - 0.5 * wave(t, 10, Math.PI / 2); }

  draw() {
    const { count, noise, dot, blur } = this.state;
    const [original, plain, noisy] = this.strips;

    // Even steps to the eye, from black to white, one screen pixel at a time.
    const fine = fit(original, 0);
    paint(original, fine, i => Math.round((255 * (i % fine.cols)) / Math.max(1, fine.cols - 1)));

    const size = fit(plain, dot);
    fit(noisy, dot);
    const { cols, rows } = size;
    const light = new Float32Array(cols * rows);
    for (let i = 0; i < light.length; i++) {
      const s = (i % cols) / Math.max(1, cols - 1);
      light[i] = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }
    const palette = shades(count);
    const a = roundPicture(light, cols, rows, palette, 0, this.noise);
    const b = roundPicture(light, cols, rows, palette, noise, this.noise);
    paint(plain, size, i => a[i]);
    paint(noisy, size, i => b[i]);
    for (const c of [plain, noisy]) {
      c.style.filter = blur ? this.squint : "none";
      c.parentElement.style.background = greyCss(0.21);
    }
    this.$("[data-out=plain]").textContent = points(mistakeFromAfar(light, a, cols, rows));
    this.$("[data-out=noisy]").textContent = points(mistakeFromAfar(light, b, cols, rows));
  }
}

export class PictureSection extends Demo {
  build(stage) {
    stage.innerHTML = `
      <figure class="compare">
        <div class="canvas-wrap"><canvas role="img"></canvas><div class="divider" aria-hidden="true"></div></div>
        <figcaption><span data-side="left"></span><span>Noise, then rounding</span></figcaption>
      </figure>
      <p class="credit"></p>
      <div class="canvas-actions"></div>
      <div class="controls"></div>${READOUT}`;
    this.noise = noiseField(3);
    this.canvas = this.$("canvas");
    this.buildControls([
      { kind: "select", key: "picture", label: "Picture", options: Object.entries(PICTURES).map(([k, p]) => [k, p.label]) },
      { kind: "select", key: "against", label: "Compare with", options: [["plain", "Plain rounding"], ["original", "Original"]] },
      { kind: "range", key: "split", label: "Divider", min: 0, max: 1, step: 0.01, format: percent },
      COUNT, NOISE, DOT, BLUR,
    ]);
    this.buildButtons();
    this.buildUpload();
    this.buildSquint(5);
    this.buildDrag();
    this.load();
  }

  watched() { return this.canvas; }

  // --- the reader's own photo ------------------------------------------------

  buildUpload() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.hidden = true;
    this.stage.append(input);
    const row = this.$(".canvas-actions");
    this.button(row, "Use your own photo", () => input.click());
    const note = document.createElement("p");
    note.className = "upload-note";
    note.setAttribute("role", "status");
    const usual = "Your photo stays on this device. It is never uploaded.";
    note.textContent = usual;
    row.after(note);
    input.addEventListener("change", async () => {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      try {
        this.own = await readImage(file);
        note.textContent = usual;
      } catch {
        note.textContent = "That file couldn't be opened as a picture. Try a JPEG or PNG.";
        return;
      }
      const menu = this.controls[0].input;
      if (![...menu.options].some(o => o.value === "own")) menu.add(new Option("Your photo", "own"));
      this.stop();
      this.state.picture = "own";
      this.sync();
      this.load();
    });
  }

  async load() {
    const name = this.state.picture;
    const info = PICTURES[name];
    const credit = this.$(".credit");
    credit.textContent = "";
    if (info?.page) {
      const a = document.createElement("a");
      a.href = info.page;
      a.textContent = info.credit;
      credit.append("Photo: ", a, " (public domain, cropped)");
    }
    this.canvas.setAttribute("aria-label",
      `${info?.alt ?? "Your photo"}, using only a few shades, with and without noise`);
    try {
      const picture = name === "own" ? this.own : await loadPicture(name);
      if (this.state.picture !== name) return;  // another was chosen meanwhile
      this.picture = picture;
      this.dots = null;
      this.schedule();
    } catch {
      credit.textContent = "This photo couldn't be loaded. Choose another picture, or pick it again to retry.";
    }
  }

  changed(key) {
    if (key === "picture" || key === undefined) this.load();
    this.schedule();
  }

  // --- the divider -----------------------------------------------------------

  buildDrag() {
    const wrap = this.canvas.parentElement;
    const move = e => {
      const r = wrap.getBoundingClientRect();
      this.state.split = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      this.stop();
      this.sync();
      this.schedule();
    };
    wrap.addEventListener("pointerdown", e => {
      if (e.button) return;
      wrap.setPointerCapture(e.pointerId);
      move(e);
    });
    wrap.addEventListener("pointermove", e => { if (wrap.hasPointerCapture(e.pointerId)) move(e); });
  }

  animate(t, from) {
    const phase = Math.asin(Math.max(-1, Math.min(1, (from.split - 0.5) / 0.45)));
    this.state.split = 0.5 + 0.45 * wave(t, 9, phase);
  }

  // --- drawing ---------------------------------------------------------------

  draw() {
    const { count, noise, dot, blur, split, against } = this.state;
    const { canvas } = this;
    this.$(".divider").style.left = `${split * 100}%`;
    this.$("[data-side=left]").textContent = against === "plain" ? "Plain rounding" : "Original";
    const size = fit(canvas, dot);
    if (!this.picture) return;
    const { cols, rows } = size;

    // Moving the divider changes nothing else, so only redo the rounding when
    // the picture, dots, shades or noise change.
    const key = [cols, rows, count, noise].join();
    if (!this.dots || this.dots.cols !== cols || this.dots.rows !== rows) {
      const light = toDots(this.picture, cols, rows);
      this.dots = { cols, rows, light, shown: Uint8Array.from(light, lightToSrgb), mean: average(light) };
    }
    const d = this.dots;
    if (d.key !== key) {
      d.key = key;
      const palette = shades(count);
      d.plain = roundPicture(d.light, cols, rows, palette, 0, this.noise);
      d.noisy = roundPicture(d.light, cols, rows, palette, noise, this.noise);
      this.$("[data-out=plain]").textContent = points(mistakeFromAfar(d.light, d.plain, cols, rows));
      this.$("[data-out=noisy]").textContent = points(mistakeFromAfar(d.light, d.noisy, cols, rows));
    }
    const left = against === "plain" ? d.plain : d.shown;
    paint(canvas, size, i => left[i]);
    paint(canvas, size, i => d.noisy[i], split);
    canvas.style.filter = blur ? this.squint : "none";
    canvas.parentElement.style.background = greyCss(d.mean);
  }
}
