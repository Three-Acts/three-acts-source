# CMS design refinement evidence

7 November 2026. This refinement follows the user's screenshot feedback and [contract](contract.md). Earlier audit scores are historical; this document does not carry forward their visual acceptance.

## Delivered behavior

- Desktop small buttons are 24px high and fields 28px. Collection header bands share a 40px height. Coarse-pointer action targets retain a 40px minimum.
- Fields and rich-text body use 11.5px text. Slug editing is sans-serif; its URL hint remains monospace.
- Record, site/page settings and redirect forms use available width.
- Publish is a label and chevron. Its anchored panel contains the current destination, queued count and collection/item details. Only confirmation starts publication. Retry has its own anchor and returns focus to its own trigger.
- Reference selectors use purple, show the referenced item's name/status, and identify the target collection in their popup. Stored slug values remain unchanged. Live markers overlay a fixed-size status glyph instead of shifting the column.
- Destructive actions share the primary button's interaction treatment with solid red and white text.
- Desktop media previews preserve their intrinsic ratio and match the details column height. Narrow image cards use a bounded, contained preview above full-width details.

## Reproducible build

Final immutable candidate: `/tmp/three-acts-cms-design-refinement-candidate-3`, entry `index-DeSZSYPu.js`, served at `http://localhost:5232` against isolated file API5226. User development server remains at `http://localhost:5204` against API5205. No hosted data or external deployment was changed.

Source checkpoint: `/tmp/three-acts-cms-design-refinement-start.tgz`. Existing unrelated changes were preserved.

## Checks executed

| Check | Result and scope | Evidence |
| --- | --- | --- |
| Root tests | 579 passed, zero failed | [Unit log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/unit.log) |
| Focused styles/reference/composition | 15 passed | [Focused log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/targeted-tests.log) |
| CMS lint and final build | Passed; build includes TypeScript check | [Lint](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/lint-final.log), [final build](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/build-candidate3.log), [final media lint](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/lint-media-final.log) |
| Article workflow, candidate2 | 23 assertions passed: formatting/link safety, autosave, tags/reference/cover, reload, preview, validation, queue and public content | [Final browser log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/editor-final.log), [script](browser/article-workflow.js) |
| Unavailable reference replacement, candidate2 | Pointer and keyboard both persist the selected author slug; four assertions passed | [Final browser log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/editor-final.log), [script](browser/reference-replace.js) |
| Retry origin, candidate2 | Panel begins 8px below Retry; Escape restores Retry; ordinary Publish still opens normally; no application errors | [Final browser log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/editor-final.log), [script](browser/retry-origin.js) |
| Publication options | 11 assertions passed: count inside, destination/queue detail, cancel safety, local promotion, failure and rebuild-only retry preserving new queued edits | [Publication log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/publication-verified.log), [script](browser/publication-options.js) |
| Editor focus | 12 assertions passed on candidate1 | [Focus replay](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/editor-verified.log) |
| Media layout and gallery interaction | Seven focused checks passed on final dev source for square/portrait/landscape, alt/no-alt, narrow intrinsic ratios, and keyboard reorder | [Measured results](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/media-final/media-layout-results.json), [script](browser/media-layout-regression.mjs) |
| Candidate2 responsive interface replay | 1440/1920/390-touch/720: no horizontal overflow or application errors; Escape restores Publish focus and outside clicks dismiss the panel | [Measured review](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/interface/final-review.json) |

Publication and focus integration used candidate1 (`index-DvURVJyA.js`). Candidate2 differs only by removal of duplicate accessible status text in reference choices; the affected reference workflows were replayed on candidate2. Candidate3 changes only the narrow media preview frame: it now preserves intrinsic aspect ratio within 160px bounds. The media matrix ran against the same final source on dev5204 because `/field-controls` is a development-only route; a production-build attempt timed out waiting for that unavailable screen and is retained in `media-final.log`. Independent review verifies the real record image on candidate3. Publication checks promoted only disposable local data; deployment returned a stubbed 503. Retry-origin used stubbed publication and deployment responses solely to establish the retry UI state.

Initial browser attempts hit local disk exhaustion; their failed logs remain in the output directory. After removing only obsolete task-owned temporary copies, browser checks ran sequentially. Earlier editor selectors also expected names without the newly visible status; final scripts assert the actual name and status and continue to verify stored data. These earlier failures are not counted as passes.

An early visual harness sampled focus 100ms after Escape, before the 150ms exit transition completed. The final review waits for the dialog to disappear and then checks trigger focus with a bounded wait; all four viewports pass. No implementation change was needed for this timing mismatch.

## Boundaries

The destination panel currently identifies the supported current site. Multiple staging/production destinations require actual configuration and backend support; none are simulated as working choices. This pass does not establish hosted deployment behavior or broaden the previous audit's backend scope.

Independent source and rendered interface reviews are recorded separately alongside this document. The interface reviewer identified narrow square-frame letterboxing in candidate2. Candidate3 removes that frame constraint: landscape160×90, portrait96×160, square160×160. Final media assertions check both bounds and intrinsic ratios.

## Visual artifacts

- [Full-width desktop editor](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/interface/desktop1920-editor.jpg)
- [Publish options and queued changes](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/interface/desktop1920-publish.jpg)
- [Reference options](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/interface/desktop1920-references.jpg)
- [Narrow Publish panel](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/interface/mobile390-publish.jpg)
- [Measured responsive review](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/interface/final-review.json)
- [Independent source review](code-review.md)

- [Final narrow media screenshot](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-design-refinement/interface/mobile390-final-media.jpg)
- [Independent interface review](interface-review.md)
