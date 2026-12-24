// Section 13: a blind test, to find where rounding stops being heard.
//
// A is the original, B is rounded, and X is secretly one of them. State: sound,
// method (what B is), bits, match (whether the louder one is turned down), at,
// volume. A level is GOES tries at one number of bits. LIMIT wrong ends it, and
// passing it moves on by two bits.

import { percent } from "./demo.js";
import { BITS, MATCH, SoundSection } from "./sound-sections.js";
import { loudness, RATE, SOUNDS, VERSIONS } from "./sound.js";

const GOES = 8, LIMIT = 2, HARDEST = 16;
const DOUBLE_TAP = 400;  // ms: a second tap this soon after an answer isn't about the new X
const MOST_CUT = 0.1;  // never turn one down by more than 20 dB to match

export class BlindTest extends SoundSection {
  build(stage) {
    stage.innerHTML = `
      <div class="versions listen" role="group" aria-label="Which sound to hear"></div>
      <div class="canvas-actions"></div>
      <p class="upload-note" role="status"></p>
      <div class="answer">
        <p>Which one is X?</p>
        <div class="versions" role="group" aria-label="Your answer"></div>
        <ol class="score" aria-label="Your answers at this level"></ol>
        <p class="verdict" role="status"></p>
        <div class="canvas-actions"></div>
      </div>
      <div class="controls"></div>
      <div class="readout"><dl>
        <dt>This level</dt><dd data-out="level"></dd>
        <dt>Hardest level passed</dt><dd data-out="best"></dd>
        <dt>Turned down to match</dt><dd data-out="cut"></dd>
      </dl><div class="actions"></div></div>`;
    this.score = this.$(".score");
    this.listen = [["a", "A: original"], ["b", "B: rounded"], ["x", "X: mystery"]].map(([name, label]) => {
      const b = this.button(this.$(".listen"), label, () => this.hear(name));
      b.dataset.hear = name;
      return b;
    });
    for (const name of ["a", "b"]) {
      this.button(this.$(".answer .versions"), `X is ${name.toUpperCase()}`, () => this.answer(name)).dataset.answer = name;
    }
    this.buildControls([
      { kind: "select", key: "sound", label: "Sound", options: Object.entries(SOUNDS).map(([k, s]) => [k, s.label]) },
      { kind: "select", key: "method", label: "B uses", options: this.config.versions.map(v => [v, VERSIONS[v]]) },
      { kind: "range", key: "bits", label: "Bits", min: 4, max: HARDEST, step: 2, format: v => `${v} ${BITS}` },
      { kind: "toggle", key: "match", label: MATCH },
      { kind: "range", key: "at", label: "Moment", min: 0, max: 1, step: 0.001, format: v => `${(v * this.length() / RATE).toFixed(1)} s` },
      { kind: "range", key: "volume", label: "Volume", min: 0, max: 1, step: 0.01, format: percent },
    ]);
    this.buildSound();
    this.button(this.$(".answer .canvas-actions"), "Restart level", () => {
      this.restart();
      this.say("Level restarted.");
    });
    this.best = 0;
    this.hearing = "a";
    this.restart();
  }

  watched() { return this.score; }

  // --- the three sounds ----------------------------------------------------------

  /** A and B, both made before either is heard, so a pause can't give X away. */
  pair() {
    const a = this.original(), b = this.version(this.state.method);
    const { match } = this.state;
    if (this.made?.a !== a || this.made.b !== b || this.made.match !== match) {
      const la = loudness(a), lb = loudness(b);
      // Power to amplitude. A silent sound can't be matched.
      const ratio = match && la > 0 && lb > 0 ? Math.sqrt(la / lb) : 1;
      const turn = (s, by) => (by < 1 ? s.map(v => v * Math.max(MOST_CUT, by)) : s);
      this.made = { a, b, match, ratio, heard: { a: turn(a, 1 / ratio), b: turn(b, ratio) } };
    }
    return this.made;
  }

  current() { return this.pair().heard[this.hearing === "x" ? this.x : this.hearing]; }

