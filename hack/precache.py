#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (C) Nicolas Lamirault <nicolas.lamirault@gmail.com>
# SPDX-License-Identifier: Apache-2.0

"""Write into src/sw.js the files of the game and their hashes.

Browsers only look for a new version of the game when sw.js itself changes,
so this must run after every change under src/. The prek hook does it.
"""

import hashlib
import json
import pathlib
import re
import sys

SRC = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parent.parent / "src")
WORKER = SRC / "sw.js"
# Served, but of no use to the game: the picture shown when the link is shared.
ONLINE_ONLY = {"sw.js", "_headers", "share.jpg"}


def game_files():
    ignored = {
        line.strip().strip("/")
        for line in (SRC / ".assetsignore").read_text().splitlines()
        if line.strip() and not line.startswith("#")
    }
    for path in sorted(SRC.rglob("*")):
        name = path.relative_to(SRC).as_posix()
        if not path.is_file() or name.split("/")[0] in ignored or name in ONLINE_ONLY:
            continue
        if any(part.startswith(".") for part in name.split("/")):
            continue
        # Cloudflare redirects /index.html to /, and a page cannot be served from a redirect.
        yield "./" if name == "index.html" else f"./{name}", path


def main():
    files = {url: hashlib.sha256(path.read_bytes()).hexdigest()[:16] for url, path in game_files()}
    block = "const FILES = " + json.dumps(files, indent=1) + ";"
    before = WORKER.read_text()
    after, count = re.subn(r"const FILES = \{.*?\};", lambda _: block, before, count=1, flags=re.DOTALL)
    if count != 1:
        sys.exit(f"{WORKER}: no list of files to replace")
    if after != before:
        WORKER.write_text(after)
        print(f"{WORKER}: {len(files)} files listed")


if __name__ == "__main__":
    main()
