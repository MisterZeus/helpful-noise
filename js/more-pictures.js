// Sections 8 to 10: a few colours, dither over time, and JPEG. The pictures
// here all build on the one with a divider in picture-sections.js.

import { PX } from "./controls.js";
import { Demo, fit, paint, paintPixels, percent, points } from "./demo.js";
import { greyCss, KERNELS, lightToSrgb, plainNoise, shades, SRGB_TO_LIGHT } from "./dither.js";
import { applyMethod, METHODS } from "./methods.js";
import {
  colourMistake, diffuseColours, MIXINGS, PALETTES, patternColours, pick, roundColours,
} from "./palettes.js";
import { TILES } from "./patterns.js";
import { PictureSection } from "./picture-sections.js";
import { inColour, toDots } from "./pictures.js";

const SIZE = (min, max) => ({
  kind: "range", key: "dot", label: "Dot size", min, max, step: 0.5, format: v => `${v} ${PX}`,
});
const SQUINT = { kind: "toggle", key: "blur", label: "Squint (blur)" };
const pack = ([r, g, b]) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;

// --- section 8: a few colours ------------------------------------------------

export class PaletteSection extends PictureSection {
  build(stage) {
    super.build(stage);
    this.swatches = document.createElement("div");
    this.swatches.className = "palette";
    this.swatches.setAttribute("role", "img");
    this.$(".compare").after(this.swatches);
  }

  controlList() {
    const [picture, left, right, divider] = this.basicControls();
    const mixing = (key, label) => ({ kind: "select", key, label, options: Object.entries(MIXINGS) });
    return [
      picture, left, mixing("leftMix", "Left mixing"), right, mixing("rightMix", "Right mixing"), divider,
      { kind: "select", key: "palette", label: "Colours", options: Object.entries(PALETTES).map(([k, p]) => [k, p.label]) },
      { kind: "range", key: "count", label: "How many", min: 2, max: 32, format: v => `${v}` },
      SIZE(1, 8), SQUINT,
    ];
  }

  prepare(cols, rows) {
    const [r, g, b] = inColour(this.picture);
    const { w, h } = this.picture;
    const planes = [r, g, b].map(light => toDots({ light, w, h }, cols, rows));
    const mean = planes.map(p => p.reduce((s, v) => s + v, 0) / p.length);
    return { cols, rows, planes, mean };
  }

  settings(side) { return [this.state[`${side}Mix`], this.state.palette, PALETTES[this.state.palette]?.colours ? 0 : this.state.count]; }

  /** The colours in use. Picking them takes a moment, so keep the answer. */
  colours(d) {
    const { palette, count } = this.state;
    if (PALETTES[palette].colours) return PALETTES[palette].colours;
    // Pick from the whole picture, not the dots, so every screen gets the same.
    const key = [palette, count].join();
    d.picked ??= {};
    return (d.picked[key] ??= pick(palette, inColour(this.picture), count));
  }

  apply(name, d, side) {
    if (name === "original") return null;
    const colours = this.colours(d), { noise = 1 } = this.state;
    const index = name === "plain" ? roundColours(d.planes, colours)
      : KERNELS[name] ? diffuseColours(d.planes, d.cols, d.rows, colours, KERNELS[name], noise)
        : patternColours(d.planes, d.cols, colours, TILES[name] ?? plainNoise(), noise, this.state[`${side}Mix`]);
    return { index, colours, pixels: colours.map(pack) };
  }

  report(side, shown, d) {
    this.$(`[data-out=${side}]`).textContent =
      points(shown ? colourMistake(d.planes, shown.index, shown.colours, d.cols, d.rows) : 0);
  }

  put(shown, size, clipX) {
    const [r, g, b] = this.dots.planes;
    paintPixels(this.canvas, size, shown ? i => shown.pixels[shown.index[i]]
      : i => pack([lightToSrgb(r[i]), lightToSrgb(g[i]), lightToSrgb(b[i])]), clipX);
  }

  finish(d) {
    this.canvas.style.filter = this.state.blur ? this.squint : "none";
    this.canvas.parentElement.style.background = `rgb(${d.mean.map(lightToSrgb).join()})`;
    this.showColours(this.colours(d));
  }

  mixes(side) {
    const name = this.state[side];
    return this.state.palette in PALETTES && name !== "original" && name !== "plain" && !(name in KERNELS);
  }

