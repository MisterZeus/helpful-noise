// The playground: one tab for pictures, one for sound. Any two picture methods
// side by side, or any version of a sound, with a link to share the result.
// Other sections can send their setup here.

import { percent } from "./demo.js";
import { shades } from "./dither.js";
import { PaletteSection } from "./more-pictures.js";
import { PALETTES } from "./palettes.js";
import { PictureSection } from "./picture-sections.js";
import { decode, decodeSound, encode, encodeSound, isSound } from "./share.js";
import { SoundSection } from "./sound-sections.js";

const PREFIX = "#playground?";
const grey = PictureSection.prototype;  // how the black-and-white sections work

// --- links ---------------------------------------------------------------------

let hashTimer;  // shared, so a tab left behind can't overwrite the address

/** The Copy link row under a demo. */
class LinkRow {
  /** getQuery gives the part after "?"; hasOwn says if the reader's own file is in use. */
  constructor(demo, { getQuery, hasOwn, note }) {
    Object.assign(this, { getQuery, hasOwn });
    this.used = false;  // leave the address alone until the reader joins in
    const row = document.createElement("div");
    row.className = "share";
    row.innerHTML = `
      <input type="text" readonly aria-label="Link to this setup">
      <span class="share-status" role="status"></span>
      <p class="share-note" hidden>${note}</p>`;
    demo.stage.append(row);
    this.link = row.querySelector("input");
    this.note = row.querySelector(".share-note");
    const status = row.querySelector(".share-status");
    row.prepend(demo.button(row, "Copy link", async () => {
      try {
        await navigator.clipboard.writeText(this.link.value);
        status.textContent = "Copied!";
      } catch {
        this.link.select();  // copying can be blocked: leave it ready to copy by hand
        status.textContent = "Select and copy the link";
      }
      setTimeout(() => (status.textContent = ""), 2500);
    }));
    this.link.addEventListener("focus", () => this.link.select());
  }

  update() {
    const hash = PREFIX + this.getQuery();
    this.link.value = location.href.split("#")[0] + hash;
    this.note.hidden = !this.hasOwn();
    if (!this.used) return;
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => history.replaceState(null, "", hash), 300);
  }
}

// --- the picture tab ---------------------------------------------------------

class PicturePlayground extends PaletteSection {
  build(stage) {
    super.build(stage);
    this.links = new LinkRow(this, {
      getQuery: () => encode(this.state),
      hasOwn: () => this.state.picture === "own",
      note: "Your own photo stays on your device, so the link opens with the fox instead.",
    });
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
  settings(side) { return [...super.settings(side), this.state.count, this.state.noise]; }
  apply(name, d, side) { return this.isGrey ? grey.apply.call(this, name, d) : super.apply(name, d, side); }
  report(...args) { return this.isGrey ? grey.report.apply(this, args) : super.report(...args); }
  put(...args) { return this.isGrey ? grey.put.apply(this, args) : super.put(...args); }
  finish(d) {
    if (this.isGrey) grey.finish.call(this, d);
    else super.finish(d);
    this.showColours(this.colours(d));
  }
  colours(d) { return this.isGrey ? Array.from(shades(this.state.count), s => [s, s, s]) : super.colours(d); }

  touched() {
    super.touched();
    this.links.used = true;
  }

  draw() {
    if (!this.stage.offsetParent) return;  // in the tab that isn't showing
    super.draw();
    this.links.update();
  }

  /** Start from the playground's own settings, then apply these. */
  loadState(partial) {
    this.touched();
    Object.assign(this.state, this.initial, partial);
    this.sync();
    this.load();
    this.links.update();
  }
}

// --- the sound tab -------------------------------------------------------------

class SoundPlayground extends SoundSection {
  build(stage) {
    super.build(stage);
    this.links = new LinkRow(this, {
      getQuery: () => encodeSound(this.state),
      hasOwn: () => this.state.sound === "own",
      note: "Your own sound stays on your device, so the link opens with the little tune instead.",
    });
  }

