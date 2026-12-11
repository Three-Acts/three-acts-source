# Verification

## V2 code handoff

Use the current acceptance matrix to map requirements to the exact candidate revisions and test results. The cross-repository runner lives at the API root under `integration/`. It exercises the unified API dispatcher, Source through its REST adapter and real Astro output, using isolated fixtures. Application-specific suites and independent reviews are separate evidence. Record their status against the same release candidate. [Acceptance matrix](acceptance.md) · [Integration runner](https://github.com/Three-Acts/three-acts-api/blob/main/integration/README.md)

At an intermediate v2 snapshot, the API root HTTP suite passed 13 of 13 checks through the flattened Source REST adapter and installed SDK v0.2. It covered enquiry compatibility, capabilities, project and workspace boundaries, publication and rebuild status, site schemas with references, configured forms, shopper sessions, mock checkout and approved project order history. A separate Stripe HTTP fixture suite passed 6 of 6 independently. These runs are candidate evidence. The final evidence record tracks compatible commit pins, clean setup and browser coverage. [Acceptance matrix](acceptance.md)

The current scope is local code and verification. Hosted package access, infrastructure configuration, real provider acceptance, deployed compatibility and repository cleanup belong to a separately authorised rollout. [Migration runbook](migration.md)

## Historical evidence from the first extraction

These v0.1 results apply to the recorded revisions. Paths below identify the historical layout and are retained to make the results reproducible.

### Release revisions

| Producer | Revision |
| --- | --- |
| Shared API candidate | [`a14d9c7723d87f39f7e9dbc3ba0d355055672df2`](https://github.com/Three-Acts/three-acts-api/tree/a14d9c7723d87f39f7e9dbc3ba0d355055672df2/platform) |
| SDK | [`dffa71b84402324c0d08f090d9bd51c6e663bf9c`](https://github.com/Three-Acts/three-acts-sdk/commit/dffa71b84402324c0d08f090d9bd51c6e663bf9c) · [v0.1.0](https://github.com/Three-Acts/three-acts-sdk/releases/tag/v0.1.0) |
| Source | The revision containing this report pins the SDK and authoring archives. |

| Archive | SHA-256 |
| --- | --- |
| `@three-acts/platform-contracts@0.1.0` | `6b2fa5532abd79b80fd6ce0c4643d5e8143aacbeb70611515df8aabec5fb4a67` |
| `@three-acts/sdk@0.1.0` | `4c5c784dcdf81303c242c484b8d246c85bcfc43746fe207de26f5ff083bc93f0` |
| `@three-acts/authoring@0.1.0` | `954452fcf884a4c04f06bf63e152760724a927ced075e26664d66486dff2fa0b` |

### Local candidate

The combined cross-repository runner passed nine tests, including its parent test. It started the real API HTTP development server, used Source's REST adapter and the SDK, and built and served the Astro template from a temporary checkout. [Integration runner and setup](https://github.com/Three-Acts/three-acts-api/blob/a14d9c7723d87f39f7e9dbc3ba0d355055672df2/platform/integration/README.md)

| Surface | Observed result |
| --- | --- |
| Organisation, project and site access | An authorised user could create a project and add two sites. The fixture denied restricted requests from an unrelated workspace and kept separate site publications independent. |
| Project editorial sharing and schemas | A sibling site could read an explicitly shared published collection. Unpublished or unconfigured content stayed unavailable. The Source adapter discovered and published records in a site-specific editorial collection. The SDK read the published records. |
| Publication and deployment | Source published through its REST adapter. The API used the selected site's hook and reached `READY` against a Vercel-compatible HTTP fixture. |
| Marketing and static hosting | Scoped forms worked and disabled account and commerce operations were refused. Astro built the configured non-main site, generated the expected sitemap and HTML, omitted customer and commerce routes, and served the result after the API stopped. |
| Customer and commerce | Shopper signup, session and private account access worked. The API quoted the cart, processed checkout through its mock provider, enforced order ownership, and updated stock. |

The extension SQL also passed a disposable PostgreSQL check. Applying the initial SQL twice succeeded. The service-role publication function published only queued rows, retained draft privacy, and kept an existing operational record intact. Anonymous and authenticated roles had no grants to the extension tables in the test. [Schema setup and verification](https://github.com/Three-Acts/three-acts-api/blob/a14d9c7723d87f39f7e9dbc3ba0d355055672df2/platform/apps/api/schema/README.md)

Source passed a clean install with the pinned archives, TypeScript, lint, 321 tests and a production-mode REST build. A build with mock mode configured for Vercel production was rejected. In Chrome, an authorised user created a project, assigned a site and renamed the project against a local API. The assignment persisted after reload. A client editor at 390 px could use the workspace overview with management actions unavailable. All 22 Chrome scripts in the REST suite passed, including conflict recovery, site feature gating, legacy API fallback and retry. A separate browser check autosaved a custom field in a site-specific Courses collection and verified the persisted value after reload. The full Chrome run used the released SDK and an authoring build that differed from the release by one legacy project predicate in the local agency simulator. The final authoring release passed the mock project tests.

### Hosted evidence limit

The local runs use temporary data, mock payment and a local deployment fixture. Hosted database, media, email, deployment and live payment integrations require their own acceptance evidence. Follow the runbook for hosted proof and rollback. [Migration runbook](migration.md)
