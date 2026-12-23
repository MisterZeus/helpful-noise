// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here. A section with more
// than one demo is a list, with a title for each.

import { keepPlace, openedAfresh, watchPlayground } from "./address.js";
import { GreySection } from "./section.js";
import { PictureSection, RampSection } from "./picture-sections.js";
import { JpegSection, LampDemo, PaletteSection, TimeSection } from "./more-pictures.js";
import { GearsDemo, GyroDemo, ThermometerDemo } from "./machines.js";
import { upTo } from "./methods.js";
import { NoisePair, PatternDemo, StepDemo } from "./pattern-sections.js";
import { Playground } from "./playground.js";
import { restoreOwnPhoto } from "./pictures.js";
import { BlindTest } from "./blind-test.js";
import { SoundSection } from "./sound-sections.js";
import { initHero } from "./hero.js";
import { initAbbrTips } from "./abbr-tips.js";

const SECTIONS = {
  "one-value": {
    type: GreySection,
    caption: "Black or white only",
    state: { grey: 0.3 },
    controls: ["grey"],
  },
  "add-noise": {
    type: GreySection,
    caption: "Noise, then rounding",
    state: { grey: 0.3, noise: 1 },
    controls: ["grey", "noise", "zoom", "blur"],
    newNoise: true,
  },
  gradient: {
    type: RampSection,
    state: { count: 4, noise: 1, dot: 2, blur: false },
  },
  picture: {
    type: PictureSection,
    methods: upTo("random"),
    noise: true,  // show the Noise slider
    state: { picture: "fox", left: "plain", right: "random", split: 0.5, count: 2, noise: 1, dot: 1.5, blur: false },
  },
  patterns: [{
    type: PatternDemo,
    title: "How a pattern fills up",
    state: { pattern: "bayer4", grey: 0.3 },
  }, {
    type: PictureSection,
    title: "On a picture",
    methods: upTo("halftone"),
    state: { picture: "fox", left: "random", right: "bayer8", split: 0.5, count: 2, dot: 1.5, blur: false },
  }],
  diffusion: [{
    type: StepDemo,
    title: "One dot at a time",
    state: { method: "floyd" },
  }, {
    type: PictureSection,
    title: "On a picture",
    methods: upTo("atkinson"),
    state: { picture: "fox", left: "bayer8", right: "floyd", split: 0.5, count: 2, dot: 1.5, blur: false },
  }],
  "blue-noise": [{
    type: NoisePair,
    title: "The same grey, two kinds of noise",
    state: { grey: 0.2, dot: 2, blur: false },
  }, {
    type: PictureSection,
    title: "On a picture",
    methods: upTo("blue"),
    state: { picture: "fox", left: "random", right: "blue", split: 0.5, count: 2, dot: 1.5, blur: false },
  }],
  colours: {
    type: PaletteSection,
    methods: upTo("blue"),
    state: { picture: "mountains", left: "plain", leftMix: "careful", right: "blue", rightMix: "careful", palette: "picked", count: 8, split: 0.5, dot: 1.5, blur: false },
  },
  time: [{
    type: LampDemo,
    title: "One light",
    state: { grey: 0.3, speed: 6 },
  }, {
    type: TimeSection,
    title: "A whole screen of them",
    methods: upTo("blue"),
    state: { picture: "fox", left: "blue", right: "frames", split: 0.5, count: 4, speed: 30, dot: 1.5, blur: false },
  }],
  jpeg: {
    type: JpegSection,
    methods: upTo("blue"),
    state: { picture: "sea", left: "original", right: "blue", split: 0.5, count: 4, quality: 40, match: false, dot: 1.5 },
  },
  hear: {
    type: SoundSection,
    versions: ["original", "plain", "dither"],
    state: { sound: "fade", method: "plain", bits: 6, dither: 1, at: 0.25, volume: 0.5, match: true, soft: false },
  },
  shaping: {
    type: SoundSection,
    versions: ["original", "plain", "dither", "shaped"],
    own: true,          // the reader can use a file or the microphone
    showHearing: true,  // mark the pitches ears hear best
    leastBits: 4,       // with fewer, the moved noise is far too big to fit
    state: { sound: "tune", method: "shaped", bits: 8, dither: 1, shaping: 1, at: 0.3, volume: 0.5, match: true, soft: false },
  },
  blind: {
    type: BlindTest,
    versions: ["plain", "dither", "shaped"],
    own: true,
    state: { sound: "tune", method: "dither", bits: 4, dither: 1, shaping: 1, at: 0, volume: 0.5, match: true, soft: false },
  },
  // The machines start without their noise, so readers see the trouble first.
  thermometer: { type: ThermometerDemo, state: { temperature: 20.3, noise: 0, warming: false } },
  gyroscope: { type: GyroDemo, state: { turn: 0.5, shake: 0 } },
  gears: { type: GearsDemo, state: { speed: 2, vibration: 0 } },
  playground: {
    picture: {
      methods: upTo("blue"),
      state: { picture: "fox", left: "plain", leftMix: "careful", right: "blue", rightMix: "careful", palette: "grey", count: 2, noise: 1, split: 0.5, dot: 1.5, blur: false },
    },
    sound: {
      versions: ["original", "plain", "dither", "shaped"],
      own: true,
      showHearing: true,
      state: { sound: "tune", method: "dither", bits: 8, dither: 1, shaping: 1, at: 0, volume: 0.5, match: true, soft: false },
    },
  },
};

let playground;

// Glide to the playground, unless the reader asks for reduced motion. Keyboard
// focus moves too, so Tab carries on from its controls.
function showPlayground() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("playground-heading").focus({ preventScroll: true });
  const target = document.getElementById("playground");
  target.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  // Sections passed on the way can still change height a little as they draw.
  // Once the glide stops, finish the job, unless the reader has taken over.
  let before = null, over = false;
  const stop = () => (over = true);
  const taps = ["wheel", "touchstart", "pointerdown", "keydown"];
  taps.forEach(e => addEventListener(e, stop, { once: true, passive: true }));
  const settle = () => {
    const top = Math.round(target.getBoundingClientRect().top);
    if (over || (top === before && Math.abs(top) <= 2)) {
      taps.forEach(e => removeEventListener(e, stop));
      return;
    }
    if (top === before) target.scrollIntoView({ behavior: "auto", block: "start" });
    before = top;
    setTimeout(settle, 150);
  };
  setTimeout(settle, 150);
  setTimeout(stop, 5000);
}

function openInPlayground(state) {
  playground.open(state);
  showPlayground();
}

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  if (root.id === "playground") {
    playground = new Playground(root, config);
    continue;
  }
  if (!Array.isArray(config)) {
    new config.type(root, { ...config, openInPlayground });
    continue;
  }
  const box = document.createElement("div");
  box.className = "stages";
  root.append(box);
  for (const c of config) {
    const title = document.createElement("h3");
    title.textContent = c.title;
    box.append(title);
    new c.type(box, { ...c, openInPlayground });
  }
}
restoreOwnPhoto();
if (playground.loadFromAddress() && openedAfresh()) document.getElementById("playground").scrollIntoView();
window.addEventListener("hashchange", () => { if (playground.loadFromAddress()) showPlayground(); });
watchPlayground(document.getElementById("playground"));
keepPlace();
initAbbrTips({ focusable: ".text abbr" });
