#!/usr/bin/env python3
"""Sets the App Store promotional text (the short line at the top of the
store page) for English and Portuguese. Apple allows this at any time,
without a review. Texts: PROMO_EN and PROMO_PT (at most 170 characters)."""
import os, sys
import create
from create import call, all_pages

texts = {"en-US": os.environ.get("PROMO_EN", "").strip(), "pt-BR": os.environ.get("PROMO_PT", "").strip()}
for k, v in texts.items():
    if len(v) > 170:
        sys.exit(f"{k} promotional text is {len(v)} characters; the limit is 170.")
app_id = call("GET", f"/apps?filter[bundleId]={create.BUNDLE_ID}")["data"][0]["id"]
versions = all_pages(f"/apps/{app_id}/appStoreVersions?filter[platform]=IOS&limit=20")
done = 0
for ver in versions:
    state = ver["attributes"]["appStoreState"]
    if state not in ("READY_FOR_SALE", "PREPARE_FOR_SUBMISSION", "WAITING_FOR_REVIEW", "IN_REVIEW", "PENDING_DEVELOPER_RELEASE"):
        continue
    for loc in all_pages(f"/appStoreVersions/{ver['id']}/appStoreVersionLocalizations"):
        text = texts.get(loc["attributes"]["locale"])
        if text:
            call("PATCH", f"/appStoreVersionLocalizations/{loc['id']}", {"data": {"type": "appStoreVersionLocalizations", "id": loc["id"], "attributes": {"promotionalText": text}}})
            print(f"Promotional text set: {ver['attributes']['versionString']} ({state}) {loc['attributes']['locale']}")
            done += 1
print("Done." if done else "No version found to update.")
