#!/usr/bin/env python3
"""Updates the name and description of Play Games achievements that already exist,
from tools/gamecenter/items.json (only the ids given in UPDATE_IDS, comma separated)."""
import json, os
import create
from create import call, bundle, LOCALES, HERE
items = {a["id"]: a for a in json.load(open(os.path.join(HERE, "..", "gamecenter", "items.json")))["achievements"]}
ids = json.load(open(os.path.join(HERE, "ids.json")))
base = "https://gamesconfiguration.googleapis.com/games/v1configuration/achievements/"
for tok in [x.strip() for x in os.environ.get("UPDATE_IDS", "").split(",") if x.strip()]:
    a = items[tok]; gid = ids[tok]
    cur = call("GET", base + gid)
    cur["draft"]["name"] = bundle({k: a[k]["name"] for k in LOCALES})
    cur["draft"]["description"] = bundle({k: a[k]["desc"] for k in LOCALES})
    call("PUT", base + gid, json=cur)
    print("Updated", tok, "->", a["en"]["name"])
