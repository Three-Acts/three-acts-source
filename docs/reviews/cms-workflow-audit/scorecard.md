# Independent CMS acceptance scorecard

6 November 2026. Functional assessor: `/root/contract_review`, separate from the implementation workers. This review applies the [rubric fixed before implementation](contract.md) to the retained browser results, replay scripts, regression tests and final source contracts. It also incorporates the independent [rendered interface review](interface-review.md) and [code review](code-review.md).

**Verdict: PASS for the defined existing editorial workflow. Every area reaches 9.0/10; the equally weighted overall score is 9.28/10.** These are evidence-based acceptance judgments for the inspected local result. They do not establish complete Webflow feature parity, production deployment success or accessibility certification.

## Score summary

| Area | Score /10 | Assessment owner |
| --- | ---: | --- |
| Authoring and recovery | 9.5 | Independent functional evidence review |
| Organization and bulk UX | 9.5 | Independent functional evidence review |
| Media and relationships | 9.0 | Independent functional evidence review |
| Publishing safety and clarity | 9.5 | Independent functional evidence review |
| Import/export | 9.0 | Independent functional evidence review |
| Settings and SEO | 9.0 | Independent functional evidence review |
| Visual design and craft | 9.5 | Independent rendered interface reviewer |
| Interaction UX and accessibility | 9.5 | Independent rendered interface reviewer |
| Code quality and composability | 9.0 | Independent code reviewer |
| **Overall: 83.5 ÷ 9** | **9.28** | Equal weights; no area below 9.0 |

The fixed criterion scale is 0, 1, 1.5 or 2. Scores of 1.5 identify a usable result with a concrete limitation; they are not rounded up to hide it. No unresolved major reproducible defect was identified in the assessed scope. The final independent rendered review inspected the built REST preview at port 5186, bundle `index-CDyCUOLv.js`, with stable Base UI 1.9.0. Material later changes require affected checks to be repeated.

## Functional criteria

### Authoring and recovery — 9.5

| Fixed criterion | /2 | Evidence and limit |
| --- | ---: | --- |
| Create/edit/duplicate | 2 | Real REST article creation, save/reopen and distinct-slug unpublished duplicate in [authoring results](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/authoring-results.txt) and [media results](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/media-results.txt). |
| Draft-safe saves | 2 | Browser compares every public record value before/after Save as draft; [public workflow regression](../../../apps/api/api/content/editorial-public-workflow.test.ts) covers memory/file persistence and disk reopen. |
| Required/unique validation | 2 | Incomplete browser queue retains typed content and identifies the missing cover. API/mock [lifecycle tests](../../../apps/api/api/_lib/cms/lifecycle-validation.test.ts) reject invalid required/typed values and duplicate slugs without partial mutation. |
| Dirty/discard/conflict recovery | 2 | Back/New Cancel and discard/reopen pass; independent controlled [main-workspace](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/async-races.log) and [settings](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/settings-races.log) delays preserve the active draft and dirty baseline. Interface reviewer exercised conflict/reload confirmation. |
| Clear save state and keyboard save | 1.5 | Persistent Saved/Unsaved/error states and actual Ctrl+S save/reopen pass. Explicit Save remains a memory/action step compared with Webflow autosave; the limitation is disclosed rather than counted as equivalent behavior. |

### Organization and bulk UX — 9.5

| Fixed criterion | /2 | Evidence and limit |
| --- | ---: | --- |
| Collection navigation | 2 | Actual article/category/product navigation, responsive collection selector and late-create navigation protection are retained in workflow/async results; independent final grid keyboard traversal passes. |
| Search/no-results | 2 | Browser finds the no-results recovery instruction and restores the view; [query tests](../../../apps/cms/tests/record-query.test.ts) cover combined field search and exclude spurious boolean/cross-field matches. |
| Status filtering | 2 | Actual Published rows are constrained; changing status clears hidden selections; reset restores the view in [organization/import results](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/organization-import-results.txt). |
| Useful sorting | 2 | Browser selects Name A–Z while retaining the filtered view. Pure query tests establish exact natural name/date order, stable ties, invalid-date placement and nonmutation; source integration uses that tested query. The browser assertion alone only proves retained rows, not their exact order. |
| Transparent safe bulk selection/actions | 1.5 | Visible scope, hidden-selection clearing, count confirmations, draft/unpublish eligibility and atomic backend bulk validation are verified. The full delete/export/status action matrix was not independently replayed through the browser; retained evidence is strongest for selection scope and lifecycle safety. |

