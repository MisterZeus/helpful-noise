// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here.

import { GreySection } from "./section.js";
import { PictureSection, RampSection } from "./picture-sections.js";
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
    state: { picture: "fox", against: "plain", split: 0.5, count: 2, noise: 1, dot: 1.5, blur: false },
  },
};

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  new config.type(root, config);
}
initAbbrTips({ focusable: ".text abbr" });