  turn() { return 1; }  // pair() has already matched them

  hear(name) {
    this.hearing = name;
    this.carriedOn = 0;
    if (name === "x") this.heardX = true;
    if (this.playing) this.player.play(this.current(), this.state.at);
    else this.play();
    this.schedule();
  }

  play() {
    if (this.hearing === "x") this.heardX = true;
    super.play();
  }

  // --- the test ------------------------------------------------------------------

  /** Pick a new X. The reader stays on whichever sound they chose, so X may carry straight on as the new one. */
  next() {
    this.x = Math.random() < 0.5 ? "a" : "b";
    const onX = this.hearing === "x";
    this.heardX = onX && !!this.playing;
    this.carriedOn = onX ? performance.now() : 0;
    // Swap even if X is the same as before: not swapping would give it away.
    if (this.heardX) this.player.play(this.current(), this.state.at);
  }

  restart() {
    this.answers = [];
    this.over = false;
    this.next();
    this.say("");
    this.schedule();
  }

  say(text) { this.$(".verdict").textContent = text; }

  answer(name) {
    if (this.over) return this.say("This level is finished. Press Restart level, or choose another number of bits.");
    if (performance.now() - this.carriedOn < DOUBLE_TAP) return;
    if (!this.heardX) return this.say("Listen to X first.");
    const right = name === this.x, { bits } = this.state;
    const was = `${right ? "Right" : "Wrong"}: X was ${this.x.toUpperCase()}.`;
    this.answers.push(right);
    const wrong = this.answers.filter(v => !v).length;
    if (wrong >= LIMIT) {
      this.over = true;
      this.say(`${was} That's ${LIMIT} wrong at ${bits} bits, so you may be guessing.${
        this.best ? ` The hardest level you passed is ${this.best} bits.` : ""}`);
    } else if (this.answers.length >= GOES) {
      this.best = Math.max(this.best, bits);
      const passed = `${was} ${GOES - wrong} out of ${GOES}, so you can very likely hear the difference at ${bits} bits.`;
      if (bits >= HARDEST) {
        this.over = true;
        this.say(`${passed} That's the last level!`);
      } else {
        this.state.bits = bits + 2;
        this.sync();
        this.restart();
        this.say(`${passed} Now try ${bits + 2}.`);
        return;
      }
    } else this.say(`${was} Now there's a new X.`);
    this.next();
    this.schedule();
  }

  /** A new sound or setting is a new test. Volume and moment aren't. */
  changed(key) {
    if (key !== "volume" && key !== "at") {
      if (key !== "bits") this.best = 0;
      this.restart();
    }
    super.changed(key);
  }

  loadState(partial) {
    super.loadState(partial);
    this.best = 0;
    this.hearing = "a";
    this.restart();
  }

  draw() {
    if (this.waiting) return;
    for (const b of this.listen) b.setAttribute("aria-pressed", b.dataset.hear === this.hearing);
    const { answers } = this;
    if (this.score.children.length !== GOES) {
      this.score.replaceChildren(...Array.from({ length: GOES }, () => document.createElement("li")));
    }
    [...this.score.children].forEach((li, i) => {
      const text = i >= answers.length ? "" : answers[i] ? "✓" : "✗";
      if (li.textContent !== text) li.textContent = text;
      li.className = i >= answers.length ? "" : answers[i] ? "right" : "wrong";
      li.ariaLabel = i >= answers.length ? "Not answered" : answers[i] ? "Right" : "Wrong";
    });
    this.$("[data-out=level]").textContent = `${answers.filter(v => v).length} right of ${answers.length}`;
    this.$("[data-out=best]").textContent = this.best ? `${this.best} bits` : "none yet";
    const cut = Math.min(20, Math.abs(20 * Math.log10(this.pair().ratio)));
    this.$("[data-out=cut]").textContent = cut < 0.05 ? "neither" : `${this.made.ratio < 1 ? "B" : "A"}, by ${cut.toFixed(1)} dB`;
  }
}
