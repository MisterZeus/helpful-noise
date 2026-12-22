// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here. A section with more
// than one demo is a list, with a title for each.

import { GreySection } from "./section.js";
import { PictureSection, RampSection } from "./picture-sections.js";
import { JpegSection, LampDemo, PaletteSection, TimeSection } from "./more-pictures.js";
import { NoisePair, PatternDemo, StepDemo } from "./pattern-sections.js";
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
    against: ["plain", "original"],
    noise: true,  // show the Noise slider
    state: { picture: "fox", against: "plain", method: "random", split: 0.5, count: 2, noise: 1, dot: 1.5, blur: false },
  },
  patterns: [{
    type: PatternDemo,
    title: "How a pattern fills up",
    state: { pattern: "bayer4", grey: 0.3 },
  }, {
    type: PictureSection,
    title: "On a picture",
    against: ["random", "plain", "original"],
    methods: ["bayer2", "bayer4", "bayer8", "halftone"],
    methodLabel: "Pattern",
    state: { picture: "fox", against: "random", method: "bayer8", split: 0.5, count: 2, dot: 1.5, blur: false },
  }],
  diffusion: [{
    type: StepDemo,
    title: "One dot at a time",
    state: { method: "floyd" },
  }, {
    type: PictureSection,
    title: "On a picture",
    against: ["bayer8", "random", "plain", "original"],
    methods: ["floyd", "atkinson"],
    methodLabel: "Method",
    state: { picture: "fox", against: "bayer8", method: "floyd", split: 0.5, count: 2, dot: 1.5, blur: false },
  }],
  "blue-noise": [{
    type: NoisePair,
    title: "The same grey, two kinds of noise",
    state: { grey: 0.2, dot: 2, blur: false },
  }, {
    type: PictureSection,
    title: "On a picture",
    against: ["random", "bayer8", "floyd", "original"],
    state: { picture: "fox", against: "random", method: "blue", split: 0.5, count: 2, dot: 1.5, blur: false },
  }],
  colours: {
    type: PaletteSection,
    against: ["plain", "original"],
    methods: ["blue", "bayer8", "random", "floyd"],
    methodLabel: "Method",
    state: { picture: "mountains", against: "plain", method: "floyd", palette: "picked", count: 8, split: 0.5, dot: 1.5, blur: false },
  },
  time: [{
    type: LampDemo,
    title: "One light",
    state: { grey: 0.3, speed: 6 },
  }, {
    type: TimeSection,
    title: "A whole screen of them",
    against: ["blue", "average", "original"],
    state: { picture: "fox", against: "blue", method: "frames", split: 0.5, count: 4, speed: 30, dot: 1.5, blur: false },
  }],
  jpeg: {
    type: JpegSection,
    against: ["original", "plain"],
    methods: ["blue", "bayer8", "random", "floyd"],
    methodLabel: "Dither",
    state: { picture: "sea", against: "original", method: "blue", split: 0.5, count: 4, quality: 40, match: false, dot: 1.5 },
  },
};

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  if (!Array.isArray(config)) {
    new config.type(root, config);
    continue;
  }
  const box = document.createElement("div");
  box.className = "stages";
  root.append(box);
  for (const c of config) {
    const title = document.createElement("h3");
    title.textContent = c.title;
    box.append(title);
    new c.type(box, c);
  }
}
initAbbrTips({ focusable: ".text abbr" });
