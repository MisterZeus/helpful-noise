# CLAUDE.md

Helpful Noise is a scrollable, interactive page that teaches dithering. Read
[PLAN.md](PLAN.md) for the sections, decisions and milestones, and record new
decisions there. [README.md](README.md) has the code map.

- No build step. Serve the folder (`python3 -m http.server`); ES modules don't load from `file://`.
- Style, controls and conventions follow MisterZeus/colour-dots. Keep `abbr-tips.js`, `address.js`, `csp-report.js` and `controls.js` in step with it.
- Work in amounts of light (0-1, linear), not sRGB numbers, so the average of the dots matches the original.
- Dots are whole screen pixels. Never let the browser resample a canvas.
- The page has a strict Content-Security-Policy: no inline styles or scripts in HTML. Set styles from JS.
- Anything that moves needs a way to stop it and stays still under `prefers-reduced-motion`. No large area may flash more than three times a second. A demo that flickers sets `get flashes()` to true, which shows the yellow warning to the left of its Play button.
- Readers' photos and sounds stay on their device. A photo is kept in local storage for 24 hours, then removed; sounds aren't kept.
- British spelling, plain language, short sentences. Explain terms with `<abbr title>`.
- A new module needs a `modulepreload` line in `index.html`. Make anything slow when it's first needed (`arrive()` or `draw()`), never while the page loads.
- Run `python3 tests/check.py` before pushing. It checks 320, 390, 768 and 1200 px for console errors and sideways scrolling, and much more. Add a check with each new feature.