  /** Say which mixing is in use, unless it's the usual one on both sides. */
  nameFor(side, name) {
    const usual = ["left", "right"].every(s => !this.mixes(s) || this.state[`${s}Mix`] === "careful");
    const mixing = usual || !this.mixes(side) ? "" : `, ${MIXINGS[this.state[`${side}Mix`]].toLowerCase()}`;
    return super.nameFor(side, name) + mixing;
  }

  showColours(colours) {
    // Mixing only matters to the methods that use a pattern or noise, in colour.
    for (const side of ["left", "right"]) this.controlFor[`${side}Mix`].input.disabled = !this.mixes(side);
    this.controlFor.count.input.disabled = !!PALETTES[this.state.palette]?.colours;
    this.swatches.setAttribute("aria-label", `The ${colours.length} colours used`);
    this.swatches.replaceChildren(...colours.map(c => {
      const s = document.createElement("i");
      s.style.background = `rgb(${c.join()})`;
      return s;
    }));
  }
}

// --- section 9: dither over time ---------------------------------------------
// Flicker safety: the flashing light is far smaller than the area that WCAG
// 2.3.1 limits, and in the picture neighbouring dots (3 px at most) change at
// different moments, so no area flashes as a whole. Both start stopped.

const AHEAD = 16;   // how many ticks the strip shows either side of now
const PAST = 100;   // how many ticks, up to now, the share of time covers

export class LampDemo extends Demo {
  build(stage) {
    stage.innerHTML = `
      <div class="lamps">
        <figure><div class="lamp" data-lamp="blink" role="img" aria-label="A light that is only ever fully on or fully off"></div>
          <figcaption>On or off</figcaption></figure>
        <figure><div class="lamp" data-lamp="steady" role="img" aria-label="A steady light of the same average brightness"></div>
          <figcaption>What fast switching looks like</figcaption></figure>
      </div>
      <div class="ticks" aria-hidden="true"></div>
      <div class="canvas-actions"></div>
      <div class="controls"></div>
      <div class="readout"><dl>
        <dt>Light wanted</dt><dd data-out="want"></dd>
        <dt>Share of time on</dt><dd data-out="got"></dd>
      </dl><div class="actions"></div></div>`;
    this.ticks = this.$(".ticks");
    // The middle cell is now: what's to come is on its right, the past on its left.
    this.ticks.append(...Array.from({ length: 2 * AHEAD + 1 }, () => document.createElement("i")));
    this.ticks.children[AHEAD].dataset.now = "";
    this.buildControls([
      { kind: "range", key: "grey", label: "Light", min: 0, max: 1, step: 0.01, format: percent },
      {
        kind: "range", key: "speed", label: "Speed", min: 1, max: 60,
        format: v => `${v}<abbr title="Times per second the light may switch. Your screen may not manage the fastest">/s</abbr>`,
      },
    ]);
    this.buildButtons();
    this.changed("grey");
  }

  get playLabel() { return "Play"; }
  get flashes() { return true; }
  watched() { return this.$(".lamps"); }
  touched() {}  // sliders don't stop it

  // Show the plan for this brightness straight away, even while stopped.
  changed(key) {
    if (key !== "speed") {
      this.debt = 0;
      this.plan = [];
      for (let i = 0; i < PAST + AHEAD; i++) this.tick();
    }
    this.schedule();
  }

  // Section 6's error diffusion, along time: save up the light owed, and
  // switch on whenever there's enough for one full tick. The plan runs AHEAD
  // ticks into the future, so each new tick joins at the far end.
  tick() {
    this.debt += this.state.grey;
    const on = this.debt >= 1 - 1e-9;
    if (on) this.debt -= 1;
    this.plan.push(on ? 1 : 0);
    if (this.plan.length > PAST + AHEAD) this.plan.shift();
  }

