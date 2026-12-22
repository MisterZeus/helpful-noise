// The small demos that open sections 5 to 7: how a pattern fills up, error
// diffusion one dot at a time, and random noise beside blue noise.

import { Demo, fit, paint, percent, points } from "./demo.js";
import { PX } from "./controls.js";
import { greyCss, KERNELS, mistakeFromAfar, noiseField } from "./dither.js";
import { menu } from "./methods.js";
import { ORDERS, TILES } from "./patterns.js";
import { wave } from "./drift.js";

const LIGHT = { kind: "range", key: "grey", label: "Light", min: 0, max: 1, step: 0.01, format: percent };

/** Animate!: the light swells and fades, starting from where it is. */
function driftLight(t, from) {
  const phase = Math.asin(Math.max(-1, Math.min(1, (from.grey - 0.5) / 0.45)));
  return 0.5 + 0.45 * wave(t, 16, phase);
}

// --- section 5: one tile, and the tile repeated ------------------------------

export class PatternDemo extends Demo {
  build(stage) {
    stage.innerHTML = `
      <div class="pair">
        <figure><div class="canvas-wrap"><canvas class="tile" role="img" aria-label="One tile of the pattern, showing the order its dots turn white"></canvas></div>
          <figcaption>One tile, close up</figcaption></figure>
        <figure><div class="canvas-wrap"><canvas class="field" role="img" aria-label="The tile repeated to make a flat grey"></canvas></div>
          <figcaption>The tile, repeated</figcaption></figure>
      </div>
      <div class="canvas-actions"></div>
      <div class="controls"></div>
      <div class="readout"><dl>
        <dt>Dots in the tile</dt><dd data-out="size"></dd>
        <dt>White so far</dt><dd data-out="white"></dd>
        <dt>Light that gives</dt><dd data-out="light"></dd>
      </dl><div class="actions"></div></div>`;
    this.tile = this.$(".tile");
    this.field = this.$(".field");
    this.buildControls([
      { kind: "select", key: "pattern", label: "Pattern", options: menu(["bayer2", "bayer4", "bayer8", "halftone"]) },
      LIGHT,
    ]);
    this.buildButtons();
  }

  watched() { return this.field; }

  animate(t, from) { this.state.grey = driftLight(t, from); }

  draw() {
    const { pattern, grey } = this.state;
    const order = ORDERS[pattern], tile = TILES[pattern];
    const n = Math.sqrt(order.length);
    // A dot turns white once the light passes its place in the order.
    const on = i => tile[i] + grey >= 1;
    const white = order.filter((_, i) => on(i)).length;

    // Close up: each dot, with its place in the order.
    fit(this.tile, 1);
    const ctx = this.tile.getContext("2d");
    const { width } = this.tile;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const style = getComputedStyle(this.stage);
    const line = Math.max(1, Math.round(width / 200));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const x0 = Math.round((x * width) / n), x1 = Math.round(((x + 1) * width) / n);
        const y0 = Math.round((y * width) / n), y1 = Math.round(((y + 1) * width) / n);
        ctx.fillStyle = "#808080";
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        ctx.fillStyle = on(i) ? "#fff" : "#000";
        ctx.fillRect(x0, y0, x1 - x0 - line, y1 - y0 - line);
        ctx.fillStyle = on(i) ? "#000" : "#fff";
        ctx.font = `600 ${(width / n) * (n > 5 ? 0.5 : 0.36)}px ${style.fontFamily}`;
        ctx.fillText(order.length - order[i], (x0 + x1) / 2, (y0 + y1) / 2);
      }
    }

    const size = fit(this.field, 4);
    paint(this.field, size, i => (on((Math.floor(i / size.cols) % n) * n + ((i % size.cols) % n)) ? 255 : 0));
    this.$("[data-out=size]").textContent = order.length;
    this.$("[data-out=white]").textContent = white;
    this.$("[data-out=light]").textContent = `${((100 * white) / order.length).toFixed(1)}%`;
  }
}

// --- section 6: error diffusion, one dot at a time ---------------------------

const COLS = 7, ROWS = 5, STEP_MS = 900;
const WHERE = {
  "1,0": "right", "2,0": "two to the right", "-1,1": "below left", "0,1": "below", "1,1": "below right", "0,2": "two below",
};
const whole = v => Math.round(v * 100);

export class StepDemo extends Demo {
  build(stage) {
    stage.innerHTML = `
      <div class="steps" role="img" aria-label="A small grid of greys, turned black or white one at a time"></div>
      <p class="step-note" role="status"></p>
      <div class="canvas-actions"></div>
      <div class="controls"></div>
      <div class="readout"><dl>
        <dt>Dots done</dt><dd data-out="done"></dd>
        <dt>Light in the originals</dt><dd data-out="in"></dd>
        <dt>Light in the dots</dt><dd data-out="out"></dd>
      </dl><div class="actions"></div></div>`;
    this.grid = this.$(".steps");
    this.cells = Array.from({ length: COLS * ROWS }, () => {
      const cell = document.createElement("div");
      cell.append(document.createElement("span"), document.createElement("small"));
      this.grid.append(cell);
      return cell;
    });
    // A soft slope from dark to light, across and down.
    this.start = Array.from({ length: COLS * ROWS }, (_, i) =>
      Math.round(20 + 8 * (i % COLS) + 4 * Math.floor(i / COLS)) / 100);
    this.buildControls([{ kind: "select", key: "method", label: "Method", options: menu(["floyd", "atkinson"]) }]);
    const row = this.$(".canvas-actions");
    this.button(row, "Next dot", () => { this.stop(); this.step(); });
    this.animateButton = this.button(row, "Play", () => (this.playing ? this.stop() : this.play()));
    this.button(this.$(".readout .actions"), "Start again", () => { this.stop(); this.restart(); });
    this.restart();
  }

