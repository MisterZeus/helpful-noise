// The simulations behind sections 13 to 15. Each works out a whole run at once,
// so moving a slider redraws the full chart straight away, and Play replays it.

import { random } from "./dither.js";

export const SECONDS = 20;
export const FRAMES = 1200;  // points kept per run, for drawing

// --- section 13: a thermometer that only knows whole degrees -------------------

export const READINGS = 200;

/**
 * temperature is the true one, in degrees. noise is how far each reading may be
 * nudged in all, in degrees: 1 is one whole step. With warming, the room gains
 * 2 degrees over the run. Returns { truth, reading, average } per reading, where
 * the average covers everything so far, or the last 40 in a warming room.
 */
export function readThermometer({ temperature, noise, warming }) {
  const next = random(31);
  const truth = [], reading = [], average = [];
  const span = warming ? 40 : READINGS;
  let sum = 0;
  for (let i = 0; i < READINGS; i++) {
    truth.push(temperature + (warming ? (2 * i) / (READINGS - 1) : 0));
    reading.push(Math.round(truth[i] + noise * (next() - 0.5)));
    sum += reading[i] - (i >= span ? reading[i - span] : 0);
    average.push(sum / Math.min(i + 1, span));
  }
  return { truth, reading, average };
}

// --- section 14: a ring laser gyroscope ----------------------------------------

export const LOCK = 1;            // degrees per second: slower turns than this read as none
export const SHAKES = 3;          // shakes per second here. Real ones manage about 400
const MOST_SHAKE = 15;            // fastest turning while shaking, in degrees per second
const FRINGES = 50;               // radians of beat between the beams per degree turned

/**
 * The two beams' beat, by Adler's equation: they drift apart as the gyro turns,
 * but scattered light pulls them back together with a strength of LOCK.
 * turn is in degrees per second and shake is 0 to 1. The shake varies a little in
 * size at random, as in real gyros, so that small errors don't add up.
 * Returns { real, measured, wobble }, in degrees, with the shake taken out of both.
 */
export function runGyro({ turn, shake }) {
  const steps = 200, dt = SECONDS / (FRAMES * steps);
  const next = random(41);
  const real = [0], measured = [0], wobble = [0];
  let beat = 0, shaken = 0, size = 1, shakePhase = 0;
  for (let f = 1; f <= FRAMES; f++) {
    for (let s = 0; s < steps; s++) {
      const before = shakePhase;
      shakePhase += 2 * Math.PI * SHAKES * dt;
      // Pick a new size as the shaking passes through a standstill.
      if (Math.floor(shakePhase / Math.PI + 0.5) !== Math.floor(before / Math.PI + 0.5)) size = 0.75 + 0.5 * next();
      const shaking = shake * MOST_SHAKE * size * Math.cos(shakePhase);
      beat += FRINGES * (turn + shaking - LOCK * Math.sin(beat)) * dt;
      shaken += shaking * dt;
    }
    real.push(turn * f * steps * dt);
    measured.push(beat / FRINGES - shaken);
    wobble.push(shaken);
  }
  return { real, measured, wobble };
}

// --- section 15: a dial that sticks --------------------------------------------

const GRIP = 6;        // how far behind the dial falls before it breaks free, in degrees
const DRAG = 2.5;      // how hard it drags once it's moving, in the same terms
const SPRING = 400;    // the springiness of the shaft
const DAMPING = 14;
const BUZZ = 30;       // vibrations per second

/**
 * A dial driven through a slightly springy shaft. It stays stuck until the
 * shaft has wound up by GRIP, then slips. Vibration adds a push that keeps
 * changing direction, so the dial is never still long enough to stick.
 * speed is in degrees per second and vibration is 0 to 1.
 * Returns { driven, dial }, in degrees.
 */
export function runGears({ speed, vibration }) {
  const steps = 100, dt = SECONDS / (FRAMES * steps);
  const driven = [0], dial = [0];
  let x = 0, v = 0, stuck = true, t = 0;
  for (let f = 1; f <= FRAMES; f++) {
    for (let s = 0; s < steps; s++) {
      t += dt;
      const push = SPRING * (speed * t - x) + SPRING * 2 * GRIP * vibration * Math.sin(2 * Math.PI * BUZZ * t);
      if (stuck && Math.abs(push) <= SPRING * GRIP) continue;
      const way = stuck ? Math.sign(push) : Math.sign(v) || Math.sign(push);
      stuck = false;
      const was = v;
      v += (push - SPRING * DRAG * way - DAMPING * v) * dt;
      if (was !== 0 && was * v <= 0) {  // it has come to a stop
        v = 0;
        stuck = true;
      }
      x += v * dt;
    }
    driven.push(speed * t);
    dial.push(x);
  }
  return { driven, dial };
}

/** The average size of the gap between two runs. */
export const gap = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
