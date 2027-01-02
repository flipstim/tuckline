#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (C) Nicolas Lamirault <nicolas.lamirault@gmail.com>
# SPDX-License-Identifier: Apache-2.0

"""Start a race on every road in a headless browser, and fail if the game breaks.

Each race has to begin, move and draw a picture without raising a JavaScript error.
The tutorial must be playable to its end, and a record has to come back as a ghost, with gaps and a medal.
The roads come from the menu, so a new one is tested with no change here.
"""

import functools
import http.server
import pathlib
import re
import sys
import threading
import time

from playwright.sync_api import Error, sync_playwright

SRC = pathlib.Path(__file__).resolve().parent.parent / "src"

# Software rendering is slow on a CI runner: these limits only catch a game that is stuck.
LOAD_TIMEOUT = 240
RACE_TIMEOUT = 240
# Metres to ride before looking at the picture, and frames to let the game draw by itself after that.
DISTANCE = 15
FRAMES = 4

# Chromium draws WebGL on the processor, since runners have no graphics card.
BROWSER_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]

# The light quality level, whatever the size of the window.
# The tutorial is offered on the first visit: LESSON starts it from the settings instead.
SETTINGS = (
    "localStorage.setItem('devale.tier', JSON.stringify('legere')); localStorage.setItem('devale.ecole', '1')"
)

# Play the countdown and the first metres without drawing them, which would take minutes here,
# then count the frames that the game's own loop draws.
ADVANCE = """([distance, frames]) => {
  for (let i = 0; i < 60 * 30 && devale.G.s < distance; i++) devale.step(1 / 60);
  window.drawnFrames = 0;
  const count = () => { if (++window.drawnFrames < frames) requestAnimationFrame(count); };
  requestAnimationFrame(count);
  return devale.G.s;
}"""

# Draw a frame and read it back at once, before the browser clears the canvas.
# Returns the spread of brightness: a blank picture, of any colour, gives zero.
CONTRAST = """() => {
  const size = 64, copy = document.createElement('canvas');
  copy.width = copy.height = size;
  const context = copy.getContext('2d');
  devale.draw(0.016);
  context.drawImage(document.getElementById('c'), 0, 0, size, size);
  const pixels = context.getImageData(0, 0, size, size).data, light = [];
  for (let i = 0; i < pixels.length; i += 4) light.push((pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3);
  const mean = light.reduce((a, b) => a + b) / light.length;
  return Math.sqrt(light.reduce((a, b) => a + (b - mean) ** 2, 0) / light.length);
}"""

# Ride the whole road in jumps, so that a full race takes seconds. Stops halfway when asked to.
# Returns whether a ghost was there, the last gap shown and the medal line of the finish screen.
RACE = """(halfway) => {
  const game = devale.G, end = devale.trk.len, text = id => document.getElementById(id).textContent;
  for (let i = 0; i < 60 * 30 && game.cd > 0; i++) devale.step(1 / 60);
  for (let s = 20; s < end * (halfway ? 0.6 : 1) + 30 && !game.done; s += 20) {
    game.s = s; game.d = 0; game.v = 10;
    for (let i = 0; i < 12 && !game.done; i++) devale.step(1 / 60);
  }
  devale.draw(0.016);
  return [Boolean(game.gs), text('split'), text('med')];
}"""

# Follow the tutorial with simple reflexes. Returns the steps seen, and whether it came to its end.
LESSON = """() => {
  const keys = devale.K, seen = [], text = id => document.getElementById(id).textContent;
  for (let i = 0; i < 120 * 120 && document.getElementById('end').hidden; i++) {
    const game = devale.G, road = devale.trk, step = text('ln').match(/\\d/)?.[0];
    if (step && !seen.includes(step)) seen.push(step);
    const want = Math.max(-2.5, Math.min(2.5, road.at(road.k, game.s + 9) * 95)) - game.d - game.vd * 0.6;
    keys.ArrowRight = want > 0.3; keys.ArrowLeft = want < -0.3;
    keys.ArrowUp = step === '2' && game.s < 345;
    keys.ArrowDown = step === '3';
    keys.Space = step === '4' && game.s > 598 && game.cl < 1;
    devale.step(1 / 120);
  }
  return [seen.join(''), !document.getElementById('end').hidden];
}"""