  watched() { return this.grid; }

  changed() { this.restart(); }

  restart() {
    this.values = [...this.start];
    this.done = [];
    this.gifts = {};
    this.note = "Press “Next dot”. The numbers are each dot's light, where 0 is black and 100 is white.";
    this.schedule();
  }

  play() {
    if (this.done.length === COLS * ROWS) this.restart();
    this.playing = true;
    this.animateButton.textContent = "Stop";
    const tick = () => {
      if (!this.playing) return;
      if (this.visible) this.step();
      if (this.done.length === COLS * ROWS) this.stop();
      else this.timer = setTimeout(tick, STEP_MS);
    };
    tick();
  }

  stop() {
    this.playing = false;
    clearTimeout(this.timer);
    this.animateButton.textContent = "Play";
  }

  step() {
    const i = this.done.length;
    if (i === COLS * ROWS) return;
    const x = i % COLS, y = Math.floor(i / COLS);
    const v = this.values[i], white = v >= 0.5 ? 1 : 0, mistake = v - white;
    this.done.push(white);
    this.gifts = {};
    const said = [];
    for (const [dx, dy, share] of KERNELS[this.state.method]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || nx >= COLS || ny >= ROWS) continue;
      const j = ny * COLS + nx, gift = mistake * share;
      this.values[j] += gift;
      this.gifts[j] = gift;
      said.push(`${signed(gift)} ${WHERE[`${dx},${dy}`]}`);
    }
    const size = Math.abs(whole(mistake));
    this.note = `This dot was ${whole(v)}, so it became ${white ? "white" : "black"}. `
      + (size === 0 ? "No mistake to pass on."
        : `That's ${size} too ${white ? "light" : "dark"}, so its neighbours ${white ? "get darker" : "get lighter"}`
          + (said.length ? `: ${said.join(", ")}.` : ", but there are none left."));
    this.schedule();
  }

  draw() {
    const { done, values, gifts } = this;
    this.cells.forEach((cell, i) => {
      const isDone = i < done.length, v = isDone ? done[i] : Math.min(1, Math.max(0, values[i]));
      const [number, gift] = cell.children;
      cell.style.background = greyCss(v);
      cell.style.color = v > 0.18 ? "#000" : "#fff";
      cell.className = i === done.length - 1 ? "current" : i in gifts ? "given" : "";
      number.textContent = isDone ? "" : whole(values[i]);
      gift.textContent = i in gifts ? signed(gifts[i]) : "";
    });
    this.$(".step-note").textContent = this.note;
    const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    this.$("[data-out=done]").textContent = `${done.length} of ${COLS * ROWS}`;
    this.$("[data-out=in]").textContent = done.length ? `${(100 * mean(this.start.slice(0, done.length))).toFixed(0)}%` : "–";
    this.$("[data-out=out]").textContent = done.length ? `${(100 * mean(done)).toFixed(0)}%` : "–";
  }
}

const signed = v => (whole(v) > 0 ? `+${whole(v)}` : whole(v) < 0 ? `−${-whole(v)}` : "0");

// --- section 7: random noise beside blue noise -------------------------------

export class NoisePair extends Demo {
  build(stage) {
    const square = (name, caption) => `
      <figure><div class="canvas-wrap"><canvas data-noise="${name}" role="img" aria-label="A flat grey made with ${caption.toLowerCase()}"></canvas></div>
        <figcaption>${caption}</figcaption></figure>`;
    stage.innerHTML = `
      <div class="pair">${square("random", "Random noise")}${square("blue", "Blue noise")}</div>
      <div class="canvas-actions"></div>
      <div class="controls"></div>
      <div class="readout"><dl>
        <dt class="wide"><abbr title="How much patches of 8 by 8 dots differ in light from the grey they should be, on average. 100 points is the gap from black to white">Blotchiness</abbr></dt>
        <dt>Random noise</dt><dd data-out="random"></dd>
        <dt>Blue noise</dt><dd data-out="blue"></dd>
      </dl><div class="actions"></div></div>`;
    this.fields = { random: noiseField(5), blue: TILES.blue };
    this.squares = this.stage.querySelectorAll("canvas");
    this.buildControls([
      LIGHT,
      { kind: "range", key: "dot", label: "Dot size", min: 1, max: 8, step: 0.5, format: v => `${v} ${PX}` },
      { kind: "toggle", key: "blur", label: "Squint (blur)" },
    ]);
    this.buildButtons();
    this.buildSquint(5);
  }

  watched() { return this.squares[1]; }

  animate(t, from) { this.state.grey = driftLight(t, from); }

  draw() {
    const { grey, dot, blur } = this.state;
    for (const canvas of this.squares) {
      const name = canvas.dataset.noise, field = this.fields[name];
      const n = Math.sqrt(field.length);
      const size = fit(canvas, dot);
      const { cols, rows } = size;
      const out = new Uint8Array(cols * rows);
      for (let y = 0, i = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++, i++) out[i] = grey + field[(y % n) * n + (x % n)] >= 1 ? 255 : 0;
      }
      paint(canvas, size, i => out[i]);
      canvas.style.filter = blur ? this.squint : "none";
      canvas.parentElement.style.background = greyCss(grey);
      const light = new Float32Array(out.length).fill(grey);
      this.$(`[data-out=${name}]`).textContent = points(mistakeFromAfar(light, out, cols, rows, 8));
    }
  }
}
