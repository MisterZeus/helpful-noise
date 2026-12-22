// Slow, out-of-step sine waves for animated settings ("drift"), shared by
// the header (hero.js) and each section's Animate! button (section.js).
// Periods are in seconds and don't line up, so the motion never quite repeats.

export const ANGLE_PERIOD = 69;
export const SPACING_PERIOD = 36;
export const RADIUS_PERIODS = [18, 24, 28, 33];
export const ALPHA_PERIOD = 21;

/** A sine wave from -1 to 1, `period` seconds long, at time t. */
export const wave = (t, period, phase = 0) => Math.sin((2 * Math.PI * t) / period + phase);
