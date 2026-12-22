// Sections 14 to 16: dither in machines. The simulations are in
// machine-maths.js. Each demo shows its whole run as a chart, and Play replays
// it with the machine moving.

import { Demo, percent } from "./demo.js";
import { FRAMES, gap, readThermometer, READINGS, runGears, runGyro, SECONDS } from "./machine-maths.js";

const degrees = (v, places = 1) => `${v < -0.5 * 10 ** -places ? "−" : ""}${Math.abs(v).toFixed(places)}°`;
const perSecond = v => `${v.toFixed(1)}<abbr title="Degrees per second. A full circle is 360 degrees">°/s</abbr>`;

/** Something that runs for SECONDS, with a chart. Subclasses add the machine. */
class MachineDemo extends Demo {
  // A subclass provides:
  //   machine          HTML for the machine
  //   sliders          its controls
  //   rows             readout rows, as [name, label]
  //   run()            the whole run, from this.state
  //   show(run, i, ink) draw the machine at moment i of FRAMES, and fill the readout
  //   lines(run)       what to chart: { truth, shown, dots?, unit }

  build(stage) {
    stage.innerHTML = `
      ${this.machine}
      <figure class="chart"><div class="canvas-wrap"><canvas data-chart role="img" aria-label="${this.chartLabel}"></canvas></div>
        <figcaption>${this.caption}</figcaption></figure>
      <div class="canvas-actions"></div>
      <div class="controls"></div>
      <div class="readout"><dl>${this.rows.map(([name, label]) =>
        `<dt>${label}</dt><dd data-out="${name}"></dd>`).join("")}</dl><div class="actions"></div></div>`;
    this.chart = this.$("[data-chart]");
    this.buildControls(this.sliders);
    this.buildButtons();
    this.at = 1;  // how far through the run, 0–1: when stopped, all of it
  }

  get playLabel() { return "Play"; }
  watched() { return this.chart; }
  touched() {}  // the sliders change the run as it plays

  changed() {
    this.now = null;
    this.schedule();
  }

  play() {
    this.playing = true;
    this.animateButton.textContent = "Stop";
    this.at = 0;
    let last = performance.now();
    const step = now => {
      if (!this.playing) return;
      if (this.visible) this.at += Math.min(0.1, (now - last) / 1000) / SECONDS;
      last = now;
      if (this.at >= 1) this.stop();
      else {
        if (this.visible) this.draw();
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  }

  stop() {
    this.playing = false;
    this.at = 1;
    this.animateButton.textContent = this.playLabel;
    this.schedule();
  }

  draw() {
    this.now ??= this.run();
    const style = getComputedStyle(this.stage);
    const ink = Object.fromEntries(["muted", "line", "accent", "fg", "bg", "control-border"]
      .map(k => [k, style.getPropertyValue(`--${k}`).trim()]));
    ink.font = style.fontFamily;
    this.drawChart(this.lines(this.now), ink);
    this.show(this.now, Math.round(this.at * FRAMES), ink);
  }

  put(name, text) { this.$(`[data-out=${name}]`).textContent = text; }

  drawChart({ truth, shown, dots, places = 0 }, ink) {
    const [ctx, w, h] = canvasFor(this.chart, ink);
    const foot = 20, pad = 8, left = 42;
    let low = Infinity, high = -Infinity;
    for (const line of [truth, shown, dots ?? []]) for (const v of line) { low = Math.min(low, v); high = Math.max(high, v); }
    if (high - low < 1) { low -= 0.5; high += 0.5; }
    const x = i => left + (i / (truth.length - 1)) * (w - left - pad);
    const y = v => pad + ((high - v) / (high - low)) * (h - foot - 2 * pad);

    // Lines across at round numbers.
    const step = [0.5, 1, 2, 5, 10, 20, 50, 100].find(s => (high - low) / s <= 5) ?? 200;
    ctx.font = `12px ${ink.font}`;
    ctx.fillStyle = ink.muted;
    ctx.strokeStyle = ink.line;
    ctx.lineWidth = 1;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.beginPath();
    for (let v = Math.ceil(low / step) * step; v <= high + 1e-9; v += step) {
      ctx.moveTo(left, Math.round(y(v)) + 0.5);
      ctx.lineTo(w, Math.round(y(v)) + 0.5);
      ctx.fillText(degrees(v, step < 1 ? 1 : places), left - 6, y(v));
    }
    ctx.stroke();
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillText("start", left, h - 5);
    ctx.textAlign = "right";
    ctx.fillText(`${SECONDS} seconds`, w - pad, h - 5);

    const end = Math.max(1, Math.round(this.at * (truth.length - 1)));
    if (dots) {
      ctx.fillStyle = ink["control-border"];
      for (let i = 0; i <= end; i++) ctx.fillRect(x(i) - 1.25, y(dots[i]) - 1.25, 2.5, 2.5);
    }
    const trace = (line, colour, width) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i <= end; i++) ctx.lineTo(x(i), y(line[i]));
      ctx.stroke();
    };
    trace(truth, ink.muted, 1.5);
    trace(shown, ink.accent, 2.5);
  }
}

