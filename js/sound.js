// The maths of sound: making test sounds, rounding them to a few steps, and
// measuring the result. Samples run from -1 to 1. Nothing here plays anything.

import { random } from "./dither.js";

export const SECONDS = 8;

/** Samples per second. The page sets this to the device's own rate (player.js). */
export let RATE = 44100;
let LENGTH = RATE * SECONDS;

/** Choose the rate. Call before making any sound: earlier ones won't match. */
export function setRate(rate) {
  RATE = rate;
  LENGTH = Math.round(RATE * SECONDS);
  SIZE = RATE > 50000 ? 8192 : 4096;  // keeps the pitch chart as fine at high rates
  WINDOW = hann(SIZE);
  nudges = shape = null;
}

// --- sounds to test with -----------------------------------------------------

const TONE = 440;

/** Ease the first and last moments, so a loop has no click. */
function soften(samples, ms = 12) {
  const n = Math.round((RATE * ms) / 1000);
  for (let i = 0; i < n; i++) {
    samples[i] *= i / n;
    samples[samples.length - 1 - i] *= i / n;
  }
  return samples;
}

const tone = level => soften(Float32Array.from({ length: LENGTH }, (_, i) =>
  level(i / LENGTH) * Math.sin((2 * Math.PI * TONE * i) / RATE)));

/** A short made-up tune of plucked notes, getting quieter towards the end. */
function tune() {
  const out = new Float32Array(LENGTH);
  // Notes as steps above the A below middle C, two a beat, with a low note under each four.
  const notes = [0, 7, 12, 15, -4, 3, 8, 12, 3, 10, 15, 19, -2, 5, 10, 14];
  const lows = [-12, -16, -9, -14];
  const pluck = (step, at, loud, life) => {
    const f = 220 * 2 ** (step / 12), start = Math.round(at * RATE);
    for (let h = 1; h <= 5 && f * h < RATE / 2; h++) {
      // A decaying sine is a point going round a shrinking circle: turn and
      // shrink it a little per sample. Higher harmonics die away sooner, as on
      // a plucked string.
      const shrink = Math.exp(-h / (life * RATE)), turn = (2 * Math.PI * f * h) / RATE;
      const c = Math.cos(turn) * shrink, s = Math.sin(turn) * shrink;
      let x = loud / h ** 1.6, y = 0;
      const attack = 0.004 * RATE, end = (7 * life * RATE) / h;  // by then it's too faint to hear
      for (let i = 0, j = start; i < end; i++, j++) {
        if (j >= LENGTH) j -= LENGTH;  // tails run on into the loop's start
        out[j] += i < attack ? (y * i) / attack : y;
        const turned = x * c - y * s;
        y = x * s + y * c;
        x = turned;
      }
    }
  };
  notes.forEach((n, i) => pluck(n, i * 0.5, 0.8 * 0.86 ** i, 0.45));
  lows.forEach((n, i) => pluck(n, i * 2, 0.55 * 0.6 ** i, 0.9));
  return level(out);
}

/** Scale so the loudest moment is at 0.7. */
export function level(samples) {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  return peak > 0 ? samples.map(v => (v * 0.7) / peak) : samples;
}

export const SOUNDS = {
  fade: { label: "Fading tone", make: () => tone(t => 0.7 * 10 ** (-3 * t)) },  // 60 dB quieter by the end
  tone: { label: "Quiet, steady tone", make: () => tone(() => 0.06) },
  tune: { label: "A little tune", make: tune },
};

/** The ways to round a sound, in the order the page introduces them. */
export const VERSIONS = { original: "Original", plain: "Plain rounding", dither: "Random noise", shaped: "Shaped noise" };

// --- rounding ----------------------------------------------------------------

let nudges;
/**
 * Two random numbers added together, from -1 to 1 and usually near 0. For sound
 * this beats a single one: the hiss stays equally loud whatever is playing.
 */
function triangular() {
  if (nudges) return nudges;
  const next = random(21);
  return (nudges = Float32Array.from({ length: LENGTH }, () => next() - next()));
}

const TAPS = 9;
const MOST = 16;  // the noise may grow to this many times its power (12 dB), no more

/**
 * How much of each of the last few mistakes to take back from the next sample.
 *
 * The best recipe depends on the sample rate, so work it out: the noise as ears
 * hear it is smallest when each mistake is predicted as well as possible in the
 * pitches ears hear. That's linear prediction (Levinson and Durbin's method) on
 * the hearing curve. A little is added to the curve at every pitch, just enough
 * that the noise pushed out of the way doesn't grow past MOST.
 */
let shape;
export function shaper() {
  if (shape) return shape;
  const n = 512;
  const curve = Float64Array.from({ length: n }, (_, i) => hearing(((i + 0.5) * RATE) / (2 * n)));
  const solve = floor => {
    const r = Array.from({ length: TAPS + 1 }, (_, lag) =>
      curve.reduce((s, v, i) => s + (v + floor) * Math.cos((Math.PI * (i + 0.5) * lag) / n), 0));
    let a = [], error = r[0];
    for (let m = 0; m < TAPS; m++) {
      const k = (r[m + 1] - a.reduce((s, v, j) => s + v * r[m - j], 0)) / error;
      a = [...a.map((v, j) => v - k * a[m - 1 - j]), k];
      error *= 1 - k * k;
    }
    return a;
  };
  const growth = a => 1 + a.reduce((s, v) => s + v * v, 0);
  let low = -8, high = 2;  // powers of ten
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (growth(solve(10 ** mid)) > MOST) low = mid;
    else high = mid;
  }
  return (shape = solve(10 ** high));
}

