// Playing and capturing sound. Only one sound plays at a time across the page,
// nothing plays until the reader asks, and it never gets louder than CEILING.

import { random } from "./dither.js";
import { level, RATE, SECONDS, setRate, SOFT } from "./sound.js";

const CEILING = 0.6;
const FADE = 0.02;  // seconds: long enough to hide clicks
const LEAD = 0.03;  // seconds ahead that changes are planned
const FADE_IN = 1;  // seconds, when a sound starts

let context, stopOther;

let device;
/**
 * Work at the device's own sample rate, so nothing is converted on its way to
 * the speaker and what's heard is exactly what was rounded. Very high rates are
 * halved, which divides evenly and saves a lot of work. Returns
 * { device, used }, with device null if the browser won't say.
 */
export function useDeviceRate() {
  if (device === undefined) {
    device = null;
    try {
      const probe = new AudioContext();  // allowed before a tap, as it plays nothing
      device = probe.sampleRate;
      probe.close();
    } catch { /* no sound here: the charts still work */ }
    let rate = device ?? 44100;
    while (rate > 96000) rate /= 2;
    setRate(rate);
  }
  return { device, used: RATE };
}

/** Browsers only allow sound after a tap, so this is called from one. */
function ready() {
  if (!context) {
    try { context = new AudioContext({ sampleRate: RATE }); } catch { context = new AudioContext(); }
  }
  if (context.state !== "running") context.resume();
  return context;
}

/**
 * Some headphone adapters doze off in silence, and lose the start of the next sound. So
 * while anything plays, a rumble too faint and low to hear goes out beside it. It's steady,
 * whatever is chosen and wherever the volume is, so it can't give anything away.
 */
const HUM = 0.001;  // -60 dB: still more than nothing with the phone turned down by 40 dB
let hum, resting;

function makeHum(ctx) {
  const n = ctx.sampleRate * 4, next = random(5), x = Float32Array.from({ length: n }, () => next() * 2 - 1);
  const keep = Math.exp((-2 * Math.PI * 40) / ctx.sampleRate);  // smooths away all but the lowest pitches
  for (let pass = 0; pass < 2; pass++) {
    let y = 0;
    for (let i = 0; i < n; i++) y = y * keep + x[i];  // a lap to settle, so that the loop has no seam
    for (let i = 0; i < n; i++) x[i] = y = y * keep + x[i];
    const middle = x.reduce((a, v) => a + v, 0) / n;
    const size = Math.sqrt(x.reduce((a, v) => a + (v - middle) ** 2, 0) / n);
    for (let i = 0; i < n; i++) x[i] = (x[i] - middle) / size;
  }
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  buffer.copyToChannel(x, 0);
  return buffer;
}

let humBuffer;
function keepAwake(ctx) {
  clearTimeout(resting);
  if (hum) return;
  humBuffer ??= makeHum(ctx);
  const source = ctx.createBufferSource(), gain = ctx.createGain();
  source.buffer = humBuffer;
  source.loop = true;
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(HUM, ctx.currentTime + 0.2);
  source.connect(gain).connect(ctx.destination);
  source.start();
  hum = { source, gain };
}

/** Stop it soon, unless something else starts first. */
function letRest() {
  clearTimeout(resting);
  resting = setTimeout(() => {
    if (!hum) return;
    const { source, gain } = hum, t = context.currentTime;
    hum = null;
    gain.gain.setValueAtTime(HUM, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.2);
    source.stop(t + 0.2);
  }, 1000);
}

export class Player {
  /** onStop is called when something else on the page starts playing. */
  constructor(onStop) {
    this.onStop = onStop;
    this.volume = 0.5;
    this.soft = false;
  }

  get playing() { return !!this.source; }

  /**
   * What every sound goes through on its way out: Soften highs, then the
   * volume. The filter always runs, and `soft` picks which path is heard.
   */
  connect(ctx) {
    this.out = ctx.createGain();
    this.out.connect(ctx.destination);
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.dry.connect(this.out);
    this.wet.connect(this.out);
    this.input = ctx.createGain();
    this.input.connect(this.dry);
    let last = this.input;
    if (SOFT < RATE / 2) {
      // Two filters in a row make a fourth-order Butterworth. Their Q is in dB.
      for (const q of [0.5412, 1.3066]) {
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = SOFT;
        filter.Q.value = 20 * Math.log10(q);
        last.connect(filter);
        last = filter;
      }
    }
    last.connect(this.wet);
    this.out.gain.value = this.loudness();
    this.dry.gain.value = this.soft ? 0 : 1;
    this.wet.gain.value = this.soft ? 1 : 0;
  }

