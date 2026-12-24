// Sections 11 and 12: a sound rounded to a few steps, to hear and to see.
// Section 13 (blind-test.js) builds on this.
//
// State: sound (a name from SOUNDS, or "own"), method (which version plays),
// bits, dither (0–1), shaping (0–1), at (the moment shown, 0–1), volume (0–1),
// match (whether louder versions are turned down), soft (whether Soften highs is on).

import { Demo, percent } from "./demo.js";
import { Player, readSound, record, useDeviceRate } from "./player.js";
import { dB, hertz, loudness, mistake, RATE, roundSound, SECONDS, softened, SOUNDS, spectrum, VERSIONS } from "./sound.js";

const LOW = 60, FLOOR = -100;  // what the pitch chart covers: Hz and dB
const RECORD_SECONDS = 5;

export const MATCH = `<abbr title="Turns the louder version down until it's about as loud as the original, so you compare the sound and not the volume">Match loudness</abbr>`;
export const BITS = `<abbr title="Binary digits per sample. Each extra bit doubles the number of steps">bits</abbr>`;
const decibels = v => (v < -99 ? "none" : `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(0)} dB`);

const made = {};

// The reader's own sound, shared by the sections that take one, until the page closes.
const own = { samples: null, count: 0, listeners: [] };
function setOwnSound(samples) {
  own.samples = samples;
  own.count++;
  own.listeners.forEach(f => f());
}

/** Tell the reader which rate the sounds use, wherever the text has a place for it. */
let told = false;
function tellRate() {
  if (told) return;
  told = true;
  const { device, used } = useDeviceRate();
  const number = v => Math.round(v).toLocaleString("en-GB");
  for (const e of document.querySelectorAll("[data-sample-rate]")) {
    e.textContent = !device ? `This page uses ${number(used)} samples a second, as on a CD.`
      : device === used ? `Your device plays ${number(device)} samples a second, so the sounds here do too.`
        : `Your device plays ${number(device)} samples a second. The sounds here use ${number(used)}, which divides into it exactly.`;
  }
}

// The new words can take another line, so change them before they scroll into view. On a
// phone the pictures sit well below the text, and waiting for those would be too late.
const nearText = new IntersectionObserver(entries => {
  if (!entries.some(e => e.isIntersecting)) return;
  nearText.disconnect();
  tellRate();
}, { rootMargin: "1000px" });
document.querySelectorAll("[data-sample-rate]").forEach(e => nearText.observe(e));

export class SoundSection extends Demo {
  build(stage) {
    const { versions, own: takesOwn } = this.config;
    stage.innerHTML = `
      <div class="versions" role="group" aria-label="Which version to hear and see"></div>
      <figure class="chart"><div class="canvas-wrap"><canvas data-chart="wave" role="img"
        aria-label="A close-up of the sound wave, with the original behind it"></canvas></div>
        <figcaption>The wave, close up. Lines are the steps allowed.</figcaption></figure>
      <figure class="chart"><div class="canvas-wrap"><canvas data-chart="pitch" role="img"
        aria-label="How loud each pitch is, with the original behind it"></canvas></div>
        <figcaption>How loud each pitch is, from low notes to high</figcaption></figure>
      <div class="canvas-actions"></div>
      ${takesOwn ? `<p class="upload-note" role="status"></p>` : ""}
      <div class="controls"></div>
      <div class="readout"><dl>
        <dt><abbr title="How many times a second the sound's height is stored. This is your device's own rate, or an exact fraction of it">Sample rate</abbr></dt><dd data-out="rate"></dd>
        <dt>Steps allowed</dt><dd data-out="steps"></dd>
        <dt class="wide"><abbr title="The difference from the original, in decibels. 0 dB is as loud as this sound format goes, and every 10 dB lower sounds about half as loud">Loudness of the mistake</abbr></dt>
        <dt>Measured</dt><dd data-out="plain"></dd>
        <dt><abbr title="Allowing for how well ears hear each pitch, going by the faintest sound people can hear there">As ears hear it</abbr></dt><dd data-out="heard"></dd>
        <dt>Turned down to match</dt><dd data-out="turned"></dd>
      </dl><div class="actions"></div></div>`;
    this.wave = this.$("[data-chart=wave]");
    this.pitch = this.$("[data-chart=pitch]");
    this.buttons = versions.map(name => {
      const b = this.button(this.$(".versions"), VERSIONS[name], () => {
        this.state.method = name;
        this.changed("method");
      });
      b.dataset.version = name;
      return b;
    });
    const least = this.config.leastBits ?? 2;
    this.buildControls([
      { kind: "select", key: "sound", label: "Sound", options: Object.entries(SOUNDS).map(([k, s]) => [k, s.label]) },
      { kind: "range", key: "bits", label: "Bits", min: least, max: 16, format: v => `${v} ${BITS}` },
      { kind: "range", key: "dither", label: "Noise", min: 0, max: 1, step: 0.01, format: percent },
      ...(versions.includes("shaped") ? [{ kind: "range", key: "shaping", label: "Shaping", min: 0, max: 1, step: 0.01, format: percent }] : []),
      { kind: "range", key: "at", label: "Moment", min: 0, max: 1, step: 0.001, format: v => `${(v * this.length() / RATE).toFixed(1)} s` },
      { kind: "range", key: "volume", label: "Volume", min: 0, max: 1, step: 0.01, format: percent },
      { kind: "toggle", key: "match", label: MATCH },
      { kind: "toggle", key: "soft", label: `<abbr title="A low-pass filter: it turns down pitches above about 10,000 Hz, in every version">Soften highs</abbr>` },
    ]);
    this.buildSound();
  }

