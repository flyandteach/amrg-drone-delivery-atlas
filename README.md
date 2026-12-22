# AMRG Drone Delivery Hub Atlas

The December 18, 2026 report is a fixed baseline. The online directory applies evidence-backed updates from the monthly review log. The three opening statistics remain tied to the original survey and its denominators. The full Word atlas is linked from the site.

## Monthly review

Use the linked Site's current production URL and owner-private service access. Confirm the Site is still owner-private. Obtain the current per-Site authorization from the native Sites get_site tool at run time. Pass it in the documented header only to the matching Site. Never store it in the source repository or the browser.

1. Read the reviews at `GET /api/reviews` and baseline records at `GET /atlas.json`. Focus on credible developments since the previous review, locate affected existing records by site ID and prevent duplicate sites.
2. Review the FAA public environmental documents and package delivery pages, and search official local planning, zoning, permit, hearing or council sources and operator announcements for current changes. Treat approval and operating status as distinct. Preserve uncertainty and use dated direct URL evidence for each update. Use sourced footprint coordinates and authoritative interpretation for any housing or noise change. When evidence is insufficient, record the gap as unresolved. Limit the review to the material checked and avoid nationwide completeness claims.
3. Submit one JSON review record with HTTP POST to `/api/reviews`, using `Content-Type: application/json` and `X-Atlas-Write: monthly-review` along with the native Sites service-authorization header. The body is `{period, checked, kind:"review", summary, sources, changes}`. Period is the Pacific calendar month as YYYY-MM and checked is its completed date as YYYY-MM-DD. Sources are arrays of `{title,url}` with direct HTTP(S) records. Even when a scoped review finds no verified changes, include sources actually checked and an empty changes array.
4. A change is `{id, action:"update"|"add", summary, sources, ...fields}`. Use existing IDs exactly. Optional fields are title, state (postal code), operator, location, category, housing (Inside, Outside, Unresolved), and detail (keyed by Milestone, Facility and zoning, Zoning, Vicinity, ¼-mile housing, Community and approvals, FAA noise or Reference point). Additions need their title, state, operator, location, category, housing and detail.Milestone. Omit uncertain new details instead of guessing. Do not remove historical facilities. An optional maximum of 35 changes is supported per review.
5. Read back `GET /api/reviews` and verify the saved period and changes. The same period and kind write idempotently, so a retry does not produce duplicate months. If evidence access or write authorization fails, preserve the existing site, report the blocker, and do not mark the review complete.

Baseline data and source exhibits were imported from version 5 of the Word atlas. Runtime updates persist in D1 without a redeploy. Original assets are in R2, backed by small previews bundled into the Site Worker. If access changes away from owner-private, review the update endpoint's authorization before publishing that change.

## Build and verify

Run `scripts/build.py` with the workspace Python runtime and Pillow, then `node scripts/check.mjs`. The committed data and images are sufficient to rebuild the Site. Import the Word edition with `scripts/import_atlas.py` only when preparing a revised baseline.
