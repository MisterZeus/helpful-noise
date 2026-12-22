// The playground: any picture, any two methods, in greys or colours, with a
// link to share the result. Other sections can send their setup here.

import { percent } from "./demo.js";
import { shades } from "./dither.js";
import { PaletteSection } from "./more-pictures.js";
import { PALETTES } from "./palettes.js";
import { PictureSection } from "./picture-sections.js";
import { decode, encode } from "./share.js";

const PREFIX = "#playground?";
const grey = PictureSection.prototype;  // how the black-and-white sections work

export class PlaygroundSection extends PaletteSection {
  build(stage) {
    super.build(stage);
    const row = document.createElement("div");
    row.className = "share";
    row.innerHTML = `
      <input type="text" readonly aria-label="Link to this setup">
      <span class="share-status" role="status"></span>
      <p class="share-note" hidden>Your own photo stays on your device, so the link opens with the fox instead.</p>`;
    stage.append(row);
    this.link = row.querySelector("input");
    const status = row.querySelector(".share-status");
    const copy = this.button(row, "Copy link", async () => {
      try {
        await navigator.clipboard.writeText(this.link.value);
        status.textContent = "Copied!";
      } catch {
        this.link.select();  // copying can be blocked: leave it ready to copy by hand
        status.textContent = "Select and copy the link";
      }
      setTimeout(() => (status.textContent = ""), 2500);
    });
    row.prepend(copy);
    this.link.addEventListener("focus", () => this.link.select());
  }

  controlList() {
    const list = super.controlList();
    const at = key => list.findIndex(d => d.key === key);
    const palette = list[at("palette")];
    palette.options = [["grey", "Black, white and greys"], ...palette.options];
    list.splice(at("count") + 1, 0,
      { kind: "range", key: "noise", label: "Strength", min: 0, max: 1, step: 0.01, format: percent });
    list[at("dot")] = { ...list[at("dot")], min: 0.5 };
    return list;
  }

  get isGrey() { return this.state.palette === "grey"; }

  ready(size) {
    if (this.dots && !this.dots.light !== !this.isGrey) this.dots = null;  // changed between grey and colour
    return super.ready(size);
  }
  prepare(cols, rows) { return this.isGrey ? grey.prepare.call(this, cols, rows) : super.prepare(cols, rows); }
  settings() { return [...super.settings(), this.state.count, this.state.noise]; }
  apply(name, d) { return this.isGrey ? grey.apply.call(this, name, d) : super.apply(name, d); }
  report(...args) { return this.isGrey ? grey.report.apply(this, args) : super.report(...args); }
  put(...args) { return this.isGrey ? grey.put.apply(this, args) : super.put(...args); }
  finish(d) {
    if (this.isGrey) grey.finish.call(this, d);
    else super.finish(d);
    this.showColours(this.colours(d));
  }
  colours(d) { return this.isGrey ? Array.from(shades(this.state.count), s => [s, s, s]) : super.colours(d); }

  // --- links -----------------------------------------------------------------

  touched() {
    super.touched();
    this.used = true;
  }

  draw() {
    super.draw();
    this.updateLink();
  }

  updateLink() {
    const hash = PREFIX + encode(this.state);
    this.link.value = location.href.split("#")[0] + hash;
    this.$(".share-note").hidden = this.state.picture !== "own";
    if (!this.used) return;  // leave the address alone until the reader joins in
    clearTimeout(this.hashTimer);
    this.hashTimer = setTimeout(() => history.replaceState(null, "", hash), 300);
  }

  /** Start from the playground's own settings, then apply these. */
  loadState(partial) {
    this.touched();
    Object.assign(this.state, this.initial, partial);
    this.sync();
    this.load();
    this.updateLink();
  }

  /** Follow a link in the address bar. Returns whether there was one. */
  loadFromAddress() {
    if (!location.hash.startsWith(PREFIX)) return false;
    this.loadState(decode(location.hash.slice(PREFIX.length)));
    return true;
  }
}

/** Another section's settings, as far as the playground has them. */
export function forPlayground({ picture = "gradient", left = "plain", right = "random", split = 0.5,
  count = 2, noise = 1, dot = 1.5, blur = false, palette = "grey" }) {
  const still = { frames: "blue", average: "original" };  // section 9's moving methods
  const pair = [still[left] ?? left, still[right] ?? right];
  // Its opening pair would turn into the same method twice: show one plain.
  if (pair[0] === pair[1] && left !== right) pair[left in still ? 0 : 1] = "plain";
  return {
    picture, split, count, noise, dot, blur,
    left: pair[0],
    right: pair[1],
    palette: palette in PALETTES ? palette : "grey",
  };
}
