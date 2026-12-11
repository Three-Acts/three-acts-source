# Platform restructuring acceptance

The reference system is the original repository at `3226919b75068021f929a4e17322ce1f4539e704`. The first extraction candidates are Source `ac3a416`, API `a14d9c7`, SDK `dffa71b` and Web `ea33d55`. Source retained all 232 original application source files and the extracted API retained all 35 original route handlers. That inventory defines the parity surface. Product workflows and deployment contracts require separate evidence.

## Repository and ownership checks

| Requirement | Implementation boundary | Required evidence |
| --- | --- | --- |
| Canonical Source | Rename original GitHub repository ID `1280255832` after preserving and applying the useful private candidate work. Keep the original history, public visibility and fork relationship. The duplicate is ID `1492305293`. | Verify all branch and relevant metadata, bundle the duplicate, verify the new public tree excludes private package artifacts, reconcile Git and deployment dependencies, and confirm only the canonical repository remains. |
| Standalone applications | Source is the root React/Vite application. The API uses one root entry point and application with internal domain modules. | Clean install, production builds, browser parity, route inventory, enquiry response/CORS/method parity and platform request isolation. Evaluate the live deployment roots independently. |
| SDK and wire contracts | The API owns wire sources and business rules. The SDK compiles the pinned public contract revision and supplies typed clients and environment-appropriate exports. Consumer setup hydrates the integrity-pinned private release. | Recreate the pack from clean checkouts, verify digest, install Source and Web by the documented setup, and inspect browser entries and package contents. Check private package access separately on the intended hosting and CI accounts. |

## Domain checks

| Domain | Working baseline and first extraction | Correction and proof in this round |
| --- | --- | --- |
| Core and site management | Workspace, project and site routing, scoped REST, environment feature gates, Source agency and deployment views. | Central feature selection drives API enforcement, authorized management and Astro route composition. Test capability changes, dependency validation, disabled routes and unavailable capabilities. |
| CMS | Editorial drafts, live snapshots, asset references, bulk/editor workflows, separate site records, scalar custom schemas and optional shared published collections. | Exercise original editor parity. Extend approved custom relationships through the same validation, editor and SQL paths. Verify separate sites and a real publication and rebuild fixture. |
| Auth | Agency roles, memberships, customer identities and per-site sessions. | Verify opt-in project-owned accounts and order reads using selected site capabilities, bound sessions and registered data owner. Existing site-scoped behavior remains the default. |
| Commerce | Published catalogue, cart, server-side quote, mock checkout and site-scoped orders. | Check stock, discount and order visibility through real checkout routes. Verify storage and session behavior when the visitor changes identity. |
| Finance | Mock provider, direct processing before independent order and inventory writes, CMS-editable payment states. | Verify durable checkout attempts, idempotency, signed provider events, settlement, recovery and same-project isolation. Exercise the provider adapter with controlled requests. Keep external payment acceptance tied to actual provisioned credentials. |
| Forms | Scoped built-in contact, newsletter and inquiry with validation and Source submissions. Separate enquiry mail contract. | Use approved site descriptors through the existing API and Source management workflow. Check invalid submissions, private answers, migration compatibility and legacy form continuity. |
| Media | Scoped CMS upload authorization, public R2 URLs and the existing media library. | Keep public uploads working. Verify private assets have independent non-public storage, site authorization, short-lived delivery and a real Source workflow. |
| SEO and analytics | Generated HTML, canonical metadata, sitemaps, redirects and editable analytics settings. | Verify indexing settings agree across HTML and discovery endpoints. Verify consent-aware tracking sends only approved events after consent and adds no third-party traffic to disabled sites. |
| Static delivery | Astro generated published content during build. Three presets selected optional routes. | Verify API-backed capability combinations, omitted page and browser entries, and a published page served after the API stops. Use the actual built website to exercise accounts and checkout. |

## Release evidence

API candidate `c6406168079424ab2f6c5d6f95dfe7b0c6721970` contains the consolidated application. SDK `226d67dd059d59abdabb6e5016a3ee4bbf851577` pins the API wire source at `c87f9a9`. The API follow-up changes a legacy feature-list parser, its test and a contract note. The app wire sources, authoring inputs and lockfile are identical across those two API commits. Web candidate `66af14d50366aab7f2298a4c93b2449b09c27cd8` uses that release. The Source revision containing this guide pins both release files.

| Private release asset | SHA-256 |
| --- | --- |
| `three-acts-sdk-0.2.0.tgz` | `d0110b5e75c3aee523617768acb715d3057730461323830b2c9eb7e6b5e46fdf` |
| `three-acts-authoring-0.2.0.tgz` | `06356a5228a04de9883ae2f71f5edbb61ad9068fb8d09e24e5cff980d2b1584c` |

Independent local reviews approved the consolidated transport and API capability boundaries, CMS relationships, private media, project shopper isolation, Finance safeguards, the consumer distribution path, and Web feature gating. The installed Vercel build adapter served 11 local HTTP checks including legacy enquiry behavior and exact webhook request bytes. The API SQL runner verified tenant isolation, ordered relationships, protected order data, and transaction reservation, settlement and expiry. Local browser checks exercised Source capabilities, private files, order fulfillment and existing editorial workflows. Built websites exercised shopper sessions, guest checkout, noindex output and static HTML served with the API stopped.

Use the [verification guide](verification.md) and [API integration runner](https://github.com/Three-Acts/three-acts-api/tree/c6406168079424ab2f6c5d6f95dfe7b0c6721970/integration) to repeat these checks. Live Stripe events, hosted R2 and email delivery, and deployment activation require a provisioned target. The code and GitHub repository migration can be accepted separately from those integrations.
