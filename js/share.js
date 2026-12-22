// Turn the playground's settings into a short, readable link and back.
//
//   #playground?p=fox&l=plain&r=blue&c=grey&n=2&a=1&s=1.5&d=0.5&q=0
//
// p picture, l and r left and right method, c colours, n how many of them,
// a strength of the dither (0–1), s dot size, d divider (0–1), q squint (0|1).
// A reader's own photo can't travel in a link, so it's left out.
//
// Links come from anywhere, so decode() checks every value and drops or
// clamps anything out of range instead of trusting it.

import { METHODS } from "./methods.js";
import { PALETTES } from "./palettes.js";
import { PICTURES } from "./pictures.js";

const has = (table, key) => key !== null && Object.hasOwn(table, key);
const NUMBERS = { n: ["count", 2, 32, 0], a: ["noise", 0, 1, 2], s: ["dot", 0.5, 8, 1], d: ["split", 0, 1, 2] };

export function encode(state) {
  const p = new URLSearchParams();
  if (has(PICTURES, state.picture)) p.set("p", state.picture);
  p.set("l", state.left);
  p.set("r", state.right);
  p.set("c", state.palette);
  for (const [k, [key, , , places]] of Object.entries(NUMBERS)) p.set(k, String(+state[key].toFixed(places)));
  p.set("q", state.blur ? "1" : "0");
  return p.toString();
}

/** The part after "?" to the settings it holds. Anything invalid is left out. */
export function decode(query) {
  const p = new URLSearchParams(query), out = {};
  if (has(PICTURES, p.get("p"))) out.picture = p.get("p");
  if (has(METHODS, p.get("l"))) out.left = p.get("l");
  if (has(METHODS, p.get("r"))) out.right = p.get("r");
  if (p.get("c") === "grey" || has(PALETTES, p.get("c"))) out.palette = p.get("c");
  for (const [k, [key, min, max, places]] of Object.entries(NUMBERS)) {
    const v = parseFloat(p.get(k));
    if (Number.isFinite(v)) out[key] = +Math.min(max, Math.max(min, v)).toFixed(places);
  }
  if (p.has("q")) out.blur = p.get("q") === "1";
  return out;
}
