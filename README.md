# Helpful Noise

A scrollable, interactive web page about dithering: why adding a little noise
before rounding keeps detail that rounding alone would destroy. Sibling to
[Colour Dots](https://github.com/MisterZeus/colour-dots).

See [PLAN.md](PLAN.md) for the plan. All 16 sections and
the playground are built. Live at <https://greeky.org/helpful-noise/>; pushing to `main` publishes.

No build step. ES modules need HTTP, so to run it locally:

```sh
python3 -m http.server
# then open http://localhost:8000
```

## Code layout

| File | Role |
|---|---|
| `js/main.js` | What each section starts with |
| `js/demo.js` | Shared by all sections: state, controls, Reset, Animate!, Squint, painting dots |
| `js/section.js` | Sections 1 and 2: one flat grey |
| `js/picture-sections.js` | Section 3's gradient, and the photo with a divider (sections 4 to 7) |
| `js/pattern-sections.js` | The small demos in sections 5 to 7 |
| `js/more-pictures.js` | Sections 8 to 10: colours, dither over time, JPEG |
| `js/sound-sections.js` | Sections 11 and 12: hearing and seeing a rounded sound |
| `js/blind-test.js` | Section 13: a blind listening test |
| `js/machines.js`, `js/machine-maths.js` | Sections 14 to 16: thermometer, laser gyroscope, sticky gears |
| `js/sound.js`, `js/player.js` | Making, rounding and measuring sound; playing and recording it |
| `js/own-photo.js` | Keeps the reader's photo on their device for 24 hours |
| `js/playground.js`, `js/share.js` | The playground, and its links |
| `js/address.js` | The address bar, and staying put after a refresh |
| `js/palettes.js` | Colour palettes, and rounding to them |
| `js/methods.js` | Every way of rounding a picture, by name |
| `js/patterns.js`, `js/blue-noise.js` | Bayer, halftone and blue-noise tiles |
| `js/dither.js` | The maths: noise, rounding, error diffusion, measuring the mistake |
| `js/pictures.js` | Loads photos (bundled or the reader's own), draws the ball, shrinks to dots |
| `js/hero.js` | The title emerging from noise |
| `js/controls.js`, `js/drift.js`, `js/abbr-tips.js`, `js/csp-report.js` | Shared with Colour Dots |

## Checks

`tests/check.py` opens the page in Chrome and checks its layout at four widths,
every method, links, sound, the blind test and the machines. It takes about
three minutes, and says which checks failed.

```sh
pip install playwright        # once; it uses the Chrome you already have
python3 tests/check.py        # all of them
python3 tests/check.py blind  # only checks with "blind" in their name
```

It can't judge how anything sounds or looks, and it only tries Chrome. Test on
a real phone too.

## Licence

[Mozilla Public License 2.0](LICENSE). The photos in `photos/` are in the
public domain; sources are in [PLAN.md](PLAN.md).
