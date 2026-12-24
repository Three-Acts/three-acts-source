# CMS sortable interaction functional review

## Verdict: pass on final candidate2

The focused real-browser workflow passed on frozen preview `http://127.0.0.1:5252` with isolated local API `http://localhost:5251`. The runner reported **1/1 scripts passed** and every explicit assertion passed.

## Verified behaviors

- Services rows displayed Cedar House's saved ID order and exposed three drag handles with keyboard sorting instructions.
- Mouse drag moved the last service to the first position and saved the order.
- Home moved the focused last service to the top; End moved the focused first service to the bottom. Both changes persisted and announced the resulting position.
- A Chromium CDP touch gesture moved the last service to the first position. The pointer event reported touch input and the third row as the start row.
- The first selector omitted sibling selections. After removing a row, Add services delivered offered only Brand film, the unused service.
- X removed only its selected row; adding the unused service preserved the other IDs and autosaved.
- Reload retained the ordered service IDs and matching named labels. The disposable case-study fixture was deleted and the API returned 404 for it.

No publishing or deploy request was made in this focused workflow.

## Failure history and resolution

An initial touch attempt was a harness error: it measured row coordinates before enabling touch emulation, which changes the coarse-pointer layout. Its stale coordinates placed pointerdown on the wrong row. Measuring after enabling touch emulation fixed the test; the subsequent CDP trace began on the third service row and the reorder passed.

A separate real drag edge case was found. Starting near the bottom edge could trigger downward auto-scroll during the first upward movement, changing row positions before the drop. The final candidate limits auto-scroll to movement toward the corresponding edge and prevents focus scrolling from perturbing the drag. Candidate2 passed mouse and touch reorder at that edge position.

## Evidence

- Repeatable browser workflow: [studio-sortable-references.js](/Users/Craig/Developer/Projects/three-acts/docs/reviews/composer-integration/browser/studio-sortable-references.js)
- Passing final-candidate2 log: [studio-sortable-references-candidate2.log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/studio-sortable-references-candidate2.log)
- Reloaded editor screenshot: [suite-references-reloaded.png](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/suite-references-reloaded.png)
- Run instructions: [browser README](/Users/Craig/Developer/Projects/three-acts/docs/reviews/composer-integration/browser/README.md)

The uploaded image from the earlier composer review remains only in its isolated temporary API store; this sortable review did not upload assets.
