#!/usr/bin/env python3
"""Reads the newest TestFlight feedback: crash reports (with the crash log) and
screenshot comments. Prints them and saves crash logs in ./feedback/."""
import os, sys, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "gamecenter"))
import create
from create import call

app_id = call("GET", f"/apps?filter[bundleId]={create.BUNDLE_ID}")["data"][0]["id"]
os.makedirs("feedback", exist_ok=True)
bs = call("GET", f"/builds?filter[app]={app_id}&sort=-uploadedDate&limit=4")["data"]
print("Newest builds:", [(b["attributes"]["version"], b["attributes"]["processingState"]) for b in bs])
for kind in ("betaFeedbackCrashSubmissions", "betaFeedbackScreenshotSubmissions"):
    try:
        r = call("GET", f"/apps/{app_id}/{kind}?sort=-createdDate&limit=5&include=build")
    except Exception as e:
        print(kind, "->", e)
        r = {}
    builds = {b["id"]: b["attributes"].get("version") for b in r.get("included", []) if b["type"] == "builds"}
    print(f"===== {kind}: {len(r.get('data', []))}")
    for s in r.get("data", []):
        a = s["attributes"]
        b = (s.get("relationships", {}).get("build", {}).get("data") or {}).get("id")
        print(json.dumps({"build": builds.get(b), **{k: a.get(k) for k in ("createdDate", "comment", "deviceModel", "osVersion", "appUptimeInMilliseconds", "batteryPercentage", "deviceFamily")}}, indent=1))
        if kind.startswith("betaFeedbackCrash"):
            log = call("GET", f"/betaFeedbackCrashSubmissions/{s['id']}/crashLog", ok=(200, 404)).get("data")
            if log:
                text = log["attributes"].get("logText") or ""
                open(f"feedback/crash-{a.get('createdDate','x')[:19].replace(':','-')}.txt", "w").write(text)
                print("----- crash log (start)")
                print(text[:12000])