### Media and relationships — 9.0

| Fixed criterion | /2 | Evidence and limit |
| --- | ---: | --- |
| Typed image/file handling | 1.5 | Actual SVG upload loads at its saved 320×180 dimensions after REST reopen. [File/video tests](../../../apps/cms/tests/file-video-persistence.test.ts) verify metadata, clearing and accepted/rejected uploads, but equivalent real-browser file/video upload paths were not executed in this audit. |
| Alt text/gallery ordering | 2 | Browser saves/reopens meaningful cover alt text; final [two-image Studio Theme gallery replay](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/gallery-results.txt) verifies keyboard ArrowDown reorder and REST persistence. [Image tests](../../../apps/cms/tests/image-persistence.test.ts) additionally retain add/remove/reorder metadata. The earlier one-image fixture attempt is not counted. |
| Author/category choice | 2 | Human-readable Author/Category selection is exercised through the article editor; author persists on reopen. [Reference tests](../../../apps/cms/tests/reference-options.test.ts) verify names, exact slug values and article/product target configuration. |
| Existing/unknown reference handling | 1.5 | Choice tests cover unusable/duplicate targets and stored-value fallback; source retains unknown values with a visible warning, cancellation-safe loading and Retry. A missing-reference/network-retry browser replay is absent, so this criterion is limited rather than awarded full proof. |
| Persistence and error feedback | 2 | REST upload/save/reopen, alt/dimensions and gallery order pass. Failed queue shows a persistent field-specific message without losing entered content; typed persistence/validation tests cover the remaining serialized formats. |

### Publishing safety and clarity — 9.5

| Fixed criterion | /2 | Evidence and limit |
| --- | ---: | --- |
| Live snapshot preservation | 2 | Draft-save browser comparison, memory/file public-route regression and [real Astro build assertions](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/public-build-results.json) show working drafts stay private while promoted content renders. |
| Queue validation parity | 2 | API/mock shared validation rejects invalid required/typed values before selected-set mutation; full-queue preflight rejects another collection's invalid item before promotion. Provider paging/RPC/migration evidence is documented [separately](supabase-snapshot-evidence.md). |
| Explicit publish scope | 2 | [Publication replay/results](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/publication-results.txt) reviewed 10 actual queued items across five collections; Cancel retained all ten. Review explains saved queue promotion and static rebuilding. |
| Progress/failure/retry | 1.5 | Injected deploy 503 after real local promotion leaves persistent recovery; deployment-only retry preserves a newly queued item. A successful hosted deploy/READY sequence was intentionally not performed, so production progress is not claimed as verified. |
| Unpublish distinction | 2 | [Explicit unpublish replay](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/unpublish-results.txt) proves Cancel preserves public data and confirm removes the public snapshot while keeping the editable item. A second actual Astro build removes its route; Save as draft retains the old live version. |

### Import/export — 9.0

| Fixed criterion | /2 | Evidence and limit |
| --- | ---: | --- |
| CSV parsing/mapping | 2 | Browser uses a mapped preview; [preview/parser tests](../../../apps/cms/tests/import-preview.test.ts) cover quoted multiline values, typed conversions, malformed quotes, duplicate headers and readonly exclusions. |
| Valid import feedback | 2 | Browser creates two unpublished category records, closes only after success, then reopens the imported item and verifies its multiline description. Create-only wording, count and preview are explicit. |
| Row-level failure clarity | 1.5 | Actual invalid numeric CSV reports Row 2 and disables import; tests cover exact physical rows for boolean/number/date/select errors and duplicate unique values. Backend failure is retained inline by source contract, but a backend-error dialog retry was not replayed through the browser. |
| Selection/full export | 1.5 | Actual Export view download is retained; independent file inspection finds 42 rows, all 17 registry/metadata headers, typed image JSON and true/false values. Selected export is source-wired to the visible selection, but a selected-only downloaded file was not separately inspected. |
| Round-trip field integrity | 2 | Browser verifies comma-containing and multiline imported text after REST save/reopen. Tests round-trip exported boolean/number/date/select/text through the shared CSV preview contract; system ID/status/read-only input is intentionally excluded. Full typed/media persistence evidence complements this rather than implying import-by-ID updates. |

