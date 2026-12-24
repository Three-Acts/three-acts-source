# Composer integration functional review

## Verdict: pass on candidate4

The case-study composer workflow passed on the frozen preview `http://127.0.0.1:5248` against the isolated local API `http://localhost:5235`. The candidate4 run finished with **1/1 browser workflow passed** and all explicit assertions passed.

## Verified workflow

- Created Cedar House and Open Table case-study copies through the local API, without changing the shared demo records.
- Confirmed an unknown Client reference is rejected with HTTP 400 and the saved reference remains unchanged.
- Confirmed Client and Services IDs render as target names, and selected sibling Services do not appear in the other pickers.
- Rendered Markdown heading, emphasis and list; raw script markup was not executable. Markdown edits autosaved and the source and rendered preview persisted after reload.
- Added Brand film, moved it between existing service references, and confirmed the saved order was exactly `service-strategy,service-film,service-development`. The selector still hid already-selected siblings.
- Added, reordered and removed repeated Project results. Existing result IDs remained attached to their values and persisted after reload.
- Edited nested testimonial text and Markdown; uploaded a local SVG portrait; confirmed the nested object ID, path, filename and alt text persisted through reload.
- Cleared the required story, Client and Services references. Queueing showed inline errors for all three and did not queue the draft. Restoring a named Client and service succeeded.
- Queued only the review fixture, confirmed it was the sole case-study queue item, then published it using the collection-scoped local API. The public API returned the fixture and the published snapshot matched the saved values.
- Confirmed zero `/api/deploy` requests. The fixture records were deleted in cleanup; a follow-up public API query found no QA fixture records.

Candidate1 and candidate3 had reproduced a Services reorder bug that replaced the old selection with an empty value. Candidate4's change, which keeps excluded options registered but hidden and disabled, passed the same workflow and explicit clearing path.

## Evidence

- Repeatable workflow: [studio-cedar-house.js](/Users/Craig/Developer/Projects/three-acts/docs/reviews/composer-integration/browser/studio-cedar-house.js)
- Run instructions and safety scope: [browser README](/Users/Craig/Developer/Projects/three-acts/docs/reviews/composer-integration/browser/README.md)
- Passing candidate4 log: [studio-cedar-house-candidate4.log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/studio-cedar-house-candidate4.log)
- Published fixture screenshot: [suite-cedar-house-published.png](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/suite-cedar-house-published.png)
- Earlier reproduced regression: [studio-cedar-house-candidate3.log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/studio-cedar-house-candidate3.log)

The portrait upload remains as a file in the isolated local API store because the API has no asset deletion route. The asset path is recorded in the passing log; the case-study records themselves were removed.