  /**
   * Start, or swap to other samples at the same moment. `from` is 0–1.
   * Starting fades in gently, a little before `from`, so that the moment asked for is
   * heard in full. Swaps and jumps are quick, and join in with a
   * fade that's still under way. `turn` scales the sound, to match loudness.
   */
  play(samples, from, starting = false, turn = 1) {
    const ctx = ready();
    if (!this.out) this.connect(ctx);
    keepAwake(ctx);
    // Copied first, as it takes time and everything after this is against the clock.
    const buffer = ctx.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    const carryOn = this.playing, t = this.end();
    if (starting) {
      if (stopOther && stopOther !== this.onStop) stopOther();
      stopOther = this.onStop;
      this.fade = ctx.createGain();
      this.fade.gain.value = 0;
      this.fade.gain.setValueAtTime(0, t);
      this.fade.gain.linearRampToValueAtTime(1, t + FADE_IN);
      this.fade.connect(this.input);
    }
    if (!carryOn) this.length = buffer.length / RATE;
    const at = carryOn ? this.position(t) : starting ? Math.max(0, from - FADE_IN / this.length) : from;
    this.length = buffer.length / RATE;
    const offset = Math.round(at * buffer.length) % buffer.length;  // a whole sample, so that both sounds line up
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.gain.setValueAtTime(0, t);
    this.gain.gain.linearRampToValueAtTime(turn, t + FADE);
    this.source.connect(this.gain).connect(this.fade);
    this.source.start(t, offset / RATE);
    this.zero = t - offset / RATE;
    this.begins = t;
    this.free = t + FADE;
    this.full = turn;
  }

  // Squared, because hearing isn't linear: halfway then sounds about half as loud.
  loudness() { return CEILING * this.volume ** 2; }

  setVolume(v) {
    this.volume = v;
    this.ease(this.out, this.loudness());
  }

  /** Turn Soften highs on or off. */
  setSoft(on) {
    this.soft = on;
    this.ease(this.dry, on ? 0 : 1);
    this.ease(this.wet, on ? 1 : 0);
  }

  ease(node, to) { node?.gain.setTargetAtTime(to, context.currentTime, 0.02); }

  /** How far through, 0–1, now or at a time to come. */
  position(t = context.currentTime) { return (((t - this.zero) / this.length) % 1 + 1) % 1; }

  /** How far through the reader is hearing, 0–1. Wireless headphones can be a good way behind. */
  heard() { return this.position(Math.max(this.begins, context.currentTime - (context.outputLatency || 0))); }

  silence() {
    if (!this.source) return;
    this.end();
    letRest();
  }

  /**
   * Fade out what's playing, and say when the next sound should start. Its fade in is the
   * mirror image of this fade out, so the two always add up. Times are on an exact sample,
   * and a little ahead, so that both are in place before the browser gets there. A crossfade
   * always finishes before the next one starts, so there are never three sounds at once.
   */
  end() {
    const soon = Math.ceil((context.currentTime + LEAD) * context.sampleRate) / context.sampleRate;
    const { source, begins } = this;
    this.source = null;
    if (source && begins > soon) {  // it hasn't started, so the next sound can take its place
      source.stop();
      return (this.free = begins);
    }
    const t = Math.max(soon, this.free ?? 0);
    if (source) {
      const { gain } = this.gain;
      gain.setValueAtTime(this.full, t);
      gain.linearRampToValueAtTime(0, t + FADE);
      source.stop(t + FADE);
    }
    return (this.free = t);
  }
}

// --- the reader's own sound: never uploaded, never stored ---------------------

/** Up to 8 seconds from a sound file, starting where the sound does. */
export async function readSound(blob) {
  if (blob.size > 60e6) throw new Error("Too big");
  const audio = await ready().decodeAudioData(await blob.arrayBuffer());
  const mix = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < mix.length; i++) mix[i] += channel[i] / audio.numberOfChannels;
  }
  const step = audio.sampleRate / RATE;
  let start = mix.findIndex(v => Math.abs(v) > 0.01);
  if (start < 0) throw new Error("Silent");
  start = Math.max(0, start - audio.sampleRate * 0.05);
  const n = Math.min(RATE * SECONDS, Math.floor((mix.length - start) / step));
  if (n < RATE / 2) throw new Error("Too short");
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = start + i * step, k = Math.floor(x), f = x - k;
    out[i] = mix[k] * (1 - f) + (mix[k + 1] ?? 0) * f;
    out[i] *= Math.min(1, i / 500, (n - 1 - i) / 500);  // no click where it loops
  }
  return level(out);
}

/**
 * Record from the microphone for a few seconds. Nothing is played back while
 * recording, so it can't howl. onStart runs once the reader has allowed it.
 */
export async function record(seconds, onStart) {
  stopOther?.();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  try {
    const recorder = new MediaRecorder(stream);
    const parts = [];
    recorder.ondataavailable = e => parts.push(e.data);
    const done = new Promise((ok, fail) => { recorder.onstop = ok; recorder.onerror = fail; });
    recorder.start();
    onStart();
    await new Promise(r => setTimeout(r, seconds * 1000));
    recorder.stop();
    await done;
    return await readSound(new Blob(parts, { type: recorder.mimeType }));
  } finally {
    stream.getTracks().forEach(t => t.stop());
  }
}
