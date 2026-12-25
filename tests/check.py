#!/usr/bin/env python3
"""Checks the page in a real browser. See README.md for how to run it.

    python3 tests/check.py            every check
    python3 tests/check.py blind own  only checks with these words in their name

Each check gets a fresh browser context, so nothing carries over. Any error in
the console fails the check that caused it. Other sites (GoatCounter, Report
URI) are blocked, so running this never adds to the visitor count.
"""

import functools
import http.server
import math
import struct
import sys
import tempfile
import threading
import time
import traceback
import wave
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
WIDTHS = (320, 390, 768, 1200)
CHECKS = []


def check(f):
    CHECKS.append(f)
    return f


class Browser:
    """Opens pages, and remembers any errors they report."""

    def __init__(self, chrome, base):
        self.chrome, self.base, self.errors, self.contexts = chrome, base, [], []

    def open(self, where="", width=390, script=None, wait=1500, context=None, **options):
        if not context:
            context = self.chrome.new_context(viewport={"width": width, "height": 800}, device_scale_factor=2, **options)
            context.route(lambda url: not url.startswith((self.base, "data:", "blob:")), lambda route: route.abort())
            self.contexts.append(context)
        page = context.new_page()
        if script:
            page.add_init_script(script)
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        page.on("console", self.heard)
        page.goto(self.base + where, wait_until="domcontentloaded")
        page.wait_for_timeout(wait)
        return page

    def heard(self, message):
        if message.type not in ("error", "warning"):
            return
        address = message.location.get("url", "")
        if address.startswith("http") and not address.startswith(self.base):
            return  # another site, blocked above
        self.errors.append(message.text)

    def close(self):
        for c in self.contexts:
            c.close()


# --- helpers -------------------------------------------------------------------

def scroll_through(page):
    y = 0
    while y < page.evaluate("document.documentElement.scrollHeight"):
        page.evaluate("y => scrollTo(0, y)", y)
        page.wait_for_timeout(70)
        y += 900
    page.wait_for_timeout(700)


def set_range(page, selector, value):
    page.eval_on_selector(selector, "(e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }", str(value))
    page.wait_for_timeout(250)


def texts(page, selector):
    return page.eval_on_selector_all(selector, "list => list.map(e => e.textContent)")


def drawn(page, selector):
    return page.eval_on_selector(selector, "c => c.toDataURL()")


def hash_of(page):
    return page.evaluate("location.hash")


def same(got, want, what=""):
    assert got == want, f"{what}: got {got!r}, wanted {want!r}"


