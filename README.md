# Helpful Noise

A scrollable, interactive web page about dithering: why adding a little noise
before rounding keeps detail that rounding alone would destroy. Sibling to
[Colour Dots](https://github.com/MisterZeus/colour-dots).

See [PLAN.md](PLAN.md) for the plan. Sections 1 and 2 are drafted.

No build step. ES modules need HTTP, so to run it locally:

```sh
python3 -m http.server
# then open http://localhost:8000
```

MIT licence. See [LICENSE](LICENSE).
