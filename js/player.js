// Playing and capturing sound. Only one sound plays at a time across the page,
// nothing plays until the reader asks, and it never gets louder than CEILING.

import { level, RATE, SECONDS, setRate } from "./sound.js";

const CEILING = 0.6;
const FADE = 0.02;  // seconds: long enough to hide clicks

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

export class Player {
  /** onStop is called when something else on the page starts playing. */
  constructor(onStop) {
    this.onStop = onStop;
    this.volume = 0.4;
  }

  get playing() { return !!this.source; }

  /** Start, or swap to other samples at the same moment. `from` is 0–1. */
  play(samples, from) {
    const ctx = ready();
    if (!this.playing) {
      if (stopOther && stopOther !== this.onStop) stopOther();
      stopOther = this.onStop;
    }
    const at = this.playing ? this.position() : from;
    this.silence();
    const buffer = ctx.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    this.length = samples.length / RATE;
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    this.gain = ctx.createGain();
    this.gain.gain.setValueAtTime(0, ctx.currentTime);
    this.gain.gain.linearRampToValueAtTime(this.loudness(), ctx.currentTime + FADE);
    this.source.connect(this.gain).connect(ctx.destination);
    this.source.start(0, at * this.length);
    this.zero = ctx.currentTime - at * this.length;
  }

  // Squared, because hearing isn't linear: halfway then sounds about half as loud.
  loudness() { return CEILING * this.volume ** 2; }

  setVolume(v) {
    this.volume = v;
    if (this.playing) this.gain.gain.setTargetAtTime(this.loudness(), context.currentTime, 0.02);
  }

  /** How far through, 0–1. */
  position() { return (((context.currentTime - this.zero) / this.length) % 1 + 1) % 1; }

  silence() {
    if (!this.source) return;
    const now = context.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(0, now, FADE / 4);
    this.source.stop(now + FADE * 2);
    this.source = null;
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