/**
 * Round to 2^bits steps. dither 0–1: 1 is the right amount of noise.
 * shaping 0–1 moves the noise away from the pitches ears notice most.
 */
export function roundSound(samples, bits, dither = 0, shaping = 0) {
  const half = 2 ** (bits - 1);
  const out = new Float32Array(samples.length);
  const noise = triangular();
  const taps = shaper().map((c, i) => c * shaping ** (i + 1));
  const past = taps.map(() => 0);
  for (let i = 0; i < samples.length; i++) {
    let want = samples[i] * half;
    if (shaping) for (let k = 0; k < TAPS; k++) want -= taps[k] * past[k];
    const got = Math.min(half - 1, Math.max(-half, Math.round(want + dither * noise[i % LENGTH])));
    if (shaping) {
      // Ignore what clipping did, or the mistakes would feed on themselves.
      const mistake = Math.max(-2, Math.min(2, got - want));
      past.pop();
      past.unshift(mistake);
    }
    out[i] = got / half;
  }
  return out;
}

// --- measuring ---------------------------------------------------------------

const hann = n => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
let SIZE = 4096, WINDOW = hann(SIZE);

let turns;  // cosines and sines for the last size used
/** In-place fast Fourier transform. Length must be a power of two. */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  if (turns?.length !== n) {
    turns = Float64Array.from({ length: n }, (_, i) =>
      (i % 2 ? Math.sin : Math.cos)((-2 * Math.PI * (i >> 1)) / n));
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, skip = (n / len) * 2;
    for (let from = 0; from < n; from += len) {
      for (let k = 0; k < half; k++) {
        const c = turns[k * skip], s = turns[k * skip + 1];
        const i = from + k, j = i + half;
        const x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c;
        re[j] = re[i] - x; im[j] = im[i] - y;
        re[i] += x; im[i] += y;
      }
    }
  }
}

/**
 * The power at each pitch around `centre`, averaged over a few overlapping
 * stretches. Entry i is at hertz(i). A full-volume tone peaks at 1.
 */
export function spectrum(at, length, centre, stretches = 6) {
  const total = new Float64Array(SIZE / 2);
  const first = Math.round(centre - ((stretches + 1) * SIZE) / 4);
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  for (let s = 0; s < stretches; s++) {
    for (let i = 0; i < SIZE; i++) {
      const j = (((first + (s * SIZE) / 2 + i) % length) + length) % length;
      re[i] = at(j) * WINDOW[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let i = 0; i < total.length; i++) total[i] += (re[i] ** 2 + im[i] ** 2) * (4 / SIZE) ** 2;
  }
  return total.map(v => v / stretches);
}

export const hertz = i => (i * RATE) / SIZE;
export const dB = power => 10 * Math.log10(Math.max(1e-12, power));

/** The quietest level ears can hear at each pitch, in dB (Terhardt, 1979). */
const threshold = f => {
  const k = f / 1000;
  return 3.64 * k ** -0.8 - 6.5 * Math.exp(-0.6 * (k - 3.3) ** 2) + 1e-3 * k ** 4;
};

/**
 * How well ears hear a faint sound at a pitch, as a power, next to 1,000 Hz.
 * The usual A-weighting is made for louder sounds. It rates very high pitches as
 * far more audible than they are in a faint hiss.
 */
export const hearing = f => 10 ** ((threshold(1000) - threshold(f)) / 10);

/** A-weighting, the usual measure of how loud each pitch sounds, as a power. */
const weight = f => {
  const q = f * f;
  const a = (12194 ** 2 * q * q) / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2));
  return (1.2589 * a) ** 2;
};

const LOOKS = 40;
/**
 * Roughly how loud a whole sound is, as a power, from short looks spread evenly
 * along it. For matching two sounds. soft: as heard through Soften highs.
 */
export function loudness(samples, soft = false) {
  let total = 0;
  for (let n = 0; n < LOOKS; n++) {
    const power = spectrum(j => samples[j], samples.length, ((n + 0.5) / LOOKS) * samples.length, 1);
    for (let i = 1; i < power.length; i++) {
      total += power[i] * weight(hertz(i)) * (soft ? softened(hertz(i)) : 1);
    }
  }
  return total / LOOKS;
}

/** Where Soften highs starts to turn pitches down, in Hz. */
export const SOFT = 10000;

/**
 * How much power Soften highs lets through at a pitch, 0-1. This is the same
 * fourth-order Butterworth filter that player.js plays through.
 */
export function softened(f) {
  if (SOFT >= RATE / 2) return 1;  // nothing that high to turn down
  const warp = v => Math.tan((Math.PI * Math.min(v, RATE * 0.4999)) / RATE);
  return 1 / (1 + (warp(f) / warp(SOFT)) ** 8);
}

/** How loud the difference between two sounds is: { plain, heard } in dB. */
export function mistake(original, rounded, centre, soft = false) {
  const power = spectrum(j => rounded[j] - original[j], original.length, centre, 10);
  let plain = 0, heard = 0;
  for (let i = 2; i < power.length; i++) {  // the first two are below any note
    const p = soft ? power[i] * softened(hertz(i)) : power[i];
    plain += p;
    heard += p * hearing(hertz(i));
  }
  // 1.5 allows for how the window spreads each pitch over its neighbours.
  return { plain: dB(plain / 1.5), heard: dB(heard / 1.5) };
}