  play() {
    this.playing = true;
    this.animateButton.textContent = "Stop";
    let last = performance.now();
    const step = now => {
      if (!this.playing) return;
      const gap = 1000 / this.state.speed;
      if (now - last > 500 + gap) last = now - gap;  // back from another tab
      if (this.visible && now - last >= gap - 2) {
        while (now - last >= gap - 2) { this.tick(); last += gap; }
        this.draw();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  draw() {
    const past = this.plan.slice(0, PAST);  // up to and including now
    const shown = this.plan.slice(-(2 * AHEAD + 1));
    [...this.ticks.children].forEach((t, i) => (t.className = shown[i] ? "on" : ""));
    this.$("[data-lamp=blink]").style.background = greyCss(past.at(-1));
    this.$("[data-lamp=steady]").style.background = greyCss(this.state.grey);
    this.$("[data-out=want]").textContent = percent(this.state.grey);
    this.$("[data-out=got]").textContent = percent(past.reduce((s, v) => s + v, 0) / PAST);
  }
}

const GOLDEN = (Math.sqrt(5) - 1) / 2;
const TIME_NAMES = { ...METHODS, frames: "Changing frames", average: "All frames, averaged" };

export class TimeSection extends PictureSection {
  names() { return TIME_NAMES; }
  get playLabel() { return "Play"; }
  get flashes() { return true; }
  touched() {}  // the divider and sliders don't stop it

  build(stage) {
    super.build(stage);
    this.$(".readout dl").innerHTML = `
      <dt>Frames so far</dt><dd data-out="frames"></dd>
      <dt class="wide"><abbr title="How far each dot's light is from the original, on average. 100 points is the gap from black to white">Mistake per dot</abbr></dt>
      <dt>In one frame</dt><dd data-out="one"></dd>
      <dt>All frames, averaged</dt><dd data-out="all"></dd>`;
  }

  methodMenu() {
    return [["frames", TIME_NAMES.frames], ["average", TIME_NAMES.average], ...super.methodMenu()];
  }

  controlList() {
    return [
      ...this.basicControls(),
      { kind: "range", key: "count", label: "Shades", min: 2, max: 8, format: v => `${v}` },
      {
        kind: "range", key: "speed", label: "Speed", min: 1, max: 60,
        format: v => `${v}<abbr title="Frames per second. Your screen may not manage the fastest">/s</abbr>`,
      },
      SIZE(1, 3), SQUINT,
    ];
  }

  prepare(cols, rows) {
    const d = super.prepare(cols, rows);
    this.begin(d);
    return d;
  }

  /** Start counting frames again: after a new picture, size or shades. */
  begin(d) {
    const levels = Array.from(shades(this.state.count), s => SRGB_TO_LIGHT[s]);
    const n = d.light.length, tile = TILES.blue, size = Math.sqrt(tile.length);
    d.count = this.state.count;
    d.palette = shades(d.count);
    d.levels = levels;
    d.below = new Uint8Array(n);      // the shade just under each dot
    d.between = new Float32Array(n);  // how far it is towards the next one
    d.when = new Float32Array(n);     // each dot's own starting threshold
    d.sum = new Float32Array(n);      // light shown so far
    d.shown = new Uint8Array(n);
    d.frames = 0;
    for (let i = 0; i < n; i++) {
      let k = 0;
      while (k < levels.length - 2 && d.light[i] >= levels[k + 1]) k++;
      d.below[i] = k;
      d.between[i] = (d.light[i] - levels[k]) / (levels[k + 1] - levels[k]);
      const x = i % d.cols, y = (i - x) / d.cols;
      d.when[i] = tile[(y % size) * size + (x % size)];
    }
    this.next(d);
  }

  // Each frame moves every threshold on by the golden ratio, which spreads any
  // run of frames evenly. So each dot gets its fair share of light over time.
  next(d) {
    const move = (d.frames * GOLDEN) % 1;
    for (let i = 0; i < d.shown.length; i++) {
      let t = d.when[i] + move;
      if (t >= 1) t -= 1;
      const k = d.below[i] + (d.between[i] + t >= 1 ? 1 : 0);
      d.shown[i] = d.palette[k];
      d.sum[i] += d.levels[k];
    }
    d.frames++;
  }

  play() {
    this.playing = true;
    this.animateButton.textContent = "Stop";
    let last = 0;
    const step = now => {
      if (!this.playing) return;
      if (this.visible && this.dots && now - last >= 1000 / this.state.speed - 2) {
        last = now;
        this.next(this.dots);
        this.draw();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** One side's shade for each dot: moving, averaged, or a still method. */
  shadesOf(side, d) {
    const name = this.state[side];
    if (name === "frames") return i => d.shown[i];
    if (name === "average") return i => lightToSrgb(d.sum[i] / d.frames);
    const key = [name, d.count].join();
    if (d[side]?.key !== key) d[side] = { key, shown: this.apply(name, d) };
    const { shown } = d[side];
    return i => shown[i];
  }

  draw() {
    const { dot, split } = this.state;
    this.label();
    const size = fit(this.canvas, dot);
    if (!this.picture) return;
    const d = this.ready(size);
    if (d.count !== this.state.count) this.begin(d);
    paint(this.canvas, size, this.shadesOf("left", d));
    paint(this.canvas, size, this.shadesOf("right", d), split);
    this.finish(d);

    this.$("[data-out=frames]").textContent = d.frames;
    if (d.frames < 10 || d.frames % 10 === 0) {
      let one = 0, all = 0;
      for (let i = 0; i < d.light.length; i++) {
        one += Math.abs(SRGB_TO_LIGHT[d.shown[i]] - d.light[i]);
        all += Math.abs(d.sum[i] / d.frames - d.light[i]);
      }
      this.$("[data-out=one]").textContent = points(one / d.light.length);
      this.$("[data-out=all]").textContent = points(all / d.light.length);
    }
  }
}

// --- section 10: saved as a JPEG ---------------------------------------------

// toDataURL rather than toBlob: some browsers put toBlob off until they're idle,
// which made the sliders lag. These pictures are small enough to save at once.
function encode(canvas, quality) {
  const url = canvas.toDataURL("image/jpeg", quality / 100);
  if (!url.startsWith("data:image/jpeg")) throw new Error("This browser can't save a JPEG");
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), c => c.charCodeAt(0));
  return new Blob([bytes], { type: "image/jpeg" });
}

export class JpegSection extends PictureSection {
  build(stage) {
    super.build(stage);
    this.$(".readout dt.wide").textContent = "File size as a JPEG";
  }

  controlList() {
    return [
      ...this.basicControls(),
      { kind: "range", key: "count", label: "Shades", min: 2, max: 16, format: v => `${v}` },
      { kind: "range", key: "quality", label: "Quality", min: 1, max: 95, format: v => `${v}` },
      { kind: "toggle", key: "match", label: "Same file size" },
      SIZE(1, 4),
    ];
  }

  settings() { return [this.state.count, this.state.quality, this.state.match]; }

  /** The rounded picture, one image pixel per dot, ready to save. */
  source(name, d) {
    const canvas = document.createElement("canvas");
    canvas.width = d.cols;
    canvas.height = d.rows;
    const shown = applyMethod(name, d.light, d.cols, d.rows, this.state);
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(d.cols, d.rows);
    const px = new Uint32Array(img.data.buffer);
    for (let i = 0; i < px.length; i++) px[i] = 0xff000000 | (shown[i] * 0x010101);
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  /** The best quality that gives a file no bigger than `limit`. */
  squeeze(canvas, limit) {
    let low = 1, high = 95, best = null;
    while (low <= high) {
      const quality = (low + high) >> 1;
      const blob = encode(canvas, quality);
      if (blob.size <= limit) { best = { blob, quality }; low = quality + 1; } else high = quality - 1;
    }
    return best ?? { blob: encode(canvas, 1), quality: 1, over: true };
  }

  async save(d) {
    const { quality, match } = this.state;
    const left = { blob: encode(this.source(this.state.left, d), quality), quality };
    const from = this.source(this.state.right, d);
    const right = match ? this.squeeze(from, left.blob.size) : { blob: encode(from, quality), quality };
    for (const side of [left, right]) side.image = await createImageBitmap(side.blob);
    return { left, right };
  }

  draw() {
    const { dot, split } = this.state;
    this.label();
    const size = fit(this.canvas, dot);
    if (!this.picture) return;
    const d = this.ready(size);
    const key = [this.state.left, this.state.right, ...this.settings()].join();
    if (d.key !== key && !this.saving) {
      // Saving takes a moment. If the controls move meanwhile, go again after.
      this.saving = true;
      this.save(d).then(files => {
        for (const side of ["left", "right"]) {
          d.files?.[side].image.close();
          const { blob, quality, over } = files[side];
          this.$(`[data-out=${side}]`).textContent =
            `${(blob.size / 1000).toFixed(1)} kB at quality ${quality}${over ? " (can't go smaller)" : ""}`;
        }
        d.files = files;
        d.key = key;
      }).catch(e => {
        d.key = key;
        this.$("[data-out=left]").textContent = this.$("[data-out=right]").textContent = "–";
        console.warn(e);
      }).finally(() => { this.saving = false; this.schedule(); });
    }
    if (!d.files) return;
    const ctx = this.canvas.getContext("2d");
    const { width, height } = this.canvas;
    const w = size.cols * size.cell, h = size.rows * size.cell;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(d.files.left.image, 0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(Math.round(split * width), 0, width, height);
    ctx.clip();
    ctx.drawImage(d.files.right.image, 0, 0, w, h);
    ctx.restore();
  }
}