  changed(key) {
    this.links.used = true;
    super.changed(key);
  }

  draw() {
    if (!this.stage.offsetParent) return;  // in the tab that isn't showing
    super.draw();
    this.links.update();
  }

  loadState(partial) {
    this.links.used = true;
    super.loadState({ ...this.initial, ...partial, volume: this.state.volume });
    this.links.update();
  }
}

// --- both together -----------------------------------------------------------------

export class Playground {
  constructor(root, config) {
    const box = document.createElement("div");
    box.className = "stages";
    box.innerHTML = `
      <div class="tabs" role="tablist" aria-label="What to play with">
        <button type="button" role="tab" id="tab-picture" aria-controls="panel-picture">Picture</button>
        <button type="button" role="tab" id="tab-sound" aria-controls="panel-sound">Sound</button>
      </div>
      <div role="tabpanel" id="panel-picture" aria-labelledby="tab-picture"></div>
      <div role="tabpanel" id="panel-sound" aria-labelledby="tab-sound"></div>`;
    root.append(box);
    const panel = name => box.querySelector(`#panel-${name}`);
    this.tabs = {
      picture: { tab: box.querySelector("#tab-picture"), panel: panel("picture"), demo: new PicturePlayground(panel("picture"), config.picture) },
      sound: { tab: box.querySelector("#tab-sound"), panel: panel("sound"), demo: new SoundPlayground(panel("sound"), config.sound) },
    };
    const names = Object.keys(this.tabs);
    names.forEach((name, i) => {
      const { tab } = this.tabs[name];
      tab.addEventListener("click", () => this.choose(name));
      tab.addEventListener("keydown", e => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const other = names[(i + 1) % names.length];  // there are only two
        this.choose(other);
        this.tabs[other].tab.focus();
      });
    });
    this.show("picture");
  }

  show(name) {
    for (const [key, { tab, panel, demo }] of Object.entries(this.tabs)) {
      const on = key === name;
      tab.setAttribute("aria-selected", on);
      tab.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
      if (!on) demo.stop();
    }
  }

  /** The reader picked a tab: the address follows it. */
  choose(name) {
    this.show(name);
    const { links } = this.tabs[name].demo;
    links.used = true;
    links.update();
  }

  /** Take over another section's settings. */
  open(state) {
    const name = "sound" in state ? "sound" : "picture";
    this.show(name);
    this.tabs[name].demo.loadState(name === "sound" ? fromSound(state) : fromPicture(state));
  }

  /** Follow a link in the address bar. Returns whether there was one. */
  loadFromAddress() {
    if (!location.hash.startsWith(PREFIX)) return false;
    const query = location.hash.slice(PREFIX.length);
    const sound = isSound(query);
    this.show(sound ? "sound" : "picture");
    if (sound) this.tabs.sound.demo.loadState(decodeSound(query));
    else this.tabs.picture.demo.loadState(decode(query));
    return true;
  }
}

const fromSound = ({ sound, method, bits, dither, shaping = 1, at, match = true, soft = false }) =>
  ({ sound, method, bits, dither, shaping, at, match, soft });

/** Another section's settings, as far as the playground has them. */
function fromPicture({ picture = "gradient", left = "plain", right = "random", split = 0.5,
  count = 2, noise = 1, dot = 1.5, blur = false, palette = "grey", leftMix = "careful", rightMix = "careful" }) {
  const still = { frames: "blue", average: "original" };  // section 9's moving methods
  const pair = [still[left] ?? left, still[right] ?? right];
  // Its opening pair would turn into the same method twice: show one plain.
  if (pair[0] === pair[1] && left !== right) pair[left in still ? 0 : 1] = "plain";
  return {
    picture, split, count, noise, dot, blur, leftMix, rightMix,
    left: pair[0],
    right: pair[1],
    palette: palette in PALETTES ? palette : "grey",
  };
}
