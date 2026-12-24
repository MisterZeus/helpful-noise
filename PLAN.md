# Helpful Noise: Project Plan

A scrollable, interactive web page about dithering: why adding a little noise
before rounding keeps detail that rounding alone would destroy. It starts with
one grey value, builds up through images and sound, and ends with machines
that work better when shaken.

> Status: all milestones done. Sections 1–16 and the playground are live, and
> the copy, accessibility and speed were reviewed on 2026-12-22.

Planned address: <https://greeky.org/helpful-noise/>
(repo `MisterZeus/helpful-noise`). Sibling to
[Colour Dots](https://github.com/MisterZeus/colour-dots), whose style, layout
and conventions it follows.

---

## 1. Goals

- **One idea, many places.** Every section shows the same thing: round
  something, see what is lost, add noise, see it come back.
- **Show, don't tell.** Each section has a live demo and a short explanation.
- **Each section builds on the one before.**
- **Plain language**, as in Colour Dots: British spelling, short sentences,
  technical terms explained with `<abbr title="…">`.
- **No build step.** Plain HTML, CSS and JavaScript modules on GitHub Pages.
- **Works on a phone first.**

## 2. Non-goals

- A full catalogue of dithering algorithms.
- A photo or audio editor. The playground is for exploring.
- Formulas or code in the main text.

---

## 3. Decisions

| Question | Decision |
|---|---|
| Name | Helpful Noise |
| Order | Images, then audio, then other uses |
| Release | In stages, publishing each one |
| Depth | Same as Colour Dots |
| Header | The title emerges from noise, once, with a Replay button |
| Licence | Mozilla Public License 2.0 |
| Photos in section 4 | Black and white; colour waits for section 8 |
| Comparing methods | Left and Right method menus, each with every method introduced so far |
| Accent colour | Teal (Colour Dots is red) |
| Pictures | Scenes drawn in code, public-domain photos from Wikipedia (nothing obscene or scary), the reader's own photo |
| Sounds | Generated tones, generated music, the reader's own file or microphone |
| Low bitrate | Its own section, with a live JPEG quality slider |
| Other uses | LEDs and screens, coarse sensors, laser gyroscope, sticky gears |

---

## 4. Page structure

### Stage 1: images

1. **Rounding one value.** A flat grey that may only be shown as black or
   white. It snaps to one or the other, and the original is lost.
   Sliders: grey level.
2. **Add noise first.** The same grey, with random noise added before
   rounding. The share of white pixels now matches the grey.
   Sliders: grey level, noise amount, Step back, Squint.
   Too little noise leaves error. With only black and white, too much also
   pulls every grey towards 50%.
3. **A gradient.** Many greys at once. Rounding gives bands; noise removes
   them. Sliders: number of shades, noise amount.
4. **A picture.** A photo with a before / after divider.
   Menu: scene, photo, or your own.
5. **Ordered patterns.** Replace random noise with a repeating grid of
   thresholds (Bayer). Switch to clustered dots to get halftones, with a link
   to Colour Dots. Menu: grid size.
6. **Passing the mistake along.** Error diffusion on a tiny grid, one pixel
   per step, then on the full picture.
   Buttons: Step, Play. Menu: Floyd–Steinberg, Atkinson.
7. **Blue noise.** Random noise without clumps. White and blue noise side by
   side at the same strength.
8. **Few colours.** Dither with a limited palette, in the style of old
   computers and GIFs. Menu: palette. Slider: number of colours.
9. **Dither over time.** LEDs and screens make in-between shades by
   switching quickly. A slowed-down view shows how. Slider: speed.
   See flicker safety in section 5.
10. **When dither hurts.** Dither fixes too few shades (low bit depth), not
    heavy compression (low bitrate). The same picture is saved as a JPEG with
    and without dither, showing both results and their file sizes.
    Slider: JPEG quality.

An image-only playground closes this stage.

### Stage 2: sound

11. **Hear the rounding.** A tone fades out at low bit depth. It turns harsh,
    then cuts off. With dither it fades smoothly into a soft hiss. Shows the
    waveform and the frequencies. Sliders: bits, dither amount.
12. **Noise shaping.** Move the hiss to pitches the ear notices less: the
    audio cousin of blue noise. Uses generated music, or the reader's file or
    microphone.

13. **Can you really tell?** A blind test: A is the original, B is rounded, X is
    one of them. Starts at 4 bits and gets harder. Added after reading Monty's
    "24/192 Music Downloads" (people.xiph.org/~xiphmont/demo/neil-young.html).

The playground gains a sound tab.

### Stage 3: everywhere else

14. **A coarse sensor.** A thermometer that reads whole degrees only. With a
    little noise, averaging many readings finds the value between the steps.
15. **Laser gyroscope.** At slow turns its two beams lock together and it
    reads zero. Shaking it back and forth recovers the slow turn.
    Sliders: turn rate, shake amount.
16. **Sticky gears.** A dial that sticks, then jumps. Vibration makes it move
    smoothly. Tells the bomber-computer tale as "a WW2 story".

### Always last

17. **Playground.** Image and sound, every setting, with shareable links.
    Links hold settings only, never the reader's photo or sound.

---

## 5. Technical notes

**Reuse from Colour Dots:** `style.css`, `abbr-tips.js`, `csp-report.js`, the
slider and menu builders, the section framework (Reset, Animate!, drawing only
while visible), the link encode / decode approach, and Step back and Squint.
**New:** the picture ditherers, picture sources, the audio engine, the
waveform and frequency displays, and the stage 3 simulations.

- **Correct brightness.** Dither in linear light, as Colour Dots mixes it.
  Otherwise dithered pictures look too bright from a distance.
- **Dark photos.** Every photo is stretched to full contrast and lifted to about
  38% average light before rounding (the original in the comparison too).
- **Sharp pixels.** Draw at whole-number pixel scales. Any browser resizing
  blurs the pattern and ruins the demo.
- **Speed.** Error diffusion can't run in parallel. Keep pictures small
  (about 400 px wide) and move the work to a Web Worker if dragging stutters.
- **Blue noise.** One ready-made 128 × 128 tile (22 KB), made by
  `tools/make-blue-noise.mjs` with the void-and-cluster method.
- **Error diffusion runs left to right on every row.** Simpler to explain than
  alternating, at the cost of a few more worms. Mistakes at the edges are lost.
- **Playground links** (`js/share.js`) hold settings only, and every value read
  from one is checked. The address bar follows along once the reader changes
  something. "Strength" scales the noise, the pattern or the mistake passed on.
- **The address bar and refreshing** (`js/address.js`, the same file in all three
  sibling projects). The address holds the playground's settings only while the playground is on
  screen. A refresh returns to the same section and place; only a link opened afresh jumps to the
  playground. Browsers can't restore the place themselves, as the demos are built while the page loads.
- **Colour.** Error diffusion runs on red, green and blue light. Tiles use Thomas
  Knoll's method: 64 palette colours that average to the one wanted, sorted dark
  to light, with the tile choosing between them. With 16, dark colours came out
  coarse: 64 cut the error from afar by a third on the fixed palettes.
- **Mixing menus.** Seven other ways from Joel Yliluoma's article were measured on
  2026-12-22. Two were added: Simple nudge, as a "before", and Best pair, for its
  look. Three-colour, running average, split and ready-made mixes were left out:
  slower, and no better than Knoll's.
- **Picking a palette.** Plain rounding gets k-means on sRGB numbers. Dithering
  gets colours fitted to the mixes the dither will make (`fitToDither`), in
  linear light and judged in Oklab, with a small penalty for speckle inspired by
  [Joel Yliluoma's article](https://bisqwit.iki.fi/story/howto/dither/jy/).
  Averaged over the three photos at 8 colours, it cut the error from afar by
  about 60%, and made plain rounding about 40% worse, so the page offers both.
  Retuned on 2026-12-23: palettes are now judged with 64-part mixes, as drawn, not
  16. Over 4, 8, 16 and 32 colours that cut the error from afar by 8% with blue
  noise and 10% with Floyd-Steinberg, for 5% more speckle. More rounds or more
  sample colours gained little. The speckle penalty stays at 0.03.
- **Drawing starts late.** A section draws once it is within 1000 px of the
  screen, so ten sections don't all work at page load.
- **JPEG demo.** Use the browser's own encoder. File sizes vary a little
  between browsers, so don't quote exact numbers in the text.
- **The reader's photo is kept for 24 hours** (`js/own-photo.js`): the 4:3 crop,
  about 200 KB, in local storage. It goes when its time runs out, at the next
  visit if the page was closed, or when the reader presses Forget my photo.
- **Reader's files and microphone.** Processed on the device, never uploaded.
  Say so beside the button. Ask for the microphone only when tapped, and never
  play it back live, to avoid feedback.
- **Sound maths** (`js/sound.js`): the device's own sample rate, read when the first
  sound section comes near and named in the text before that text is on screen, so nothing
  jumps (rates above 96,000 Hz are
  halved). Triangular dither two steps wide. The nine-tap noise shaper is worked
  out for that rate from the hearing curve, and may raise the noise by 12 dB at most.
  "As ears hear it" weighs the mistake by the threshold of hearing (Terhardt,
  1979), because A-weighting overrates very high pitches in a faint hiss. All versions are worked out ahead of playing,
  so switching between them carries on from the same moment.
- **Blind test** (`js/blind-test.js`). A level is eight goes, and two wrong ends it.
  Someone guessing passes 9 times in 256, about 1 in 28. The rounded sound is made
  before anything plays, and every switch fades the same way, so only the sound can
  give X away. Loudness is matched with A-weighting over the whole sound, always by
  turning the louder one down. It doesn't play ultrasonic tones: loud sounds nobody
  can hear are a risk to ears and speakers.
  Answering doesn't change which sound is chosen (since 2026-12-24), so X can carry on as the new X. It's swapped even
  when it's the same sound, because not swapping would give it away. A double-tap counts as one answer.
- **Switching sounds** (`js/player.js`, the same in Sound, Squeezed). Switches are true crossfades (since 2026-12-24): the old sound's
  fade out mirrors the new one's fade in, both start on the same exact sample, and each
  crossfade finishes before the next starts. Quicker taps replace the one that's waiting. `switching_is_seamless` swaps a tone for itself and listens for anything that isn't the tone.
- **Nothing goes missing** (`js/player.js`, the same in Sound, Squeezed, since 2026-12-24). The fade in starts early
  enough to be over by the moment shown. A hum at -60 dB, nearly all below 100 Hz, plays beside every
  sound, because some USB-C headphone adapters doze off in silence. The charts allow for the delay of
  wireless headphones, where the browser gives it (`nothing_goes_missing`).
- **Machines** (`js/machine-maths.js`) are simulated a whole run at a time, in a few
  milliseconds. The gyro is Adler's equation with a shake that varies at random.
  The dial has stick-slip friction on a springy shaft. Both are to scale with
  each other, not with any real device.
- **Sound safety.** Nothing plays until tapped. Start quiet, cap the volume,
  fade in and out, and play only one demo at a time. Volume starts at 50%. A
  sound takes one second to fade in when it starts, but swaps are quick.
- **Match loudness** is on at first in every sound section. It only ever turns a
  sound down, by A-weighted loudness over the whole sound (and through Soften highs
  if that's on). It works like the volume, so the charts and the mistake don't change.
- **Soften highs.** An optional low-pass filter at 10,000 Hz (fourth-order
  Butterworth), off at first so readers hear exactly what was rounded. It works on
  every version, the charts and the readout. Measured at 2-3 bits with A-weighting,
  as the noise is loud there: 7-9 dB quieter for shaped noise, 1 dB for random
  noise, almost nothing for plain rounding.
- **Flicker safety.** No large area may flash more than three times a second.
  Section 9 starts paused. Its one flashing light is 64 px across, and in the
  picture dots of 3 px or less change at different moments, never together.
- **Flashing warning.** Both demos in section 9 have a yellow "Warning: flashing
  images" label to the left of Play. Any later demo that flickers needs it too.
- **Accessibility.** As Colour Dots: labels, focus rings, contrast, and
  stillness under `prefers-reduced-motion`. Every sound demo also has a visual.

## 6. Testing

`tests/check.py` covers most of these; README.md says how to run it.

- The average light of a dithered picture matches the original within 1–2
  levels of 255.
- Without dither, the rounded tone shows extra frequencies; with dither they
  are gone.
- No console errors, and no sideways scrolling at 320, 390, 768 and 1200 px.
- Playground links round-trip, and bad links are clamped or ignored.
- Sound works on a real iPhone and a real Android phone.

---

## 7. Milestones

| # | Milestone | Sections |
|---|---|---|
| 1 | Repo, page shell, one value | 1–2 |
| 2 | Gradient and pictures, reader's own photo | 3–4 |
| 3 | Patterns, error diffusion, blue noise | 5–7 |
| 4 | Palettes, time, JPEG | 8–10 |
| 5 | Image playground, header, polish. **Announce stage 1** | 17 |
| 6 | Sound. **Publish stage 2** | 11–13, 17 |
| 7 | Other uses. **Publish stage 3** | 14–16 |
| 8 | Final copy edit (greeky.org entry and preview image: done 2026-12-22) | all |

## 8. Still to settle

- Nothing. The bomber-computer tale was checked on 2026-12-22: every telling found
  goes back to Ken Pohlmann's *Principles of Digital Audio*, with no wartime
  record, so the page presents it as "a WW2 story" and credits the book.

## 9. Photos

All on Wikimedia Commons, Wikipedia's photo library, and marked public domain
there. Cropped to 4:3 and saved at 960 × 720 in `photos/` (the sea is also
straightened). Each is credited under the picture, though it isn't required.

| Use | File | Credit |
|---|---|---|
| Smooth sky (gradients, banding) | [Sunset over the Ross Sea](https://commons.wikimedia.org/wiki/File:Sunset_over_the_Ross_Sea_-_NOAA.jpg) | Michael Van Woert, NOAA |
| Fine texture (fur) | [Red fox](https://commons.wikimedia.org/wiki/File:Red_fox_furbearing_mammal.jpg) | Lissa Haggblom, U.S. Fish and Wildlife Service |
| Landscape detail | [Mountain Range - Sunset](https://commons.wikimedia.org/wiki/File:Mountain_Range_-_Sunset.jpg) | Tim Rains, National Park Service |

No portrait of a person: the fox does that job, and a real person's photo
brings privacy questions that a public-domain mark doesn't settle.
