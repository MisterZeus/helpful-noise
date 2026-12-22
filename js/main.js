// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here.

import { GreySection } from "./section.js";
import { initHero } from "./hero.js";
import { initAbbrTips } from "./abbr-tips.js";

const SECTIONS = {
  "one-value": {
    caption: "Black or white only",
    state: { grey: 0.3 },
    controls: ["grey"],
  },
  "add-noise": {
    caption: "Noise, then rounding",
    state: { grey: 0.3, noise: 1 },
    controls: ["grey", "noise", "zoom", "blur"],
    newNoise: true,
  },
};

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  new GreySection(root, SECTIONS[root.dataset.section]);
}
initAbbrTips({ focusable: ".text abbr" });
