# Independent rendered interface review

Reviewer: `/root/interface_review`, 6 November 2026. Authority: the existing neutral dark CMS, blue actions, readable dense editorial controls, and the frozen [contract](contract.md)/[benchmark](benchmark.md). This is a refinement review, not a replacement identity study.

**PASS for the inspected final built REST preview at `http://localhost:5186/`, bundle `index-CDyCUOLv.js`, using Base UI 1.9.0. Visual design:9.5/10. Interaction UX/accessibility:9.5/10.** These are workflow-scoped acceptance judgments, not universal accessibility certification or full Webflow parity. No implementation code was changed by this reviewer.

## Criterion scores

Each criterion uses the fixed 0–2 scale. Minor limitations remain below; no unresolved material visual or interaction defect was found in the inspected scope.

| Visual design and craft | Score | Direct evidence |
| --- | ---: | --- |
| Hierarchy and typography | 2 | Desktop list/editor/preview establish navigation, title, editable content and actions at distinct levels. Field typography is legible; article preview has a useful reading measure. |
| Spacing, density and alignment | 1.5 | Consistent toolbar/table/editor grouping and larger 288px body improve long-form writing. Minor limitation: the248px secondary item list still truncates long editorial titles, sometimes requiring opening an item to disambiguate it. |
| Coherent controls and states | 2 | Shared fields, menus, buttons, status colors and confirmations remain coherent. Saved/unsaved/error/disabled states are distinct; clean Save is disabled consistently. |
| Responsive hard states | 2 |390px list/editor/settings and long modal fit without document horizontal overflow; selected-item context and publish actions remain reachable.720×500 layout comparison also passes. |
| Motion and reduced motion | 2 | Actual popup durations:150ms normally, at most0.01ms under reduced-motion emulation. Escape/focus restoration and interrupted reopen recover. |
| **Visual total** | **9.5** | |

| Interaction UX and accessibility | Score | Direct evidence |
| --- | ---: | --- |
| Discoverable actions | 2 | Create/import/export/search/status/sort are visible; Write/Preview sit with the article; mobile collection/page/section selectors preserve navigation. |
| Keyboard, focus and overlays | 2 | Grid has one tab stop; ArrowDown, End, Home and Enter work. Status selection works by keyboard; Escape restores the menu trigger; destructive guard starts on Cancel. |
| Status, errors and recovery | 2 | Persistent saved/unsaved/error feedback; navigation Cancel preserves drafts. Simulated conflict and confirmed reload work. Invalid JSON is blocked locally with field error and visible dismissible toast. |
| Responsive task completion | 2 | Read/edit/preview/settings/navigation, keyboard filtering and long-modal cancellation work at 390px; parent evidence separately covers real saved media/import/publishing tasks. |
| Clear terminology and low friction | 1.5 | Queue/rebuild/create-only import language accurately describes the model. Minor difference from Webflow: explicit Save still requires an action/memory step, despite keyboard save and dirty protection; content-only preview is correctly disclosed. |
| **UX total** | **9.5** | |

## Findings and repair loop

1. **Resolved — mobile selected-record context collapsed.** At 390px, the editor title shrank to `S…` beside status/queue/Save. Moving title/back/save-state to a complete first row preserves context; actions occupy the second row. Rechecked in the final build.
2. **Resolved — phone queued status clipped.** The 130px cell clipped `Queued to publish`. The phone visual label is now `Queued`, with the complete accessible name retained. Rechecked in the final build.
3. **Resolved — keyboard table traversal.** The original grid required tabbing through every row. The final grid provides one tab stop, arrow/Home/End navigation, Enter activation and hidden usage instructions. Verified through actual keyboard interaction.
4. **Resolved — long-form input density.** Body initially showed about three lines. Its final minimum height is 288px, with resize retained. Verified via rendered geometry and screenshot.

No foundational composition/identity failure was found. The administrative density suits the workflow; refinements preserve the settled visual language. Long titles remain deliberately truncated in lists, with complete content available in the editor/preview.

## Reproducible final evidence

Run with local REST preview/API already running:

```sh
/Users/Craig/.codex/skills/playwright/scripts/playwright_cli.sh -s=cms-interface run-code --filename docs/reviews/cms-workflow-audit/browser/interface-review-workflows.js
```

The [workflow script](browser/interface-review-workflows.js) and [successful log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/interface-review-workflows.log) exercise the final build. They use a seeded article for read/local-draft inspection, restore local changes and cancel publication. Reviewer requests did not publish, deploy or modify backend content.

Final screenshots:

- [Desktop list](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-list-desktop.png), [editor](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-editor-desktop.png), [preview](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-preview-desktop.png).
- [Phone list](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-list-narrow.png), [editor](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-editor-narrow.png), [page settings](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-page-narrow.png), [site settings](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-site-narrow.png).
- [Long publication review](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-publish-narrow.png), [field validation and toast](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-validation-toast.png), [720×500 layout comparison](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-final-zoom-equivalent.png).

Additional exercised paths:

- Page→Site dirty guard: Cancel preserved edited Meta title. Article→Back guard started focus on Cancel and preserved local Title on cancellation. [Guard screenshot](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-dirty-guard-narrow.png).
- Simulated 409 article PUT conflict: persistent banner disabled save/queue; Reload latest confirmation Cancel preserved text; confirmed reload fetched current server data. All PUTs were intercepted, so no backend write occurred. [Conflict screenshot](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-conflict-narrow.png).
- Simulated 503 publication failure: persistent banner accurately states no rebuild was requested; queue remained intact. Publication hook intentionally uses the persistent banner rather than duplicate toasts. [Failure screenshot](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/reviewer-stable-publish-error.png).
- Generic page validation toast: invalid JSON did not save, displayed an inline error and visible dismissible notification. Base UI intentionally hides high-priority toast dialog semantics from the accessibility tree until focused and announces through a separate alert; the test targets its DOM close control and waits through the starting transition.
- Fresh interrupted Select open→Escape→immediate reopen→Escape passed with a 2s click deadline. [Isolation log](https://github.com/Three-Acts/three-acts-source/blob/aa11567c4295eaaca0eb812999ab782ccfdeea20/output/playwright/cms-workflow-audit/select-interruption-isolation.log).

## Verification limits and diagnostic corrections

Development HMR changed hook signatures during concurrent edits and blanked early sessions. Hard reload restored them; final acceptance used a built preview with no HMR. The final run had no React/runtime errors; its one resource error was the pre-existing remote example favicon (`threeacts.dev`) failing DNS, handled by the preview's fallback.

A strict reload equality assertion failed once because the parent concurrently updated the same server fixture; the snapshot showed the authoritative new server data. Subsequent reviewer inspection used a separate article. Early exact transition-string assertions and immediate focus checks were corrected to numeric-duration checks and post-closing focus checks. A longer synthetic rapid-click sequence once attempted to click an already reopened, item-aligned Select through its covering option; final DOM was `data-open`, not a stuck ending portal. Fresh isolation passed, so no speculative source workaround was requested.

The 720×500 evidence is an effective200% layout/viewport comparison, not a measured browser zoom setting. Native touch devices, manual screen-reader operation, production deployment and live Webflow Designer tasks were not tested. Webflow ease-of-use comparison remains based on official documentation. Acceptance applies to the surfaces, states and contexts inspected here; material later UI changes require a corresponding recheck.