  /** The player, its buttons, and stopping it when the reader leaves. */
  buildSound() {
    this.player = new Player(() => this.stop());
    this.buildButtons();
    this.buildPlaygroundButton();
    if (this.config.own) this.buildOwn();
    // Sound shouldn't carry on once its controls are out of reach.
    new IntersectionObserver(([e]) => { if (!e.isIntersecting && this.playing) this.stop(); }).observe(this.stage);
    document.addEventListener("visibilitychange", () => { if (document.hidden && this.playing) this.stop(); });
  }

  get playLabel() { return "Play Sound"; }
  watched() { return this.wave; }
  touched() {}  // the sliders change the sound as it plays

  // --- the sound and its versions ----------------------------------------------

  /** Get ready in small steps, so scrolling never has to wait for all of them. */
  arrive() {
    this.waiting = true;
    const steps = [tellRate, () => this.original(), () => this.current(), () => {
      this.waiting = false;
      this.schedule();
    }];
    const next = () => {
      steps.shift()();
      if (steps.length) setTimeout(next);
    };
    setTimeout(next);
  }

  original() {
    tellRate();  // the rate must be settled before the first sound is made
    const { sound } = this.state;
    if (sound === "own") return own.samples;
    return (made[sound] ??= SOUNDS[sound].make());
  }
  length() { return this.near ? this.original().length : RATE * SECONDS; }

  /** What Play Sound plays. */
  current() { return this.version(this.state.method); }

  /** How much Match loudness turns down what's playing: 1 is not at all. */
  turn() {
    const { match, soft, method } = this.state;
    if (!match || method === "original") return 1;
    const a = this.original(), b = this.version(method);
    if (this.turned?.a !== a || this.turned.b !== b || this.turned.soft !== soft) {
      const heard = loudness(b, soft);  // power, so its square root is the height of the wave
      this.turned = { a, b, soft, by: heard > 0 ? Math.min(1, Math.sqrt(loudness(a, soft) / heard)) : 1 };
    }
    return this.turned.by;
  }

  version(name) {
    const { sound, bits, dither, shaping = 1 } = this.state;
    const original = this.original();
    if (name === "original") return original;
    const amount = name === "plain" ? 0 : dither, shape = name === "shaped" ? shaping : 0;
    const key = [sound, sound === "own" ? own.count : 0, bits, amount, shape].join();
    this.cache ??= {};
    if (this.cache[name]?.key !== key) {
      this.cache[name] = { key, samples: roundSound(original, bits, amount, shape) };
    }
    return this.cache[name].samples;
  }

  changed(key) {
    if (key === undefined) {  // Reset
      this.player.setVolume(this.state.volume);
      this.player.setSoft(this.state.soft);
      this.sync();
    }
    if (key === "soft") {  // the player changes this as it goes, so nothing restarts
      this.player.setSoft(this.state.soft);
      this.measured = null;
      if (!this.state.match) return this.schedule();  // else match again, without the highs
    }
    if (key === "volume") {
      this.player.setVolume(this.state.volume);
      return;
    }
    if (this.playing) {
      if (key === "at") this.player.silence();
      // Rounding again takes a moment, so do it once per frame at most.
      this.swap ??= requestAnimationFrame(() => {
        this.swap = null;
        if (this.playing) this.player.play(this.current(), this.state.at, false, this.turn());
      });
    }
    this.schedule();
  }