function canvasFor(canvas, ink) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = ctx.lineCap = "round";
  canvas.parentElement.style.background = ink.bg;
  return [ctx, canvas.clientWidth, canvas.clientHeight];
}

/** A round scale with a pointer, turned by `angle` degrees. `face` draws what turns. */
function drawDial(canvas, angle, colour, ink, face) {
  const [ctx, w, h] = canvasFor(canvas, ink);
  const r = Math.min(w, h) / 2 - 10;
  ctx.translate(w / 2, h / 2);
  ctx.strokeStyle = ink["control-border"];
  for (let a = 0; a < 360; a += 10) {
    const long = a % 30 === 0;
    ctx.lineWidth = long ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180));
    const inner = r * (long ? 0.9 : 0.94);
    ctx.lineTo(inner * Math.sin((a * Math.PI) / 180), -inner * Math.cos((a * Math.PI) / 180));
    ctx.stroke();
  }
  ctx.rotate((angle * Math.PI) / 180);
  face(ctx, r * 0.86, colour, ink);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.88);
  ctx.lineTo(-r * 0.09, -r * 0.68);
  ctx.lineTo(r * 0.09, -r * 0.68);
  ctx.fill();
}

const pair = (left, right, leftLabel, rightLabel) => `
  <div class="pair machine">
    <figure><div class="canvas-wrap"><canvas data-dial="real" role="img" aria-label="${leftLabel}"></canvas></div>
      <figcaption>${left}</figcaption></figure>
    <figure><div class="canvas-wrap"><canvas data-dial="shown" role="img" aria-label="${rightLabel}"></canvas></div>
      <figcaption>${right}</figcaption></figure>
  </div>`;

// --- section 14 --------------------------------------------------------------

export class ThermometerDemo extends MachineDemo {
  get machine() {
    return `<div class="digits">
      <div><output data-digits="one"></output><span>One reading</span></div>
      <div><output data-digits="many"></output><span>Average of readings</span></div>
    </div>`;
  }
  get chartLabel() { return "Each whole-degree reading as a dot, their average, and the true temperature"; }
  get caption() { return "Dots: readings. Thick line: their average. Thin line: the true temperature."; }
  get rows() { return [["truth", "True temperature"], ["average", "Average reading"], ["error", "Mistake"]]; }
  get sliders() {
    return [
      { kind: "range", key: "temperature", label: "Temperature", min: 19, max: 23, step: 0.05, format: v => degrees(v, 2) },
      { kind: "range", key: "noise", label: "Noise", min: 0, max: 2, step: 0.05, format: v => degrees(v, 2) },
      { kind: "toggle", key: "warming", label: "Warming room" },
    ];
  }

  run() { return readThermometer(this.state); }
  lines({ truth, reading, average }) { return { truth, shown: average, dots: reading }; }

  show({ truth, reading, average }) {
    const i = Math.round(this.at * (READINGS - 1));
    this.$("[data-digits=one]").textContent = degrees(reading[i], 0);
    this.$("[data-digits=many]").textContent = degrees(average[i], 2);
    this.put("truth", degrees(truth[i], 2));
    this.put("average", degrees(average[i], 2));
    this.put("error", degrees(Math.abs(average[i] - truth[i]), 2));
  }
}

// --- section 15 --------------------------------------------------------------

