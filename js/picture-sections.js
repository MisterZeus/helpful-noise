// Section 3's gradient, and the picture with a divider used by sections 4 to 7
// (and extended by sections 8 to 10).
//
// State: count (number of shades), noise (0–1; 1 is as wide as the gap between
// neighbouring shades), dot (CSS pixels per dot), blur (Squint). Pictures add
// picture, left and right (names from methods.js, for each side of the divider)
// and split (where the divider is, 0–1).

import { Demo, fit, paint, percent, points } from "./demo.js";
import { PX } from "./controls.js";
import { greyCss, mistakeFromAfar, plainNoise, roundPicture, shades } from "./dither.js";
import { applyMethod, menu, METHODS } from "./methods.js";
import { forgetOwnPhoto, loadPicture, onOwnPhoto, PICTURES, setOwnPhoto, toDots } from "./pictures.js";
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

/** The same for a picture, naming whichever two methods are compared. */
const COMPARE_READOUT = READOUT.replace("<dt>Plain rounding</dt>", `<dt data-name="left"></dt>`)
  .replace("<dt>With noise</dt>", `<dt data-name="right"></dt>`)
  .replace(`data-out="plain"`, `data-out="left"`).replace(`data-out="noisy"`, `data-out="right"`);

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
    this.strips = ["original", "plain", "noisy"].map(n => this.$(`[data-strip=${n}]`));
    this.buildControls([COUNT, NOISE, DOT, BLUR]);
    this.buildButtons();
    this.buildPlaygroundButton();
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
    const a = roundPicture(light, cols, rows, palette, 0, plainNoise());
    const b = roundPicture(light, cols, rows, palette, noise, plainNoise());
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
        <figcaption><span data-name="left"></span><span data-name="right"></span></figcaption>
      </figure>
      <p class="credit"></p>
      <div class="canvas-actions"></div>
      <div class="controls"></div>${COMPARE_READOUT}`;
    this.canvas = this.$("canvas");
    this.buildControls(this.controlList());
    this.buildButtons();
    this.buildPlaygroundButton();
    this.buildUpload();
    this.buildSquint(5);
    this.buildDrag();
    // A photo opened in one section can be chosen in the others too.
    onOwnPhoto(here => {
      const menu = this.controls[0].input;
      const option = [...menu.options].find(o => o.value === "own");
      if (here && !option) menu.add(new Option("Your photo", "own"));
      if (!here) option?.remove();
      this.forget.hidden = !here;
      if (this.state.picture !== "own") return;
      if (!here) {
        this.state.picture = this.initial.picture;
        this.sync();
      }
      this.load();
    });
    this.load();
  }

  /** The controls, in order. Sections 8 to 10 swap some of these. */
  controlList() {
    const { noise } = this.config;
    return [...this.basicControls(), COUNT, ...(noise ? [NOISE] : []), DOT, BLUR];
  }

  methodMenu() { return menu(this.config.methods); }

  basicControls() {
    const options = this.methodMenu();
    return [
      { kind: "select", key: "picture", label: "Picture", options: Object.entries(PICTURES).map(([k, p]) => [k, p.label]) },
      { kind: "select", key: "left", label: "Left method", options },
      { kind: "select", key: "right", label: "Right method", options },
      { kind: "range", key: "split", label: "Divider", min: 0, max: 1, step: 0.01, format: percent },
    ];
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
    const usual = "Your photo is never uploaded. This device keeps it for 24 hours.";
    note.textContent = usual;
    this.forget = this.button(row, "Forget my photo", () => {
      forgetOwnPhoto();
      note.textContent = "Your photo has been removed from this device's storage.";
    });
    this.forget.hidden = true;
    row.after(note);
    input.addEventListener("change", async () => {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      try {
        const kept = await setOwnPhoto(file);
        note.textContent = kept ? usual
          : "Your photo is never uploaded. This browser wouldn't store it, so it's gone when you close the page.";
      } catch {
        note.textContent = "That file couldn't be opened as a picture. Try a JPEG or PNG.";
        return;
      }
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
      `${info?.alt ?? "Your photo"}, using only a few shades, in two ways side by side`);
    if (!this.near) return;  // arrive() fetches it once the reader is close
    try {
      const picture = await loadPicture(name);
      if (this.state.picture !== name) return;  // another was chosen meanwhile
      this.picture = picture;
      this.dots = null;
      this.schedule();
    } catch {
      credit.textContent = "This photo couldn't be loaded. Choose another picture, or pick it again to retry.";
    }
  }

  arrive() { this.load(); }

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
      this.touched();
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

  // A subclass can change how a picture is made ready, rounded, measured or
  // painted by overriding the four methods below.

  prepare(cols, rows) {
    const light = toDots(this.picture, cols, rows);
    return { cols, rows, light, mean: average(light) };
  }

  apply(name, d) { return applyMethod(name, d.light, d.cols, d.rows, this.state); }

  /** Anything besides the method that changes what apply() gives for a side. */
  settings() { return [this.state.count, this.state.noise]; }

  report(side, shown, d) {
    this.$(`[data-out=${side}]`).textContent = points(mistakeFromAfar(d.light, shown, d.cols, d.rows));
  }

  put(shown, size, clipX) { paint(this.canvas, size, i => shown[i], clipX); }

  names() { return METHODS; }
  nameFor(side, name) { return this.names()[name]; }

  /** Place the divider and name what's on each side of it. */
  label() {
    const { split, left, right } = this.state;
    this.$(".divider").style.left = `${split * 100}%`;
    for (const [side, name] of [["left", left], ["right", right]]) {
      this.stage.querySelectorAll(`[data-name=${side}]`).forEach(e => (e.textContent = this.nameFor(side, name)));
    }
  }

  /** The picture as dots, kept until its size or the picture changes. */
  ready({ cols, rows }) {
    if (!this.dots || this.dots.cols !== cols || this.dots.rows !== rows) this.dots = this.prepare(cols, rows);
    return this.dots;
  }

  finish(d) {
    this.canvas.style.filter = this.state.blur ? this.squint : "none";
    this.canvas.parentElement.style.background = greyCss(d.mean);
  }

  draw() {
    const { dot, split, left, right } = this.state;
    this.label();
    const size = fit(this.canvas, dot);
    if (!this.picture) return;
    const d = this.ready(size);

    // Moving the divider changes neither side, so only redo a side when its
    // picture, dots, method or settings change.
    for (const [side, name] of [["left", left], ["right", right]]) {
      const key = [name, ...this.settings(side)].join();
      if (d[side]?.key === key) continue;
      const shown = this.apply(name, d, side);
      d[side] = { key, shown };
      this.report(side, shown, d);
    }
    this.put(d.left.shown, size, 0);
    this.put(d.right.shown, size, split);
    this.finish(d);
  }
}