### Settings and SEO — 9.0

| Fixed criterion | /2 | Evidence and limit |
| --- | ---: | --- |
| Site settings | 1.5 | Actual Site name persists across workspace remount, and the narrow section selector remains reachable in [settings results](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/settings-results.txt). Other site-section fields use the shared editor/save contract, but redirects/media/general-field combinations were not all saved in this browser audit. |
| Page selection/edit/save | 2 | Browser saves page SEO and remounts; independent multi-page delayed-save/reload assertions prove switching pages cannot install another page's values or saved baseline. |
| SEO previews/fallbacks | 1.5 | Browser observes saved SEO title in search preview; independent interface review inspects actual preview renders and source discloses approximate previews with failed-asset fallbacks. The replay named “fallback” does not explicitly clear each override and assert the complete search/Open Graph fallback matrix, so evidence is narrower than that label suggests. |
| Structured metadata validation | 2 | Invalid JSON-LD is visibly invalid and blocked; valid JSON-LD persists with keyboard save. Shared [schema-markup tests](../../../packages/cms-schema/src/schema-markup.test.ts) and final invalid-JSON toast inspection establish validation and feedback. |
| Navigation safety | 2 | Dirty Page→Site Cancel retains text; Discard permits the switch. Real optimistic concurrency and delayed page-A recovery preserve page-B edits/dirty protection; independent interface review confirms safe initial Cancel focus. |

## Independent design, UX and code criteria

These criterion scores are reproduced from their independent owners, rather than assigned by the implementation author. See the linked reviews for inspected states, repairs and practical limits.

| Area | Fixed criteria in contract order | Total |
| --- | --- | ---: |
| [Visual design and craft](interface-review.md) | Hierarchy/typography **2**; spacing/density/alignment **1.5**; coherent controls/states **2**; responsive hard states **2**; motion/reduced motion **2** | **9.5** |
| [Interaction UX/accessibility](interface-review.md) | Discoverable actions **2**; keyboard/focus/overlays **2**; status/errors/recovery **2**; responsive task completion **2**; terminology/low friction **1.5** | **9.5** |
| [Code quality/composability](code-review.md) | Base UI semantics/composition **2**; focused reusable components **1.5**; state/async integrity **2**; provider-neutral contracts **2**; meaningful verification **1.5** | **9.0** |

Visual limitations include long-title truncation in the 248px secondary list. UX retains explicit Save and a disclosed content-only preview. Code still has a broad workspace/editor action surface, and hosted provider rollout/concurrent production load remain untested. None is represented as an executed passing check.

## Benchmark coverage and acceptance boundary

The [frozen Webflow matrix](benchmark.md) remains authoritative for feature coverage. This scorecard does **not** award a numeric full-Webflow-platform parity score. Autosave, full rich documents, exact page-layout preview, scheduling, archive, import-by-ID updates, arbitrary schema/column editing, multireferences, localization and advanced collaboration/roles remain actual gaps. They were disclosed before acceptance and excluded from the existing single-brand daily workflow score; they have not been silently reclassified as implemented.

The local output covers real REST/file persistence and real public static builds. Hosted deployment and hosted Supabase configuration remain unverified. The additive published-snapshot migration must precede adapter rollout; historical snapshots of already-draft rows cannot be reconstructed, and publication is not a serializable multi-collection transaction. See [provider evidence and rollout limits](supabase-snapshot-evidence.md).

The retained [evidence index](evidence.md) links 411 passing root tests, typecheck/lint/build logs, browser replays and screenshots. The independent functional assessor reviewed those retained outputs and relevant tests/source without rerunning the shared browser or changing its fixtures. The interface/code reviewers separately performed the checks identified in their reports. Webflow ease-of-use comparison remains official-documentation-based; no timed live Webflow task comparison, native-touch study or manual screen-reader study is claimed.

There is no remaining acceptance blocker for the fixed local workflow contract. The deductions above and deployment/provider boundaries remain part of the handoff.