/** The gyro's glass block: a triangle of light with a beam running each way. */
function ringLaser(ctx, r, colour, ink) {
  const points = [0, 120, 240].map(a => [r * 0.62 * Math.sin((a * Math.PI) / 180), -r * 0.62 * Math.cos((a * Math.PI) / 180)]);
  const side = (scale, tint, forwards) => {
    ctx.strokeStyle = ctx.fillStyle = tint;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    points.forEach(([x, y]) => ctx.lineTo(x * scale, y * scale));
    ctx.closePath();
    ctx.stroke();
    points.forEach(([x, y], i) => {  // an arrowhead halfway along each side
      const [u, v] = points[(i + 1) % 3];
      const mx = ((x + u) / 2) * scale, my = ((y + v) / 2) * scale;
      const a = Math.atan2(v - y, u - x) + (forwards ? 0 : Math.PI), s = r * 0.1;
      ctx.beginPath();
      ctx.moveTo(mx + s * Math.cos(a), my + s * Math.sin(a));
      ctx.lineTo(mx + s * Math.cos(a + 2.4), my + s * Math.sin(a + 2.4));
      ctx.lineTo(mx + s * Math.cos(a - 2.4), my + s * Math.sin(a - 2.4));
      ctx.fill();
    });
  };
  side(1, colour, true);
  side(0.68, ink.muted, false);
}

const hub = (ctx, r, colour) => {
  ctx.strokeStyle = colour;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -r * 0.8);
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.1, 0, 2 * Math.PI);
  ctx.fill();
};

export class GyroDemo extends MachineDemo {
  get machine() {
    return pair("The gyroscope, really turning", "What it says", "The gyroscope, slowly turning", "A dial showing the turn it has measured");
  }
  get chartLabel() { return "The turn the gyroscope measures, and its true turn, over 20 seconds"; }
  get caption() { return "Thick line: the turn it measures. Thin line: the true turn."; }
  get rows() { return [["real", "Really turned"], ["measured", "It says"], ["rate", "Speed it reports"]]; }
  get sliders() {
    return [
      { kind: "range", key: "turn", label: "Turn", min: 0, max: 3, step: 0.05,
        format: v => `${v.toFixed(2)}<abbr title="Degrees per second. A full circle is 360 degrees">°/s</abbr>` },
      { kind: "range", key: "shake", label: "Shake", min: 0, max: 1, step: 0.01, format: percent },
    ];
  }

  run() { return runGyro(this.state); }
  lines({ real, measured }) { return { truth: real, shown: measured }; }

  show({ real, measured, wobble }, i, ink) {
    // The real shake is under a degree, so it's drawn several times bigger.
    const shaking = this.playing ? wobble[i] * 6 : 0;
    drawDial(this.$("[data-dial=real]"), real[i] + shaking, ink.fg, ink, ringLaser);
    drawDial(this.$("[data-dial=shown]"), measured[i], ink.accent, ink, hub);
    this.put("real", degrees(real[i]));
    this.put("measured", degrees(measured[i]));
    this.put("rate", `${degrees(measured[i] / Math.max(0.5, (i / FRAMES) * SECONDS), 2)} a second`);
  }
}

// --- section 16 --------------------------------------------------------------

function cog(ctx, r, colour) {
  const teeth = 16, out = r * 0.66, inner = r * 0.54;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    for (const [part, radius] of [[0.05, inner], [0.2, out], [0.5, out], [0.65, inner]]) {
      const a = ((i + part - 0.35) / teeth) * 2 * Math.PI;
      ctx.lineTo(radius * Math.sin(a), -radius * Math.cos(a));
    }
  }
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.14, 0, 2 * Math.PI);
  ctx.stroke();
}

export class GearsDemo extends MachineDemo {
  get machine() {
    return pair("The gear that drives it", "The sticky dial", "A gear turning steadily", "A dial that should follow the gear");
  }
  get chartLabel() { return "Where the sticky dial points, and where it should, over 20 seconds"; }
  get caption() { return "Thick line: the sticky dial. Thin line: where it should be."; }
  get rows() { return [["driven", "Should point to"], ["dial", "Points to"], ["gap", "Average mistake"]]; }
  get sliders() {
    return [
      { kind: "range", key: "speed", label: "Speed", min: 0.5, max: 8, step: 0.1, format: perSecond },
      { kind: "range", key: "vibration", label: "Vibration", min: 0, max: 1, step: 0.01, format: percent },
    ];
  }

  run() {
    const run = runGears(this.state);
    return { ...run, gap: gap(run.driven, run.dial) };
  }
  lines({ driven, dial }) { return { truth: driven, shown: dial }; }

  show(run, i, ink) {
    drawDial(this.$("[data-dial=real]"), run.driven[i], ink.fg, ink, cog);
    drawDial(this.$("[data-dial=shown]"), run.dial[i], ink.accent, ink, cog);
    this.put("driven", degrees(run.driven[i]));
    this.put("dial", degrees(run.dial[i]));
    this.put("gap", degrees(run.gap, 2));
  }
}