class Failure(Exception):
    """The game did not do what the test expects."""


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    handler = functools.partial(QuietHandler, directory=str(SRC))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def wait(page, errors, condition, timeout, what):
    """Wait for a JavaScript condition, and stop at the first error instead of at the time limit."""
    end = time.monotonic() + timeout
    while True:
        if errors:
            raise Failure(f"{what}: {errors[0]}")
        if page.evaluate(condition):
            return
        if time.monotonic() > end:
            raise Failure(f"{what}: nothing after {timeout} s")
        page.wait_for_timeout(200)


def ride(page, errors, index):
    card = page.locator(f'#roads [data-i="{index}"]')
    name = card.locator("i").first.inner_text()
    if card.get_attribute("aria-pressed") != "true":
        card.click()
    wait(
        page,
        errors,
        f"document.querySelector('#roads [data-i=\"{index}\"]').ariaPressed === 'true'"
        " && document.getElementById('wait').hidden",
        LOAD_TIMEOUT,
        f"{name}, loading",
    )
    page.click("#go")
    distance = page.evaluate(ADVANCE, [DISTANCE, FRAMES])
    if distance < DISTANCE:
        raise Failure(f"{name}: the rider does not move ({distance:.1f} m)")
    wait(page, errors, f"window.drawnFrames >= {FRAMES}", RACE_TIMEOUT, f"{name}, racing")
    contrast = page.evaluate(CONTRAST)
    if contrast < 5:
        raise Failure(f"{name}: the picture is blank (contrast {contrast:.1f})")
    page.keyboard.press("Escape")
    page.click("#quit")
    if errors:
        raise Failure(f"{name}: {errors[0]}")
    return name, contrast


def replay(page, errors):
    """Set a record, then check that the next race brings its ghost and shows the gaps."""
    page.click("#go")
    ghost, gap, medal = page.evaluate(RACE, False)
    if ghost or gap:
        raise Failure("Replay: a first race has nothing to be compared with")
    if not medal:
        raise Failure("Replay: the finish screen says nothing about medals")
    page.click("#e2")
    for wanted in (True, False):
        page.click("#go")
        ghost, gap, _ = page.evaluate(RACE, True)
        if ghost != wanted:
            raise Failure(f"Replay: ghost {'missing' if wanted else 'shown although turned off'}")
        if not re.fullmatch(r"[+−]\d+[.,]\d\d", gap):
            raise Failure(f"Replay: no gap at the checkpoint ({gap!r})")
        page.keyboard.press("Escape")
        page.click("#quit")
        page.evaluate("document.getElementById('ghob').click()")
    if errors:
        raise Failure(f"Replay: {errors[0]}")


def learn(page, errors):
    """Ride the tutorial to its end, then come back to the menu on the chosen road."""
    length = page.evaluate("devale.trk.len")
    page.evaluate("document.getElementById('lesb').click()")
    wait(page, errors, "document.body.classList.contains('ecole')", LOAD_TIMEOUT, "Tutorial, loading")
    seen, ended = page.evaluate(LESSON)
    if seen != "1234" or not ended:
        raise Failure(f"Tutorial: stuck (steps seen: {seen})")
    page.click("#e2")
    wait(page, errors, f"devale.trk.len === {length}", LOAD_TIMEOUT, "Tutorial, back to the menu")


def main():
    errors = []
    server = serve()
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(args=BROWSER_ARGS)
            page = browser.new_page(viewport={"width": 400, "height": 250})
            page.set_default_timeout(LOAD_TIMEOUT * 1000)
            page.add_init_script(SETTINGS)
            page.on("pageerror", lambda error: errors.append(f"{error.message}\n{error.stack or ''}"))
            page.on(
                "console",
                lambda message: errors.append(f"console: {message.text} ({message.location.get('url', '')})")
                if message.type == "error"
                else None,
            )
            start = time.monotonic()
            page.goto(f"http://127.0.0.1:{server.server_port}/index.html")
            wait(
                page,
                errors,
                "document.getElementById('load').hidden",
                LOAD_TIMEOUT,
                "Loading the game",
            )
            print(f"ok  game loaded in {time.monotonic() - start:.0f} s", flush=True)

            roads = page.locator("#roads [data-i]").count()
            if not roads:
                raise Failure("The menu shows no road")
            for index in range(roads):
                start = time.monotonic()
                name, contrast = ride(page, errors, index)
                print(
                    f"ok  {name} ({time.monotonic() - start:.0f} s, contrast {contrast:.0f})",
                    flush=True,
                )
            learn(page, errors)
            print("ok  tutorial", flush=True)
            replay(page, errors)
            print("ok  ghost, gaps and medals", flush=True)
            browser.close()
    except (Failure, Error) as failure:
        print(f"FAILED  {failure}", file=sys.stderr)
        return 1
    finally:
        server.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
