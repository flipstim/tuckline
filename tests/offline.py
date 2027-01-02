#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (C) Nicolas Lamirault <nicolas.lamirault@gmail.com>
# SPDX-License-Identifier: Apache-2.0

"""Play the game with its server stopped, then check that a new version is offered and runs.

The test works on a copy of src/, so it can change a file as a release would.
"""

import functools
import http.server
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading

from playwright.sync_api import Error, sync_playwright
from smoke import ADVANCE, BROWSER_ARGS, DISTANCE, SETTINGS, SRC, Failure, QuietHandler, wait

ROOT = pathlib.Path(__file__).resolve().parent.parent
TIMEOUT = 240
# The worker is not registered on a local address unless the page asks for it.
REGISTER = "window.devaleHorsLigne = 1;" + SETTINGS
LOADED = "document.getElementById('load').hidden"
CACHES = "caches.keys().then(names => names.filter(name => name.startsWith('tuckline-')))"


class Site:
    """A web server that can stop, and start again at the same address."""

    def __init__(self, directory):
        self.handler = functools.partial(QuietHandler, directory=str(directory))
        self.port = 0
        self.start()

    def start(self):
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", self.port), self.handler)
        self.port = self.server.server_port
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()


def race(page, errors, what):
    page.click("#go")
    distance = page.evaluate(ADVANCE, [DISTANCE, 1])
    if distance < DISTANCE:
        raise Failure(f"{what}: the rider does not move")
    wait(page, errors, "window.drawnFrames >= 1", TIMEOUT, what)
    if errors:
        raise Failure(f"{what}: {errors[0]}")


def check(page, errors, site, copy):
    address = f"http://127.0.0.1:{site.port}/"
    page.goto(address)
    wait(page, errors, LOADED, TIMEOUT, "First visit")
    wait(page, errors, "!document.getElementById('hl').hidden", TIMEOUT, "First visit, offline copy")
    first = page.evaluate(CACHES)
    print("ok  offline copy made", flush=True)

    site.stop()
    page.goto(address)
    wait(page, errors, LOADED, TIMEOUT, "Server stopped, loading")
    # A road that was never opened online: its files must be there too.
    page.locator("#roads [data-i]").last.click()
    wait(page, errors, "document.getElementById('wait').hidden", TIMEOUT, "Server stopped, changing road")
    race(page, errors, "Server stopped, racing")
    print("ok  game played with the server stopped", flush=True)

    text = copy / "text.js"
    text.write_text(text.read_text() + "window.newVersion = 1;\n")
    subprocess.run([sys.executable, str(ROOT / "hack" / "precache.py"), str(copy)], check=True, stdout=subprocess.DEVNULL)
    site.start()
    page.goto(address)
    wait(page, errors, LOADED, TIMEOUT, "New version, loading")
    wait(page, errors, "!document.getElementById('maj').hidden", TIMEOUT, "New version, offered in the menu")
    if page.evaluate("window.newVersion"):
        raise Failure("New version: it runs before the player accepts it")
    with page.expect_navigation():
        page.click("#maj")
    wait(page, errors, f"window.newVersion === 1 && {LOADED}", TIMEOUT, "New version, running")
    last = page.evaluate(CACHES)
    if len(first) != 1 or len(last) != 1 or first == last:
        raise Failure(f"New version: the old copy is still there ({first}, {last})")
    print("ok  new version offered, then running", flush=True)


def main():
    errors = []
    with tempfile.TemporaryDirectory() as folder:
        copy = pathlib.Path(folder) / "src"
        shutil.copytree(SRC, copy)
        site = Site(copy)
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(args=BROWSER_ARGS)
                page = browser.new_page(viewport={"width": 400, "height": 250})
                page.set_default_timeout(TIMEOUT * 1000)
                page.add_init_script(REGISTER)
                page.on("pageerror", lambda error: errors.append(f"{error.message}\n{error.stack or ''}"))
                check(page, errors, site, copy)
                browser.close()
        except (Failure, Error) as failure:
            print(f"FAILED  {failure}", file=sys.stderr)
            return 1
        finally:
            site.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main())