  play() {
    this.player.setVolume(this.state.volume);
    this.player.setSoft(this.state.soft);
    this.player.play(this.current(), this.state.at, true, this.turn());
    this.playing = true;
    this.animateButton.textContent = "Stop";
    let last = 0;
    const step = now => {
      if (!this.playing) return;
      if (now - last > 90 && this.player.playing) {  // slow enough to read
        last = now;
        this.state.at = +this.player.position().toFixed(3);  // as exact as a link can say
        this.controlFor.at.sync();
        this.draw();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  stop() {
    this.playing = false;
    this.player.silence();
    this.animateButton.textContent = this.playLabel;
  }

  /** Change several settings at once. */
  loadState(partial) {
    this.stop();
    Object.assign(this.state, partial);
    this.sync();
    this.schedule();
  }

  // --- the reader's own sound ----------------------------------------------------

  buildOwn() {
    const row = this.$(".canvas-actions"), note = this.$(".upload-note");
    const usual = "Your sounds stay on this device. They're never uploaded or kept.";
    note.textContent = usual;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*";
    input.hidden = true;
    this.stage.append(input);
    const use = samples => {
      setOwnSound(samples);
      this.loadState({ sound: "own", at: 0 });
      note.textContent = usual;
    };
    own.listeners.push(() => {
      const menu = this.controlFor.sound.input;
      if (![...menu.options].some(o => o.value === "own")) menu.add(new Option("Your sound", "own"));
      if (this.state.sound === "own") this.schedule();
    });
    this.button(row, "Use your own sound", () => input.click());
    input.addEventListener("change", async () => {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      this.stop();
      note.textContent = "Opening…";
      try { use(await readSound(file)); } catch {
        note.textContent = "That file couldn't be used. Try an MP3 or WAV with at least half a second of sound.";
      }
    });
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return;
    const mic = this.button(row, `Record ${RECORD_SECONDS} seconds`, async () => {
      this.stop();
      mic.disabled = true;
      note.textContent = "Waiting for permission to use the microphone…";
      try {
        use(await record(RECORD_SECONDS, () => (note.textContent = `Recording for ${RECORD_SECONDS} seconds. Say or sing something!`)));
      } catch (e) {
        note.textContent = e.name === "NotAllowedError" ? "The microphone wasn't allowed, so nothing was recorded."
          : "Nothing usable was recorded. Check your microphone and try again.";
      }
      mic.disabled = false;
    });
  }

  // --- drawing -----------------------------------------------------------------

  draw() {
    if (this.waiting) return;
    const { method, bits, at } = this.state;
    for (const b of this.buttons) b.setAttribute("aria-pressed", b.dataset.version === method);
    const original = this.original(), shown = this.version(method);
    const centre = Math.round(at * (original.length - 1));
    const style = getComputedStyle(this.stage);
    const colours = Object.fromEntries(["muted", "line", "accent", "fg", "bg", "control-border"]
      .map(k => [k, style.getPropertyValue(`--${k}`).trim()]));
    this.drawWave(original, method === "original" ? null : shown, centre, 2 ** (bits - 1), colours);
    this.drawPitch(original, method === "original" ? null : shown, centre, colours);
    this.$("[data-out=rate]").textContent = `${RATE.toLocaleString("en-GB")} Hz`;
    this.$("[data-out=steps]").textContent = method === "original" ? "all" : (2 ** bits).toLocaleString("en-GB");
    const turned = -20 * Math.log10(this.turn());
    this.$("[data-out=turned]").textContent = !this.state.match ? "off" : turned < 0.05 ? "not needed" : `${turned.toFixed(1)} dB`;
    // While playing, twice a second is as fast as anyone can read.
    if (this.playing && method === this.measured && performance.now() - this.measuredAt < 500) return;
    this.measured = method;
    this.measuredAt = performance.now();
    const m = method === "original" ? { plain: -120, heard: -120 } : mistake(original, shown, centre, this.state.soft);
    this.$("[data-out=plain]").textContent = decibels(m.plain);
    this.$("[data-out=heard]").textContent = decibels(m.heard);
  }

  prepare(canvas, colours) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    canvas.parentElement.style.background = colours.bg;
    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = "round";
    return [ctx, canvas.clientWidth, canvas.clientHeight];
  }

  /** About 7 ms of sound, zoomed so the wave and its nearest steps fill the height. */
  drawWave(original, shown, centre, half, colours) {
    const [ctx, w, h] = this.prepare(this.wave, colours);
    const n = Math.round(RATE * 0.0068), size = original.length;
    const wrap = i => ((i % size) + size) % size;
    // Begin where the wave crosses upwards, so the picture holds still as it plays.
    let first = centre - n / 2;
    for (let i = 0; i < RATE * 0.009; i++) {
      if (original[wrap(first + i)] <= 0 && original[wrap(first + i + 1)] > 0) { first += i; break; }
    }
    let peak = 0;
    for (let i = 0; i < n; i++) {
      peak = Math.max(peak, Math.abs(original[wrap(first + i)]));
    }
    const step = 1 / half;
    const reach = Math.min(1.05, Math.max(peak * 1.25, Math.min(step * 1.6, 1)));
    const y = v => h / 2 - (v / reach) * (h / 2);
    if ((step / reach) * (h / 2) > 3) {  // finer than this would be a solid block
      ctx.strokeStyle = colours["control-border"];
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = -Math.floor(reach * half); k <= reach * half; k++) {
        const at = Math.round(y(k * step)) + 0.5;
        ctx.moveTo(0, at);
        ctx.lineTo(w, at);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    const x = i => (i / (n - 1)) * w;
    ctx.strokeStyle = shown ? colours.muted : colours.accent;
    ctx.lineWidth = shown ? 1.5 : 2.5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) ctx.lineTo(x(i), y(original[wrap(first + i)]));
    ctx.stroke();
    if (!shown) return;
    ctx.strokeStyle = colours.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const at = y(shown[wrap(first + i)]);
      ctx.lineTo(x(i - 0.5), at);
      ctx.lineTo(x(i + 0.5), at);
    }
    ctx.stroke();
  }

  drawPitch(original, shown, centre, colours) {
    const [ctx, w, h] = this.prepare(this.pitch, colours);
    const foot = 20, top = 6;
    const HIGH = Math.min(20000, RATE * 0.49);  // a sound can only hold pitches below half its rate
    const x = f => (Math.log(f / LOW) / Math.log(HIGH / LOW)) * w;
    const y = d => top + ((Math.min(0, Math.max(FLOOR, d))) / FLOOR) * (h - foot - top);
    ctx.font = `12px ${getComputedStyle(this.stage).fontFamily}`;
    ctx.textBaseline = "alphabetic";
    if (this.config.showHearing) {
      ctx.fillStyle = colours.line;
      ctx.fillRect(x(2000), 0, x(5000) - x(2000), h - foot);
    }
    ctx.fillStyle = colours.muted;
    ctx.strokeStyle = colours.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const [f, label] of [[100, "100 Hz"], [1000, "1,000 Hz"], [10000, "10,000 Hz"]]) {
      if (f > HIGH) continue;
      ctx.moveTo(x(f), 0);
      ctx.lineTo(x(f), h - foot);
      ctx.textAlign = f === 10000 ? "right" : "center";
      ctx.fillText(label, f === 10000 ? Math.min(w - 4, x(f) + 34) : x(f), h - 5);
    }
    ctx.stroke();

    // One value per two pixels: the loudest of the pitches that fall there.
    const line = samples => {
      const power = spectrum(j => samples[j], samples.length, centre, this.playing ? 3 : 6);
      if (this.state.soft) power.forEach((v, i) => (power[i] = v * softened(hertz(i))));
      const pts = [];
      for (let px = 0; px <= w; px += 2) {
        const f0 = LOW * (HIGH / LOW) ** ((px - 1) / w), f1 = LOW * (HIGH / LOW) ** ((px + 1) / w);
        const i0 = f0 / hertz(1), i1 = f1 / hertz(1);
        let v = 0;
        if (Math.floor(i1) > Math.floor(i0)) {
          for (let i = Math.ceil(i0); i <= i1 && i < power.length; i++) v = Math.max(v, power[i]);
        } else {
          const k = Math.floor(i0), t = i0 - k;  // between two known pitches
          v = power[k] ** (1 - t) * power[k + 1] ** t;
        }
        pts.push([px, y(dB(v))]);
      }
      return pts;
    };
    const trace = pts => {
      ctx.beginPath();
      pts.forEach(([a, b]) => ctx.lineTo(a, b));
    };
    const fill = (pts, colour, alpha) => {
      trace(pts);
      ctx.lineTo(w, h - foot);
      ctx.lineTo(0, h - foot);
      ctx.fillStyle = colour;
      ctx.globalAlpha = alpha;
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    const base = line(original);
    if (shown) {
      const pts = line(shown);
      fill(pts, colours.accent, 0.25);
      trace(pts);
      ctx.strokeStyle = colours.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      fill(base, colours.accent, 0.25);
    }
    trace(base);
    ctx.strokeStyle = shown ? colours.muted : colours.accent;
    ctx.lineWidth = shown ? 1.25 : 2;
    ctx.stroke();
    if (this.config.showHearing) {
      ctx.fillStyle = colours.fg;
      ctx.textAlign = "center";
      ctx.fillText("ears hear", (x(2000) + x(5000)) / 2, 16);
      ctx.fillText("best here", (x(2000) + x(5000)) / 2, 30);
    }
  }
}
