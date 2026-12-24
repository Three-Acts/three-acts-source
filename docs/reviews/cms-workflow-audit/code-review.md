# Independent code review — 6 November 2026

Reviewed the CMS audit's working patch on `main`, excluding pre-existing `main.tsx` / field-controls workbench changes. Source review covered main workspace state, editor composition, shared validation, CSV import preview, query helpers, reference choices, article parser, publication controls, and the Supabase snapshot adapter/schema migration. Hosted Supabase configuration and production deployment were not exercised.

## Findings and repair evidence

| Finding | Consequence | Observed repair / evidence |
| --- | --- | --- |
| Late A save could replace B's saved baseline | B edits could become falsely clean and bypass navigation protection | Workspace scopes responses to the current collection/record; stable preview browser delay test retains B values and dirty guard |
| Publication refresh blindly replaced the current draft | Typing during refresh could disappear | Shared `mergeRecordResponse` keeps values changed since request start; controlled browser refresh delay retains typing and dirty guard |
| Late creation could install a record in another collection | Article draft could appear under Authors | Generation/current-collection guard; controlled New Article delay leaves Authors active |
| Bulk unpublish only recognized `published` status | Draft/queued edits with live snapshots could not be bulk unpublished | Eligibility now uses live snapshot presence; count/scope confirmation added |
| Supabase no-limit reads could stop at its configured response cap | Publication preflight could omit later queued rows | Adapter pages by actual response length with an ID tie-break; capped fake transport returns all 1,003 rows including final invalid item |
| Settings shared save/reload had the analogous stale-response baseline issue | Page B could lose its dirty guard after delayed page A response | Generation/token-scoped save/reload/upload state; final built-preview delay tests preserve B edits and dirty guard after delayed A save/reload |

## Independently executed checks

- 23 targeted regression assertions passed across API/mock lifecycle validation, CSV preview, record querying, reference choices and shared article parsing.
- 9 targeted tests passed: seven Supabase contract/schema tests and two response-merge tests.
- Stable built REST preview at `http://localhost:5186`, API/file backend at `http://localhost:5185`, desktop 1440×1000: all six controlled async assertions passed in [async-races.js](browser/async-races.js). [Executed output](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/async-races.log).
- Browser screenshots: [saved baseline](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/race-save-baseline.png), [late create navigation](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/race-create-navigation.png).

The refresh scenario stubs only publication/deploy responses to trigger the refresh callback without promoting the shared queue or requesting an external deployment. Save/create requests use real isolated local fixtures, removed in `finally`. An earlier HMR-interrupted run is not counted; the retained log is the stable preview run.

The new article parser preserves the prior public renderer's block/link behavior. Shared field validation, pure query/import helpers and child-composed semantic editor regions reduce duplication without introducing unnecessary context or changing provider boundaries. No additional material defect was found in the completed Supabase adapter and additive SQL changes under the tested local contract. Its migration must precede adapter rollout; historical live snapshots for already-draft rows cannot be reconstructed, and cross-collection publication is not a serializable database transaction.

## Final settings and composition review

The final settings hook uses collection/record/generation request tokens, mounted checks and shared response merging. Independently ran [settings-races.js](browser/settings-races.js) against the rebuilt REST preview: **five assertions passed**, including a real optimistic-concurrency conflict followed by delayed recovery across a page switch. [Executed output](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/settings-races.log), [save screenshot](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/race-settings-save.png), [reload screenshot](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/race-settings-reload.png). Dedicated local fixtures were removed after the run. The conflict scenario intentionally generates a rejected stale save; it is an expected error-path response.

The final table's roving row focus and Up/Down/Home/End handling were source-reviewed. The keyboard instructions, single tab stop and preserved Enter/Space activation fit its existing row interaction model. The final Base UI package uses `@base-ui/react`; semantic layout parts preserve ordinary DOM props/refs, while `render` composes controls with Toolbar and Dialog parts.

### Code quality and composability criterion scores

| Fixed criterion | Score /2 | Evidence and practical limit |
| --- | --- | --- |
| Base UI semantics/composition | 2 | Installed stable primitives; `render` composition; semantic frame parts with DOM props/refs; labelled Fields, Tabs, dialogs and controls |
| Focused reusable components | 1.5 | Shared validation/query/import/parser/merge helpers and child-composed frame/filter parts remove duplication; workspace hook still combines several editorial concerns and the record editor retains a broad action-prop interface |
| State/async integrity | 2 | Main and settings request scoping, response merging, draft/live separation, conflict recovery; eleven controlled browser assertions passed plus merge/lifecycle regressions |
| Provider-neutral contracts | 2 | UI remains behind CmsBackend; snapshot wire model retained; local and Supabase implementations share validation; additive provider migration and RPC remain server-side |
| Meaningful verification | 1.5 | Independently passed 32 targeted automated tests and eleven controlled browser assertions, with real local persistence and injected delays; hosted Supabase rollout and broad concurrent production load are outside the verified scope |

**Code quality and composability: 9.0/10.** No known material code defect blocks the scoped editorial change after repairs. This score describes the inspected local workflow and patch; it does not claim full Webflow feature parity.

Final verdict: **PASS for code/contracts in the inspected final patch**, including main/settings async safety and Supabase adapter/schema changes. Rendered visual approval belongs to the separate interface review. Hosted deployment/migration remains unapplied and unverified, with its rollout boundary documented.
