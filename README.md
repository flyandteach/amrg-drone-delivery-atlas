# AMRG Drone Delivery Hub Atlas

The December 18, 2026 report is a fixed baseline. The online directory applies evidence-backed updates from the review log. The three opening statistics remain tied to the original survey and its denominators.

The [public atlas](https://amrg-drone-delivery-atlas.flyandteach.chatgpt.site) is available to readers without a sign-in. The public deployment serves its review log from D1 and full-resolution images from R2. Original report links in the owner's ChatGPT Library stay private. The monthly refresh is paused. A future automated update needs an authenticated publication path.

Baseline data and source exhibits were imported from version 5 of the Word atlas. The Site Worker bundles small preview images as a fallback for the originals.

## Build and verify

Run `scripts/build.py` with the workspace Python runtime and Pillow, then `node scripts/check.mjs`. The committed data and images are sufficient to rebuild the Site. Import the Word edition with `scripts/import_atlas.py` only when preparing a revised baseline.