def sound_file():
    """Two seconds of a tone, as a WAV."""
    path = Path(tempfile.mkdtemp()) / "tone.wav"
    with wave.open(str(path), "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(44100)
        w.writeframes(b"".join(struct.pack("<h", int(9000 * math.sin(i * 0.06))) for i in range(88200)))
    return str(path)


# --- the whole page ------------------------------------------------------------

@check
def page_fits_every_width(b):
    for width in WIDTHS:
        for scheme in ("light", "dark"):
            page = b.open(width=width, color_scheme=scheme, wait=400)
            scroll_through(page)
            same(page.evaluate("document.documentElement.scrollWidth"), width, f"page width at {width} px, {scheme}")
            page.close()


@check
def page_structure(b):
    page = b.open()
    scroll_through(page)
    found = page.evaluate("""() => {
      const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
      const refs = ['aria-describedby', 'aria-controls', 'aria-labelledby'];
      return {
        'repeated ids': ids.filter((x, i) => ids.indexOf(x) !== i),
        'links to nowhere': [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href'))
          .filter(h => h.length > 1 && !document.getElementById(h.slice(1))),
        'controls with no name': [...document.querySelectorAll('button, input:not([type=file]), select, a')]
          .filter(e => e.offsetParent && !(e.textContent.trim() || e.ariaLabel || e.labels?.length)).map(e => e.outerHTML),
        'canvases with no role': document.querySelectorAll('canvas:not([role]):not([aria-hidden])').length || [],
        'aria references to nothing': refs.flatMap(r => [...document.querySelectorAll(`[${r}]`)]
          .map(e => e.getAttribute(r))).filter(i => i && !document.getElementById(i)),
      };
    }""")
    for what, list_ in found.items():
        same(list_, [], what)
    numbers = [t.split(".")[0] for t in texts(page, ".demo h2") if t[0].isdigit()]
    same(numbers, [str(i + 1) for i in range(len(numbers))], "section numbers")
    preloads = page.eval_on_selector_all("link[rel=modulepreload]", "l => l.map(e => e.getAttribute('href'))")
    same(sorted(preloads), sorted(f"js/{p.name}" for p in (ROOT / "js").glob("*.js") if p.name != "csp-report.js"),
         "modulepreload lines")


@check
def sliders_say_what_they_show(b):
    """Screen readers should hear the value on show, not the slider's own position."""
    page = b.open()
    scroll_through(page)
    wrong = """() => [...document.querySelectorAll('input[type=range]')].filter(i =>
      i.getAttribute('aria-valuetext') !== i.parentElement.querySelector('output').textContent).map(i => i.id)"""
    assert page.locator("input[type=range]").count() > 20 and not page.evaluate(wrong), page.evaluate(wrong)
    page.evaluate("""() => document.querySelectorAll('input[type=range]').forEach(i => {
      i.value = (+i.min + +i.max) / 2; i.dispatchEvent(new Event('input')); })""")
    page.wait_for_timeout(1500)
    assert not page.evaluate(wrong), page.evaluate(wrong)


@check
def terms_explained_by_touch(b):
    page = b.open("#playground?m=sound&v=shaped&b=4", has_touch=True, is_mobile=True)
    for section in ("#hear", "#shaping", "#blind", "#panel-sound"):
        page.locator(f"{section} dl").scroll_into_view_if_needed()
        page.wait_for_timeout(900)
        settings = lambda: page.eval_on_selector_all(f"{section} .controls input, {section} .controls select",
                                                     "l => l.map(e => e.type === 'checkbox' ? e.checked : e.value)")
        before = settings()
        for term in page.locator(f"{section} .controls abbr[title]").all():
            term.scroll_into_view_if_needed()
            page.wait_for_timeout(150)
            term.tap()
            assert page.is_visible("#abbr-tip"), f"{section}: tapping {term.inner_text()!r} showed nothing"
            same(page.inner_text("#abbr-tip"), term.get_attribute("title"), "explanation")
            term.tap()
            assert not page.is_visible("#abbr-tip"), "a second tap should close it"
        same(settings(), before, f"{section}: settings after reading the terms")


# --- pictures ------------------------------------------------------------------

@check
def every_method_on_both_sides(b):
    page = b.open()
    scroll_through(page)
    for name in ("picture", "patterns", "diffusion", "blue-noise", "colours", "time", "jpeg"):
        controls = f"[data-section={name}] .compare ~ .controls select[id*="
        left, right = controls + "left-]", controls + "right-]"
        methods = page.eval_on_selector_all(f"{left} option", "l => l.map(e => e.value)")
        assert len(methods) >= 3, f"{name} has only {methods}"
        for i, method in enumerate(methods):
            page.select_option(left, method)
            page.select_option(right, methods[-1 - i])
            page.wait_for_timeout(150)
            values = texts(page, f"[data-section={name}] .compare ~ .readout dd")
            assert not any("NaN" in v or "undefined" in v for v in values), f"{name}, {method}: {values}"


@check
def picture_links(b):
    page = b.open()
    for name in ("gradient", "picture", "patterns", "diffusion", "blue-noise", "colours", "time", "jpeg"):
        page.locator(f"#{name}").scroll_into_view_if_needed()
        page.wait_for_timeout(500)
        page.locator(f"#{name} button:has-text('Open in playground')").click()
        page.wait_for_timeout(1500)
        assert hash_of(page).startswith("#playground?p="), f"{name}: {hash_of(page)}"
    box, canvas = "#panel-picture ", "#panel-picture canvas"
    for key, value in (("picture", "fox"), ("palette", "ega"), ("left-", "bayer8"), ("right-", "blue"), ("leftMix", "nudge")):
        page.select_option(f"{box}select[id*={key}]", value)
    page.wait_for_timeout(900)
    other = b.open(hash_of(page), wait=2500)
    assert drawn(other, canvas) == drawn(page, canvas), "a link should draw the same picture"
    other.evaluate("location.hash = '#playground?p=__proto__&l=constructor&r=zz&c=toString&x=__proto__&n=1e9&a=-4&s=NaN&d=7&q=9'")
    other.wait_for_timeout(1200)
    for bad in ("__proto__", "constructor", "zz", "toString", "NaN", "1000000000", "-4"):
        assert bad not in hash_of(other), f"{bad} got through: {hash_of(other)}"


@check
def refresh_keeps_the_place(b):
    page = b.open()
    top = lambda: page.evaluate("Math.round(document.querySelectorAll('.demo')[1].getBoundingClientRect().top)")
    page.evaluate("document.getElementById('playground').scrollIntoView()")
    page.wait_for_timeout(1500)
    page.eval_on_selector("#playground input[type=range]", "e => { e.value = +e.value + 1; e.dispatchEvent(new Event('input')); }")
    page.wait_for_timeout(1200)
    assert page.evaluate("location.hash").startswith("#playground?"), "the address should follow the playground"
    page.evaluate("document.querySelectorAll('.demo')[1].scrollIntoView()")
    page.wait_for_timeout(1200)
    assert page.evaluate("location.hash") == "", "and let go of it elsewhere"
    before = top()
    for _ in range(3):
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(2000)
        assert abs(top() - before) <= 2, f"moved by {top() - before} px"


@check
def mixing_menus_only_when_useful(b):
    page = b.open("#colours", wait=2000)
    off = lambda: [page.is_disabled(f"#colours select[id*={side}Mix]") for side in ("left", "right")]
    page.select_option("#colours select[id*=left-]", "bayer8")
    page.select_option("#colours select[id*=right-]", "floyd")
    page.wait_for_timeout(300)
    same(off(), [False, True], "mixing menus off, with Floyd-Steinberg on the right")


@check
def own_photo_kept_a_day(b):
    key, photo = "helpful-noise:own-photo", str(ROOT / "photos" / "fox.jpg")
    page = b.open()
    offered = lambda: page.eval_on_selector("#picture select[id*=picture]", "e => [...e.options].some(o => o.value === 'own')")
    kept = lambda: page.evaluate("k => localStorage.getItem(k) !== null", key)
    pick = lambda: (page.set_input_files("#picture input[type=file]", photo), page.wait_for_timeout(900))

    def reload():
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(1000)

    same((offered(), kept()), (False, False), "at first")
    pick()
    reload()
    same((offered(), kept()), (True, True), "after reloading")
    page.evaluate("""k => { const o = JSON.parse(localStorage.getItem(k)); o.saved = Date.now() - 86400001;
      localStorage.setItem(k, JSON.stringify(o)); }""", key)
    reload()
    same((offered(), kept()), (False, False), "a day later")
    pick()
    page.locator("#picture button:has-text('Forget')").click()
    same(kept(), False, "after Forget")
    page.evaluate("k => localStorage.setItem(k, 'junk')", key)
    reload()
    same(offered(), False, "with junk in storage")


# --- sound ---------------------------------------------------------------------

# Notes what each fade ramps up to, and lets a check measure what's playing.
LISTEN = """(() => {
  const ramp = AudioParam.prototype.linearRampToValueAtTime;
  window.ramps = [];
  AudioParam.prototype.linearRampToValueAtTime = function (v, t) { ramps.push(v); return ramp.call(this, v, t); };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (!(to instanceof AudioDestinationNode)) return connect.call(this, to, ...rest);
    if (window.meter) return connect.call(this, to, ...rest);  // the hum, which comes second
    window.meter = this.context.createAnalyser();
    connect.call(meter, to);
    return connect.call(this, meter);
  };
  window.level = () => {
    const a = new Float32Array(2048);
    meter.getFloatTimeDomainData(a);
    return Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
  };
})()"""
PLAY = " .canvas-actions button >> nth=0"


@check
def sound_starts_gently(b):
    page = b.open("#playground?m=sound&f=tone&v=original", script=LISTEN)
    box = "#panel-sound"
    same(page.input_value(f"{box} input[id*=volume]"), "0.5", "starting volume")
    assert page.is_checked(f"{box} input[id*=match]"), "Match loudness should start on"
    same(page.evaluate("typeof meter"), "undefined", "audio before a tap")
    page.click(box + PLAY)
    page.wait_for_timeout(250)
    early = page.evaluate("level()")
    page.wait_for_timeout(1300)
    full = page.evaluate("level()")
    assert 0 < early < full * 0.6, f"should fade in over a second: {early:.4f} then {full:.4f}"
    set_range(page, f"{box} input[id*=volume]", 0)
    page.wait_for_timeout(300)
    assert page.evaluate("level()") < 1e-4, "volume 0 should be silent"
    page.click(box + PLAY)
    same(page.inner_text(box + PLAY), "Play Sound", "button after Stop")


@check
def one_sound_at_a_time(b):
    page = b.open("#hear", script=LISTEN, wait=2000)
    page.click("#hear" + PLAY)
    page.wait_for_timeout(200)
    page.locator("#shaping" + PLAY).scroll_into_view_if_needed()
    page.wait_for_timeout(900)
    page.click("#shaping" + PLAY)
    page.wait_for_timeout(300)
    same([page.text_content(s + PLAY) for s in ("#hear", "#shaping")], ["Play Sound", "Stop"], "buttons")
    page.evaluate("scrollTo(0, 0)")
    page.wait_for_timeout(500)
    same(page.text_content("#shaping" + PLAY), "Play Sound", "after scrolling away")


@check
def match_loudness_and_soften_highs(b):
    page = b.open("#playground?m=sound&v=shaped&b=2", script=LISTEN)
    box = "#panel-sound "
    turned = lambda: page.text_content(f"{box}[data-out=turned]")
    amount = lambda: float(turned().split()[0])
    page.click(box + PLAY)
    page.wait_for_timeout(300)
    hard = amount()
    assert 10 < hard < 25, f"shaped noise at 2 bits was turned down by {hard} dB"
    heard = page.evaluate("ramps.at(-1)")
    assert abs(-20 * math.log10(heard) - hard) < 0.1, "what's played should match what the readout says"
    page.check(f"{box}input[id*=soft]")
    page.wait_for_timeout(400)
    assert amount() < hard - 3, "softened highs should need less turning down"
    page.uncheck(f"{box}input[id*=match]")
    page.wait_for_timeout(500)
    same((turned(), page.evaluate("ramps.at(-1)")), ("off", 1), "with Match loudness off")
    # While a sound plays, Copy link keeps up but the address waits until it stops.
    link = page.input_value(f"{box}.share input").split("#")[1]
    other = b.open("#" + link)
    same([other.is_checked(f"{box}input[id*={k}]") for k in ("match", "soft")], [False, True], "settings from the link")
    page.click(box + PLAY)
    page.wait_for_timeout(700)
    same(hash_of(page), "#" + page.input_value(f"{box}.share input").split("#")[1], "address after Stop")
    page.click(f"{box}[data-version=original]")
    page.check(f"{box}input[id*=match]")
    page.wait_for_timeout(400)
    same(turned(), "not needed", "for the original")


@check
def sound_links_and_own_sound(b):
    page = b.open("#playground?m=sound&f=__proto__&v=constructor&b=99&a=-3&h=x&t=5&volume=1")
    box = "#panel-sound "
    same(hash_of(page), "#playground?m=sound&f=tune&v=dither&b=16&a=0&h=1&t=1", "a bad link, tidied")
    same(page.input_value(f"{box}input[id*=volume]"), "0.5", "volume, which links can't set")
    page.set_input_files(f"{box}input[type=file]", sound_file())
    page.wait_for_timeout(1000)
    same(page.input_value(f"{box}select"), "own", "chosen sound")
    assert "f=" not in hash_of(page), "a link can't hold the reader's sound"
    assert page.is_visible(f"{box}.share-note"), "the reader should be told"


@check
def device_sample_rates(b):
    for device, used in ((44100, 44100), (48000, 48000), (96000, 96000), (192000, 96000), (16000, 16000)):
        fake = "(() => { const A = AudioContext; window.AudioContext = function (o) { return new A(o ?? { sampleRate: %d }); }; })()" % device
        page = b.open("#hear", script=fake, wait=2000)
        same(page.text_content("#hear [data-out=rate]"), f"{used:,} Hz", f"rate used on a {device} Hz device")
        assert f"{device:,}" in page.text_content("[data-sample-rate]"), "the text should name the device's rate"
        page.close()
    page = b.open()
    page.evaluate("scrollTo(0, document.querySelector('[data-sample-rate]').getBoundingClientRect().top + scrollY - innerHeight - 500)")
    page.wait_for_timeout(500)
    assert "Most devices" not in page.text_content("[data-sample-rate]"), "the rate should be filled in before the text is on screen, or the page jumps"
    page.close()
    page = b.open("#hear", script="window.AudioContext = undefined", wait=2000)
    same(page.text_content("#hear [data-out=rate]"), "44,100 Hz", "rate with no sound at all")


@check
def nothing_goes_missing(b):
    """The moment asked for is heard in full, and a faint, low hum keeps headphone adapters awake while something plays."""
    page = b.open(bypass_csp=True)
    page.mouse.click(5, 5)
    found = page.evaluate("""async () => {
      const ears = [], connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (to, ...rest) {
        if (to === this.context.destination) {
          const ear = this.context.createAnalyser(); ear.fftSize = 32768; connect.call(this, ear); ears.push(ear);
        }
        return connect.call(this, to, ...rest);
      };
      const { Player, useDeviceRate } = await import('./js/player.js'); useDeviceRate(); const RATE = (await import('./js/sound.js')).RATE;
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const read = i => { const x = new Float32Array(32768); ears[i].getFloatTimeDomainData(x); return x; };
      const most = x => x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
      const burst = new Float32Array(RATE * 8);  // silent but for a tenth of a second, 3 seconds in
      for (let i = 0; i < RATE / 10; i++) burst[RATE * 3 + i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / RATE);
      const player = new Player(() => {});
      player.setVolume(1);
      player.play(burst, 3 / 8, true);
      await wait(1350);
      const heard = most(read(0));
      player.play(burst, 0);  // a switch must not start a second hum
      const x = read(1), rms = 20 * Math.log10(Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length));
      let gap = 0, run = 0;  // the longest stretch of zeros in 16 bits, with a phone turned down by 40 dB
      for (const v of x) { run = Math.round(v * 327.67) ? 0 : run + 1; gap = Math.max(gap, run / RATE); }
      let rough = 0; for (let i = 1; i < x.length; i++) rough = Math.max(rough, Math.abs(x[i] - x[i - 1]));
      player.silence();
      await wait(2300);
      return { heard, count: ears.length, rms, gap, rough, after: most(read(1)) };
    }""")
    assert found["heard"] > 0.27, f"the fade in swallowed the moment asked for: {found}"
    assert found["count"] == 2 and -64 < found["rms"] < -56 and found["gap"] < 0.25, found
    assert found["rough"] < 1e-4, f"it hisses, so it might be heard: {found}"
    assert found["after"] == 0, f"it should stop: {found}"


@check
def switching_is_seamless(b):
    """Swap a pure tone for itself, slowly and fast. Any click, dip or slip in time shows up as something that isn't the tone."""
    page = b.open(bypass_csp=True)
    page.mouse.click(5, 5)
    worst, loud = page.evaluate("""async () => {
      let ear; const connect = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (to, ...rest) {
        if (to === this.context.destination && !ear) {  // the sound comes first, then the hum
          ear = this.context.createAnalyser(); ear.fftSize = 32768; connect.call(this, ear);
        }
        return connect.call(this, to, ...rest);
      };
      const { Player, useDeviceRate } = await import('./js/player.js'); useDeviceRate(); const RATE = (await import('./js/sound.js')).RATE;
      const wait = ms => new Promise(r => setTimeout(r, ms)), n = RATE * 2, w = 2 * Math.PI * 440 / RATE;
      const tone = Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin(w * i));
      const player = new Player(() => {});
      player.setVolume(1);
      player.play(tone, 0, true);
      await wait(1500);
      for (const ms of [100, 60, 35, 20, 12, 5, 0, 0, 25, 90]) { player.play(tone, 0.3); await wait(ms); }
      const x = new Float32Array(32768); ear.getFloatTimeDomainData(x);
      player.silence();
      let worst = 0, loud = 0;  // a pure tone obeys x[i] = 2 cos(w) x[i-1] - x[i-2]
      for (let i = 2; i < x.length; i++) {
        worst = Math.max(worst, Math.abs(x[i] - 2 * Math.cos(w) * x[i - 1] + x[i - 2]));
        loud = Math.max(loud, Math.abs(x[i]));
      }
      return [worst / loud, loud];
    }""")
    assert loud > 0.2, f"nothing was heard: {loud}"
    assert worst < 2e-5, f"a switch can be heard: {worst:.1e} of the tone"


@check
def blind_test(b):
    notes = """(() => { window.played = []; const copy = AudioBuffer.prototype.copyToChannel;
      AudioBuffer.prototype.copyToChannel = function (d, n) { played.push(d); return copy.call(this, d, n); };
      const random = Math.random; window.force = null; Math.random = () => window.force ?? random(); })()"""
    page = b.open("#blind", script=notes, wait=2500)
    hear = lambda n: page.click(f"#blind [data-hear={n}]")
    answer = lambda n: page.click(f"#blind [data-answer={n}]")
    verdict = lambda: page.inner_text("#blind .verdict")
    restart = lambda: page.click("#blind button:has-text('Restart level')")

    answer("a")
    same(verdict(), "Listen to X first.", "answering too soon")
    for _ in range(20):  # X must be the sound it's said to have been
        for name in "abx":
            hear(name)
            page.evaluate("n => { window['was_' + n] = played.at(-1); }", name)
        truth = page.evaluate("was_x === was_a ? 'A' : was_x === was_b ? 'B' : '?'")
        answer("a")
        assert f"X was {truth}." in verdict(), f"X was really {truth}: {verdict()}"
        restart()

    chosen = lambda: page.get_attribute("#blind [data-hear][aria-pressed=true]", "data-hear")
    for name in "ba":  # answering leaves the reader where they were
        hear("x")
        hear(name)
        answer("a")
        page.wait_for_timeout(100)
        same(chosen(), name, "chosen after an answer")
    restart()
    hear("x")
    count = page.evaluate("played.length")
    page.dblclick("#blind [data-answer=a]")
    page.wait_for_timeout(500)
    given = page.locator("#blind .score li.right, #blind .score li.wrong").count()
    same((chosen(), given), ("x", 1), "after a double-tap on X")
    same(page.evaluate("played.length"), count + 1, "sounds started: the new X should always be swapped in")
    carried = page.evaluate("played.at(-1) === was_a ? 'A' : 'B'")
    answer("a")
    assert f"X was {carried}." in verdict(), f"X carried on as {carried}: {verdict()}"
    restart()

    page.evaluate("force = 0.1")  # X is now always A
    restart()
    for bits in range(4, 17, 2):
        same(page.input_value("#blind input[id*=bits]"), str(bits), "level")
        for go in range(8):
            hear("x")
            answer("b" if go == 2 else "a")  # one mistake is allowed
        assert "7 out of 8" in verdict(), verdict()
    assert "last level" in verdict(), verdict()
    restart()
    for _ in range(2):
        hear("x")
        answer("b")
    assert "may be guessing" in verdict(), verdict()
    hear("x")
    answer("a")
    assert "finished" in verdict(), "a finished level shouldn't take more answers"


# --- machines ------------------------------------------------------------------

@check
def noise_helps_the_machines(b):
    page = b.open("#thermometer")
    number = lambda text: abs(float(text.split("°")[0].replace("−", "-")))
    mistake = lambda name: number(texts(page, f"#{name} dd")[-1])
    for name, key, amount in (("thermometer", "noise", 1), ("gyroscope", "shake", 0.5), ("gears", "vibration", 0.5)):
        page.locator(f"#{name} [data-chart]").scroll_into_view_if_needed()
        page.wait_for_timeout(800)
        if name == "gyroscope":  # its last row is what it reads, not the mistake
            same(mistake(name), 0, "gyroscope with no shake")
            set_range(page, f"#{name} input[id*={key}]", amount)
            assert mistake(name) > 0.1, "a shaken gyroscope should see a slow turn"
            continue
        before = mistake(name)
        set_range(page, f"#{name} input[id*={key}]", amount)
        assert mistake(name) < before / 2, f"{name}: mistake went from {before} to {mistake(name)}"
    page.click("#gears" + PLAY)
    page.wait_for_timeout(400)
    same(page.inner_text("#gears" + PLAY), "Stop", "button while playing")


# --- running them --------------------------------------------------------------

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def main():
    words = sys.argv[1:]
    chosen = [c for c in CHECKS if not words or any(w in c.__name__ for w in words)]
    if not chosen:
        sys.exit("No check has that in its name. Checks: " + ", ".join(c.__name__ for c in CHECKS))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    failed = 0
    with sync_playwright() as p:
        chrome = p.chromium.launch(channel="chrome")
        for c in chosen:
            b = Browser(chrome, f"http://127.0.0.1:{server.server_port}/")
            start = time.time()
            try:
                c(b)
                assert not b.errors, "errors in the console: " + "; ".join(b.errors[:3])
                result = "ok    "
            except Exception as e:
                failed += 1
                result = "FAILED"
                why = str(e).strip().split("\n")[0]
                line = traceback.extract_tb(e.__traceback__)[1 if len(traceback.extract_tb(e.__traceback__)) > 1 else 0].lineno
            print(f"{result} {c.__name__} ({time.time() - start:.0f} s)")
            if result == "FAILED":
                print(f"       line {line}: {why}")
                if b.errors:
                    print("       console: " + "; ".join(b.errors[:3]))
            b.close()
    print(f"\n{len(chosen) - failed} of {len(chosen)} passed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
