#!/usr/bin/env python3
"""Publishes an over-the-air game update.

Copies www/ into the website (websites repo: sites/accessible-backrooms/) and
writes ota/latest.json there: the game version (const VERSION in
www/index.html), the oldest app version that can take it (--min-native,
default 1.7), and the SHA-256 of every game file. Pushing the websites repo
then publishes both the website and the update; the apps download only the
files whose fingerprint changed.

Usage: python3 tools/ota/publish.py /path/to/websites [--min-native 1.7]"""
import hashlib, json, os, re, shutil, sys

here = os.path.dirname(os.path.abspath(__file__))
www = os.path.normpath(os.path.join(here, "..", "..", "www"))
site = os.path.join(sys.argv[1], "sites", "accessible-backrooms")
min_native = sys.argv[sys.argv.index("--min-native") + 1] if "--min-native" in sys.argv else "1.7"
version = re.search(r"const VERSION='([^']+)'", open(os.path.join(www, "index.html"), encoding="utf-8").read()).group(1)

manifest = []
for root, _, files in os.walk(www):
    for name in sorted(files):
        if name.startswith("."):
            continue
        full = os.path.join(root, name)
        rel = os.path.relpath(full, www).replace(os.sep, "/")
        h = hashlib.sha256(open(full, "rb").read()).hexdigest()
        manifest.append({"f": rel, "h": h})
        dest = os.path.join(site, rel)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy2(full, dest)
os.makedirs(os.path.join(site, "ota"), exist_ok=True)
json.dump({"version": version, "minNative": min_native, "manifest": sorted(manifest, key=lambda m: m["f"])},
          open(os.path.join(site, "ota", "latest.json"), "w"), separators=(",", ":"))
print(f"OTA {version} (needs app {min_native}+): {len(manifest)} files. Now commit and push the websites repo.")
