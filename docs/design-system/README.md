# CMS design-system construction blueprint

The target Figma file is writable and contains the native library and screen
assemblies. This source inventory predates the delegated rebuild. Current IDs
are in [figma-state.json](figma-state.json); the active contract is
[rebuild-contract.md](rebuild-contract.md), with progress and handoff locations in
[triad-checkpoint.md](triad-checkpoint.md). The rebuild is still under independent
verification; existing objects alone do not establish acceptance.

[cms-inventory.json](cms-inventory.json) records the current CMS source for a
Figma recreation. It includes 18 component families, 65 rendered source modules,
32 semantic color roles, typography, geometry, states and screen compositions.
This inventory used static source inspection, not a new browser audit.

Source now lives at the repository root. Current implementation paths use
`src/`, and references to an old `apps/cms/` path in the inventory and source
map describe prior implementations. The captured Figma state and historical
verification reports retain the paths present when the evidence was recorded.

Run `python3 scripts/figma/make-source-map.py` to regenerate the source map
from the captured Figma state and the component inventory. The generator checks
current files and labels historical paths. Use
`python3 scripts/figma/make-token-manifest.py` to regenerate the token manifest
from the root-level theme.

Use exactly four variable collections:

| Collection | Contents | Modes |
| --- | --- | --- |
| Base | Raw colors, font families/weights/sizes/line heights, number scale | Default |
| Theme | Semantic colors aliased to Base | Light, Dark |
| Layout | Component/region dimensions, radii and size constraints | Default |
| Spacing | Padding, margin and gap aliases to Base numbers | Default |

Dark values match `src/theme.css`. Light is not implemented in the app:
the manifest's separate `lightModeProposal` is an authored starting palette,
not an implemented source match. Native Light aliases exist as a design proposal;
their presence does not imply Light mode is implemented in the running CMS.

Build the Figma library in dependency order:

1. Create the four collections and aliases; create reusable text/effect styles.
2. Build buttons, fields, select, checkbox, switch, tags, status and overlays.
3. Compose media tiles, relationship controls, ordered objects, Markdown and
   rich text from those primitives.
4. Compose sidebar, table/list, editor header/body/footer and settings regions.
5. Assemble Collections, record editor, Studio examples, Site/Page settings,
   login, CSV import and Publish review screens from instances.

Buttons Hug their labels and icons, with 24px/28px fine-pointer heights. Fields
Fill their parent with a 28px minimum, while textareas and rich/code editors use
their own minimum heights. Sidebar rows are 28px; table rows are at least 40px;
table column headers are 32px. The shared chrome header is 40px. The record
editor's header Hugs its content and can wrap; forcing it to 40px would clip its
title/save-state composition.

Keep the collection/settings sidebar at 248px on desktop. The open-record list
is 288px and appears from 1280px. Below 1024px there is no narrow layout: a
message covers the workspace until the window is wider or zoomed out. Main panels, form controls and row label regions
Fill; menus, status badges and action clusters Hug; icon controls, switch,
checkbox, media thumbnails and scrollbar thickness remain fixed. Put min-width
zero on flexible labels and controls so long content truncates or wraps without
stretching the frame. Overlays use preferred widths plus viewport clamps.

Component variants and state names are in `componentFamilies`; individual
source modules are in `sourceModuleInventory`. The source utility indexes are
lexical references, not computed measurements: responsive overrides and comments
can coexist. Prefer each family's `sizing` and `autoLayoutRules` when building.

The inventory task itself was read-only. Subsequent construction created native
objects in the target. Use current per-component evidence to assess instances,
aliases, Auto Layout and rendered states; historical construction scripts are
not a supported replay pipeline. Arrange comparison patterns with horizontal
and vertical Auto Layout rather than actual GRID layout.
