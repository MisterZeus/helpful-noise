// Turn the playground's settings into a short, readable link and back.
//
//   #playground?p=fox&l=plain&r=blue&c=grey&n=2&a=1&s=1.5&d=0.5&q=0
//
// p picture, l and r left and right method, c colours, n how many of them,
// x and y left and right mixing (left out when careful), a strength of the dither (0–1), s dot size, d divider (0–1), q squint (0|1).
// A sound has its own kind of link:
//
//   #playground?m=sound&f=tune&v=shaped&b=8&a=1&h=1&t=0.3
//
// f sound, v version playing, b bits, a amount of noise (0–1), h shaping (0–1),
// t moment (0–1), s=1 when Soften highs is on,
// l=0 when Match loudness is off. The volume is left out: a link shouldn't make anything loud.
//
// A reader's own photo or sound can't travel in a link, so it's left out.
//
// Links come from anywhere, so decode() checks every value and drops or
// clamps anything out of range instead of trusting it.

import { METHODS } from "./methods.js";
import { MIXINGS, PALETTES } from "./palettes.js";
import { PICTURES } from "./pictures.js";
import { SOUNDS, VERSIONS } from "./sound.js";

const has = (table, key) => key !== null && Object.hasOwn(table, key);
const NUMBERS = { n: ["count", 2, 32, 0], a: ["noise", 0, 1, 2], s: ["dot", 0.5, 8, 1], d: ["split", 0, 1, 2] };

const SOUND_NUMBERS = { b: ["bits", 2, 16, 0], a: ["dither", 0, 1, 2], h: ["shaping", 0, 1, 2], t: ["at", 0, 1, 3] };

function writeNumbers(p, table, state) {
  for (const [k, [key, , , places]] of Object.entries(table)) p.set(k, String(+state[key].toFixed(places)));
}

function readNumbers(p, table, out) {
  for (const [k, [key, min, max, places]] of Object.entries(table)) {
    const v = parseFloat(p.get(k));
    if (Number.isFinite(v)) out[key] = +Math.min(max, Math.max(min, v)).toFixed(places);
  }
}

export function encode(state) {
  const p = new URLSearchParams();
  if (has(PICTURES, state.picture)) p.set("p", state.picture);
  p.set("l", state.left);
  p.set("r", state.right);
  p.set("c", state.palette);
  if (state.leftMix !== "careful") p.set("x", state.leftMix);
  if (state.rightMix !== "careful") p.set("y", state.rightMix);
  writeNumbers(p, NUMBERS, state);
  p.set("q", state.blur ? "1" : "0");
  return p.toString();
}

/** The part after "?" to the settings it holds. Anything invalid is left out. */
export function decode(query) {
  const p = new URLSearchParams(query), out = {};
  if (has(PICTURES, p.get("p"))) out.picture = p.get("p");
  if (has(METHODS, p.get("l"))) out.left = p.get("l");
  if (has(METHODS, p.get("r"))) out.right = p.get("r");
  if (has(MIXINGS, p.get("x"))) out.leftMix = p.get("x");
  if (has(MIXINGS, p.get("y"))) out.rightMix = p.get("y");
  if (p.get("c") === "grey" || has(PALETTES, p.get("c"))) out.palette = p.get("c");
  readNumbers(p, NUMBERS, out);
  if (p.has("q")) out.blur = p.get("q") === "1";
  return out;
}

export const isSound = query => new URLSearchParams(query).get("m") === "sound";

export function encodeSound(state) {
  const p = new URLSearchParams({ m: "sound" });
  if (has(SOUNDS, state.sound)) p.set("f", state.sound);
  p.set("v", state.method);
  writeNumbers(p, SOUND_NUMBERS, state);
  if (state.soft) p.set("s", "1");
  if (!state.match) p.set("l", "0");
  return p.toString();
}

export function decodeSound(query) {
  const p = new URLSearchParams(query), out = {};
  if (has(SOUNDS, p.get("f"))) out.sound = p.get("f");
  if (has(VERSIONS, p.get("v"))) out.method = p.get("v");
  readNumbers(p, SOUND_NUMBERS, out);
  if (p.has("l")) out.match = p.get("l") !== "0";
  if (p.has("s")) out.soft = p.get("s") === "1";
  return out;
}
