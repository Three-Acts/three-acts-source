# Build a client website

Start with Three Acts Web for Astro routes and presentation. Source manages the site. The shared API enforces its capabilities and handles business operations. Use the SDK for website access and keep bespoke styling and interactions in the client repository. [Three Acts Web](https://github.com/Three-Acts/three-acts-web)

## 1. Install and run matching checkouts

Use Node.js 24 and npm 11. Start new site code from an approved revision of the Web template. Source, API and Web each run from their repository root. Source and Web install the private SDK release pinned in their lockfiles. Source also installs the API-generated authoring release for its management screens. API installs directly with `npm ci`.

For local development against an unpublished candidate, use the compatible SDK and authoring release files from the producers. In each Source and Web checkout, point the installer at their local release directory and install the lockfile. The installer verifies each archive against the SHA-256 digest in `platform-release.json`.

```sh
THREE_ACTS_RELEASE_DIR=/absolute/path/to/releases node scripts/install-platform.mjs
npm ci
cp .env.example .env
npm run dev
```

Use the API root's `.env.example` and `npm run dev` to start a disposable API on port 5175. Start Source in REST mode with `VITE_CMS_BACKEND=rest` and `API_ORIGIN=http://localhost:5175`. Source defaults to mock mode without configuration. Web's `CONTENT_SOURCE=mock` builds sample content without the API. [Source setup](../../README.md) · [API setup](https://github.com/Three-Acts/three-acts-api#readme) · [SDK release workflow](https://github.com/Three-Acts/three-acts-sdk#readme)

## 2. Register the site and compose capabilities

1. Open the client workspace in Source. A Three Acts administrator creates the workspace if needed. If the site belongs to a project, use **New project** and select it in the **New site** dialog. Record the immutable workspace key and site slug. Grant workspace membership to the editors who need it.
2. Choose the site's capabilities in the **New site** dialog, or later from **Manage capabilities…** on its card. Save the site's required set or choose **Use platform defaults** to inherit its API configuration. An empty selection disables every optional capability. The effective set comes from the saved setting, then the site-scoped `PLATFORM_FEATURES`, then the legacy defaults. The API applies its rules to requests independently of the build. Rebuild the website after a capability change. [Capabilities and dependencies](capabilities.md)
3. Build with `CONTENT_SOURCE=api` and `PUBLIC_WORKSPACE` set to the immutable key. Set `PUBLIC_SITE` for a named site or leave it unset for `main`. The SDK sends these as `X-Workspace` and `X-Site`. Set `VITE_SITE_URL` to the canonical website origin and `PUBLIC_MEDIA_ORIGIN` to the separate public media origin.
4. Set `API_ORIGIN` for the template's same-origin runtime proxy and allow an optional `CONTENT_API_ORIGIN` override for published-content requests at build time. For direct browser requests, use `PUBLIC_API_URL` ending in `/api` and allow the actual website origin in API CORS. The Web build reads `GET /api/site/features` for the same site. An explicit `PUBLIC_API_URL` takes precedence, then `API_ORIGIN`. A build-only `CONTENT_API_ORIGIN` is sufficient for a site with Auth, Commerce and Forms disabled. Leave `SITE_FEATURES` and `SITE_PRESET` unset to use that set. An explicit declaration is an assertion and a mismatch fails the build. [Web environment example](https://github.com/Three-Acts/three-acts-web/blob/main/.env.example)

| Website example | Optional capabilities |
| --- | --- |
| Editorial pages with no runtime functions | Empty set |
| Marketing with enquiries | `forms` |
| Customer portal with order history | `auth,order-history` |
| Store with guest checkout | `commerce` |
| Store with customer accounts | `auth,commerce`, which also enables order history |

Add `analytics` where tracking is required. In mock mode, use `SITE_FEATURES` with a comma-separated list or an empty value. The legacy `SITE_PRESET` aliases are `full`, `marketing`, and `authenticated`.

## 3. Add editorial content and relationships

Use the existing collections for content editors draft, preview and publish. For new additive collections, give the platform operator a site-scoped `CMS_EDITORIAL_COLLECTIONS` descriptor. It supports the `custom-` prefix, built-in title and slug fields, scalar fields, rich text, and single or ordered multiple references to editorial collections in the same site's registry. Consider a `custom-lessons` collection with a `course` reference to `custom-courses`. Source uses its regular relationship picker. [Descriptor examples and schema migrations](https://github.com/Three-Acts/three-acts-api/blob/main/schema/README.md#per-site-editorial-collections)

For an isolated file-backed API, set the descriptor in the site's local environment. From the API root, generate initial SQL for a disposable PostgreSQL-backed fixture as follows. Changes to existing tables or published snapshots need an explicit migration.

```sh
npm --silent run schema:extensions -- /absolute/path/to/editorial-collections.json > site-editorial-collections.sql
```

Exercise the relationship with real records. Create a course and lesson in Source, select the course, and publish both. Use the SDK's published content client to load both collections at build time. Join target IDs against the published rows and handle missing targets. Confirm drafts and the additional collection on a second site remain inaccessible through the first site's public build. Keep orders, payments, inventory, identity, entitlements and progress behind authorised operations. [SDK content client](https://github.com/Three-Acts/three-acts-sdk#readme)

## 4. Request project access only where needed

Project membership groups the sites. Keep existing site identities, databases and unrelated workflows. Ask the platform operator to opt in to a named sharing policy for sites already assigned to the same explicit project.

- **Published editorial** selects an owning site and a collection allowlist. Call `listProjectRecords(collectionId)` from the SDK at build time. Verify an unrelated site cannot read the project view.
- **Shopper accounts and orders** use an explicit shop owner and member list. For a new, empty member portal, enable `auth,order-history` and leave `commerce` off. The owner runs checkout and manages the shared data in Source. Verify the same shopper can sign in at both sites and see their eligible order history. Exercise rejected token reuse between sites and confirm unverified guest order contact data stays private. Existing local shopper records require migration review before linking a portal.

The operator owns the storage and sharing configuration. [Project boundaries and configuration](security.md)

## 5. Wire dynamic actions and metadata

- **Local form builder pilot.** [Try a campaign form](campaign-forms.md) with a phone preview, a versioned choice field and a visitor who has the previous form open. This requires a local API and an existing configured form.
- **Forms.** Keep the existing contact, newsletter and enquiry forms where applicable. For additional site forms, use a scoped `PLATFORM_FORMS` descriptor. Read an enabled definition with the SDK's `website.forms.definition(formId)` call and send its revision with the answers. Rebuild or refresh the form definition after a stale-revision response. Verify Source's **Forms** area shows the saved fields to authorised editors and that answers stay out of published content, logs and analytics. [API form contracts](https://github.com/Three-Acts/three-acts-api/blob/main/docs/http-contract.md)
- **Media.** Use public media for files intended for visitors. Draft files uploaded to a public bucket can be read by URL. Use **Assets → Private files** in Source for editor-restricted files. Enable `PRIVATE_MEDIA_LOCAL=1` on an isolated local API and verify a scoped editor can open a file while an unrelated editor or anonymous visitor is denied. Keep private asset links out of generated HTML and public snapshots. [Media and credentials](security.md)
- **Checkout.** Set up the payment provider in the website's own code and keep its keys in the website's Vercel project. Request current cart prices through the API. If the quote advertises hosted payment, use the SDK's `startCheckout` and keep the same idempotency key when retrying the same request. Follow the API's approved HTTPS redirect for a pending attempt and query the API for status on return. Display the persisted status. The website checks the provider's webhooks with its own key. The API owns reconciliation and settlement. Use mock payments for local proof. [API finance contracts](https://github.com/Three-Acts/three-acts-api/blob/main/docs/http-contract.md)
- **SEO and analytics.** Configure the canonical URL, titles, social metadata, redirects and indexing in the site settings. Inspect the generated sitemap, robots directives and canonical links. If `analytics` is enabled, select the provider in Source, publish to update the built configuration, and exercise visitor opt-in and withdrawal. Keep form answers, customer identifiers and raw URLs with query strings or fragments out of tracking. [Web analytics](https://github.com/Three-Acts/three-acts-web/blob/main/docs/analytics.md)

The SDK's content client reads published snapshots during the build. Use the scoped runtime client for enabled browser operations. Use a request-local server client for authenticated server-side calls. Keep private data out of generated files and signing keys out of browser configuration. [SDK entry points](https://github.com/Three-Acts/three-acts-sdk#readme)

## 6. Verify and hand over the code

Run the Web checks and serve the generated site. For runtime interactions, use the development proxy or a disposable API fixture with the correct scoped settings. From the API root, run the shared integration suite. Run Source's REST browser suite for changes to the management experience. [Integration setup](https://github.com/Three-Acts/three-acts-api/blob/main/integration/README.md) · [Source browser checks](../../README.md#verify)

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

| Check | Evidence to keep |
| --- | --- |
| Static build | Published HTML, sitemap and public assets serve from the build after the local API stops. A draft stays absent. |
| Capability match | Enabled routes and islands appear, unrelated routes and API calls stay absent, and a mismatch with API capabilities fails the build. |
| Dynamic flows | Exercise real browser interactions for the enabled features. Check accepted and rejected requests, site and session boundaries, and keyboard use on desktop and mobile. |
| Publishing | Queue and publish an edit through Source. Use a loopback deployment fixture to check the selected site's rebuild trigger and status. Verify that a fresh static build contains the change. |
| Provider limits | Record the exact environment, fixture or provider, and the behavior actually observed. Successful local fixtures leave hosted setup and live-provider acceptance pending. |

Record exact repository revisions, capability configuration, site context and test results. For a later authorised launch, use the migration runbook for hosted bindings, recovery and the live acceptance gate. [Migration and rollback](migration.md)
