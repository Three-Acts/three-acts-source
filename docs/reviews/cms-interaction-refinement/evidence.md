# CMS interaction refinement

Delivered 7 November 2026 following the user's feedback on repeated reference labels, reorder arrows, media button inconsistency, reference priority and composer discoverability.

- Multi-reference fields now use one label and a compact list of related items, with drag handles, X removal and Add below. Mouse, touch, keyboard arrows and Home/End reorder the same stored ID array. Selected sibling choices stay unavailable without losing option identities.
- Repeatable composed fields use the same drag interaction and X actions. Dragging can scroll the editor at an edge; scrolling follows the drag direction so starting at the bottom does not shift an upward drop target.
- Incoming items appear in Relations immediately before Item details. The section is omitted when unused; legacy slug locks remain enforced. Typed ID relations include nested fields and live snapshots.
- Browse, Replace and Delete use the shared normal/danger button variants and retain upload focus behavior.
- Studio → Composer examples → **Nested objects and repeatable results** supplies populated object and repeated-object fields. This collection is confirmed on the user's local API. The generated migration is a local artifact; no hosted migration was run.

## Executed verification

| Check | Evidence |
| --- | --- |
| 595 automated tests passed | [Complete suite](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-interaction-refinement/tests-final.log) |
| Corrupt composed data renders an inline warning instead of crashing | [Regression](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-interaction-refinement/recovery-test-final.log) |
| Production CMS build and TypeScript check pass | [Final build](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-interaction-refinement/build-accepted-final.log) |
| CMS lint and final changed-file lint pass | [CMS](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-interaction-refinement/lint-final.log), [final files](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-interaction-refinement/lint-accepted.log) |
| Mouse, touch, Home/End, announcements, X, Add, duplicates, autosave, reload and cleanup pass | [Browser log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/studio-sortable-references-candidate2.log), [functional review](functional-review.md) |
| Desktop1440/mobile390 layout, Add focus, Relations placement, hidden empty Relations and composer examples pass | [Independent interface review](interface-review.md) |
| Media button dimensions/style/focus consistency:8 checks passed | [Artifacts](https://github.com/Three-Acts/three-acts-source/tree/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-audit-r3/media-buttons) |
| Independent source review passes | [Code review](code-review.md) |

Browser evidence used isolated file API5251 and a frozen CMS build at5252. Normal-layout visual evidence used the preceding build at5250; subsequent changes only protect malformed object keys and correct drag edge scrolling. Complete browser replay covers the final scrolling change. The unit suite precedes the last scrolling condition; the final build and browser replay cover that condition. User CMS remains at http://localhost:5204 with its existing file store.

Earlier failed browser logs remain preserved. Touch instrumentation initially measured coordinates before enabling coarse-pointer emulation, shifting target rows; the corrected harness measures after layout settles. The bottom-edge upward-drag issue was a real product finding and was fixed, then replayed successfully. QA fixture records were deleted. No deployment or push occurred.
