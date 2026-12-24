# Composer integration, branding and table-marker delivery

7 November 2026. Integrated remote `origin/main` at `ef36d30` (PR #25 / `5014337`) with the newer local CMS. This is composable content-field work; the previously reverted visual Designer is not restored.

## Logical commits

| Commit | Scope |
| --- | --- |
| `6bd0d1e` | Editorial validation, shared content contracts and published snapshots |
| `1a7fd47` | Composable authoring, dense controls, editor and publishing UI |
| `f923046` | Previous audit documentation and visual evidence |
| `8aef03e` | Merge remote composable fields into the current editorial system |
| `6997c4c` | Supplied inline Three Acts SVG icon/wordmark and matching SVG favicons |
| `2d87d19` | Keep live markers inside the full table's clipping boundary |

A final documentation commit records this verification. These are local commits on `main`; nothing was pushed. The integration merge retains the remote history rather than recreating it as an unrelated patch.

## Use the examples

Open [the running CMS](http://localhost:5204), then **Studio → Case studies**. “A calmer booking journey for Cedar House” demonstrates ordered services, Markdown, media, a nested testimonial and repeatable results. “Helping neighbours find Open Table” provides empty optional fields to populate. See [the composer guide](../../cms/composable-fields.md).

Content remains the first group and Articles the initial collection. The user server was restarted against its existing local data directory; the two Studio examples were confirmed there without replacing existing records. The supplied icon appears in the CMS, the full wordmark in the website header, and both use exact original path geometry with `currentColor`. The wordmark accepts an optional class for color styling. The [website preview](http://127.0.0.1:5242) serves the built site.

## Verification

| Check | Observed result | Evidence |
| --- | --- | --- |
| Automated suite, accepted source | 592 tests passed, zero failures | [Log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/tests-accepted.log) |
| Workspace type checks and lint | API, CMS and website pass | [Types](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/typecheck-accepted.log), [lint](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/lint-accepted.log) |
| Production builds | CMS passes, including its TypeScript check; website build passes | [CMS candidate4](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/build-cms-candidate4.log), [website](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/build-web-final.log) |
| Composer end to end | 27 assertions pass: named ID references, duplicate exclusion, add/remove/reorder, stable object IDs, Markdown, nested portrait/alt, autosave, reload, validation, local queue/publish/public snapshot | [Candidate4 log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/studio-cedar-house-candidate4.log), [independent functional review](functional-review.md) |
| Existing article workflow | 23 assertions pass, including formatted body, safe links, cover, reference, tags, autosave, reload, preview and publication | [Replay](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/article-regression-candidate3.log) |
| Missing-reference replacement, final candidate | Pointer and keyboard both persist the selected slug; 4 assertions pass | [Final replay](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/reference-final.log) |
| Keyboard regression, final candidate | 14 assertions pass: navigation, selection, errors, field focus and redirects | [Final replay](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/keyboard-final.log) |
| Independent rendered review | Desktop 1440/mobile 390 composer and branding pass; no horizontal overflow; Content-first order confirmed | [Interface review](interface-review.md) |
| SVG fidelity | All three icon paths and eight wordmark paths match supplied source exactly; inline SVG and currentColor confirmed | [Geometry](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/logo-paths.json), [rendered color](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/composer-integration/interface/brand-final.json) |
| Full-table live marker | All five seeded draft/live and queued/live dots fit inside the 16px cell without moving the glyph | [Screenshot](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-audit-r3/interface/live-dot/full-table-live-marker-inset.png) |
| Independent source review | PASS after resolving validation and Select reconciliation findings | [Review](code-review.md) |

Final CMS artifact: `/tmp/three-acts-composer-candidate-4`, entry `index-0ejeTYes.js`, preview `http://127.0.0.1:5248` against isolated file API 5235. Candidate2/3 visual and article evidence remains applicable: candidate4 changes only hidden/disabled option registration for repeated references. A fresh complete composer replay plus reference and keyboard regressions exercise that final change.

## Findings fixed during integration

- Kept the current field value API, rich-text editor, dense styling, autosave, error collection and publication snapshots while adding the older remote features.
- Made mock import/queue validation asynchronous without mutating a batch before validation completes.
- Protected top-level and nested read-only values on mock creation/import, matching API behavior.
- Enforced required Markdown on queueing and surfaced nested errors at their owning field.
- Fixed a reproduced data-loss bug: reordering three service references initially replaced the last ID with an empty value. Base UI could fall back to an original empty selection while options were removed/reinserted. Keeping sibling-selected options mounted but hidden and disabled preserves their registration. The final browser replay stores the exact expected order and still allows explicit clearing.
- Supplied a real local press-kit text download in place of the remote seed's nonexistent PDF.
- Removed redundant composer headings while retaining accessible group names.
- Moved the live dot 2px inside the clipped full-table cell; no additional badge width was introduced.

Earlier failures are retained. Initial test runs encountered in-progress merge errors; browser harness revisions corrected timing, accessible-name, collection-selection and API-limit assumptions. These are not counted as passes. The service reorder failure was a genuine product defect and required two implementation iterations. One focused seed timing test exceeded its 500ms budget under concurrent work; the accepted complete suite rerun passes the unchanged budget.

## Boundaries

Studio is demonstrated in the CMS; no public portfolio pages were added. The generated Studio migration is a local SQL artifact and has not been applied to hosted data. No external deployment was triggered. Typed references check existence but are not database foreign keys; nested `unique` is explicitly unsupported. Tests used disposable record copies and removed them. One uploaded test portrait remains only in the isolated temporary file store because the API has no asset-delete route.
