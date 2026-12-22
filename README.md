# Helpful Noise

A scrollable, interactive web page about dithering: why adding a little noise
before rounding keeps detail that rounding alone would destroy. Sibling to
[Colour Dots](https://github.com/MisterZeus/colour-dots).

See [PLAN.md](PLAN.md) for the plan. Sections 1 to 4 are
built: one grey, noise, a gradient and photos.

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
| `js/picture-sections.js` | Sections 3 and 4: the gradient, the photo and its divider |
| `js/dither.js` | The maths: noise, rounding, measuring the mistake |
| `js/pictures.js` | Loads photos (bundled or the reader's own), draws the ball, shrinks to dots |
| `js/hero.js` | The title emerging from noise |
| `js/controls.js`, `js/drift.js`, `js/abbr-tips.js`, `js/csp-report.js` | Shared with Colour Dots |

## Licence

[Mozilla Public License 2.0](LICENSE). The photos in `photos/` are in the
public domain; sources are in [PLAN.md](PLAN.md).
