# Platform capabilities and website configuration

Compose the domains a website needs. The API owns capability settings, access rules, and operational state. The SDK gives consumers typed contracts and transport. Source lets authorised staff manage the selected website. Web controls its presentation and builds published content into Astro pages.

## Functional modules

| Module | Implemented platform foundation | Further work |
| --- | --- | --- |
| Core | Scoped site resolution, a shared response and error contract, API-owned capability definitions, and compatibility rules. | Expand platform telemetry and shared background processing as recurring workloads require it. |
| CMS | Editorial records, content relationships, validation, drafts, preview, publication and public snapshots. Operators can add distinct per-site collections with single or ordered multiple references. Explicit projects can opt in to selected shared published collections. | Broader extension field types and Source schema administration. |
| Auth | Staff and client editor roles, shopper registration, sessions and profile updates, identity management in Source, and account recovery. A configured project can share shopper identities between an owner website and selected portals. | General entitlements, membership policy, protected editorial content, and additional identity provider adapters. |
| Commerce | Catalogue, reviews, cart, discounts, authoritative quotes, checkout, inventory and orders. Project order history can share the owner website's data through authenticated read access. | Product variants, shipping and fulfilment integrations, marketplace settlement, and digital delivery. |
| Finance | Each website connects its own payment provider and starts a hosted payment against a durable attempt. The API reserves stock and discount usage, verifies signed outcomes, settles orders transactionally, and provides an authorised reconciliation operation. A local mock remains available for the demonstration flow. | Add provider adapters, refunds, subscriptions, invoicing, tax policies and operational reporting as separate capabilities. |
| Forms | Built-in contact, newsletter and enquiry forms and site-specific form definitions share validation and a submission endpoint. The API versions custom definitions, validates submitted values, keeps historical field snapshots, and uses a honeypot and process-local throttle. Source displays authorised submissions. | Attachments, distributed rate limits, and delivery and CRM integrations. |
| Media | Public library and signed upload path. Private files use editor-authorised operations and a separate private R2 bucket with short-lived signed download URLs. | Shopper entitlements for private media, asset processing, and advanced video providers. |
| SEO | Site and page metadata, canonical URLs, indexing controls, structured data, sitemap and redirects. Source edits settings and Web emits crawlable pages. | Extend the existing settings and build output for additional SEO needs. |
| Analytics | A website can opt in to consented public page views and form conversions through Plausible or Google Analytics 4. Source retains Fathom settings for custom sites. The standard Web template waits for a visitor choice and supports withdrawal. | Add consent-aware attribution and reporting where needed. Verify external provider traffic with the configured account before relying on it. |
| Site | Website identity, API-owned feature selection, deployment hooks and status, and Vercel domain management when configured. | Broader operational health, integration status, and audit views. |

These modules are responsibility boundaries inside the platform. Keep credentials, provider adapters, webhook validation, data access and background work in the API. The payment provider's adapter, keys and webhook are the exception and belong to each website. Assess scheduling as a shared operation when projects need the same reservation rules. Search can extend the existing CMS and its access controls. Realtime and communications support those capabilities. Community can combine Auth, content and moderation. Approval belongs with the affected workflow. Start reporting and AI as scoped functions in the domain they serve.

## Configure a website

In Source, open the website card menu and select **Manage capabilities…**. The scoped management contract is `GET` and `PATCH /api/cms/agency/workspaces/:key/sites/:siteSlug/features`. An authorised workspace administrator can save a list, save an empty list to turn off all optional features, or send `{ "features": null }` to inherit. The API refuses a change that would switch off a capability the site still uses. The response gives the effective list and the stored override. The API's inherited settings preserve sites configured with scoped `PLATFORM_FEATURES`. Existing sites with neither setting inherit Auth, Commerce, Forms and Order history. Analytics is opt-in.

An Astro build using `CONTENT_SOURCE=api` reads `GET /api/site/features` through the SDK for the selected site, then uses that profile and published snapshots to build static HTML. `SITE_FEATURES` is a comma-separated list for demo builds and an optional capability assertion for API-backed builds. A mismatch fails the build. `SITE_PRESET` is a shorthand for the existing demo profiles `full`, `marketing` and `authenticated`. Choose one local setting. The site's API configuration governs runtime access independently of a deployed website's older build.

| Website composition | Capabilities | Content, Source and dependencies |
| --- | --- | --- |
| Static editorial, portfolio or marketing | Empty, or `forms` and optionally `analytics` | Site and page settings, services, FAQs, testimonials, and optional posts or portfolio collections. Use Forms for leads and Analytics for consented measurement. The empty profile needs no browser call to the platform API for these optional features. |
| Account-enabled website | `auth`, plus `forms` if needed | Public help and onboarding content stay static. Signup, sign-in and account updates use the scoped API, a durable identity store and signed sessions. People management requires Source permissions. |
| Transactional website | `commerce`, optionally `auth` for accounts and order history, and `forms` if needed | Public catalogue and categories can build as static pages. Quotes and checkout use current prices and stock. Editors manage catalogue, discounts and orders within their role. Hosted payments require the Finance adapter and its migration. |
| Project customer portal | `auth,order-history` | Static public help pages and a customer account area. Configure a project shop owner and opted-in member instead of giving the portal its own checkout or copying operational records. |

Order history requires Auth. Auth and Commerce enable Order history together for signed-in checkout. Commerce alone permits guest checkout. An explicit project shop portal can use Auth and Order history without Commerce. The API independently gates reads, writes, the corresponding Source collections, and the People and Orders surfaces. Membership and roles still apply after a capability is enabled. After editing enabled functionality, rebuild the website so its generated routes and browser code match the API. See [Three Acts Web](https://github.com/Three-Acts/three-acts-web) for literal build settings and [building a website](build-a-website.md) for the workflow.

## Compose capabilities for recurring use cases

| Website category | Editorial structure | Operational requirements to assess |
| --- | --- | --- |
| Campaigns, landing pages, brand sites, showcases and documentation | Landing pages, articles, FAQs, resources and campaigns. | Forms and consented analytics as needed. |
| Directories, property, listings, jobs, hospitality and tourism | Listings, locations, venues, services and guides. | Search, enquiry routing, availability or reservations. |
| Learning, training and subscription content | Courses, modules, lessons and media. | Authorised access, enrolments, progress, recurring billing and private delivery. |
| Membership, community, customer portals and dashboards | Public help, policy pages and announcements. | Auth, application permissions, activity and scoped reports. |
| Physical and digital commerce, wholesale and marketplaces | Catalogue copy, categories and media. | Inventory, fulfilment, orders, payments, downloads, B2B approvals or marketplace settlement. |
| Events, tickets, reservations and appointment services | Events, venues, sessions, services and resource descriptions. | Availability, holds, bookings, tickets, payments and refunds. |
| Nonprofits, fundraising and donations | Programmes, impact stories and campaigns. | Donation records, recurring payments, receipts and consent. |

These compositions describe requirements agents can build towards. Choose reusable capabilities first. Use a controlled extension or project-owned function for bespoke rules such as course progression, a marketplace payout policy, or booking-specific cancellation terms.

## Separate content, private files and operational state

- **Editorial content.** An operator can provision a site's `CMS_EDITORIAL_COLLECTIONS` with a reviewed additive migration. Source uses its existing record editor and relationship picker. The API checks references against the selected site's records at save and publish time. Build a page from public snapshots and resolve related IDs against the target collection's published records. Use the [API schema guide](https://github.com/Three-Acts/three-acts-api/tree/main/schema) for available types, generated SQL and migration rules.
- **Project sharing.** Published collections are shared only through an explicit project definition and an allowlist. A separate opt-in shop binding can give approved portals access to the owner site's shopper profiles and each shopper's own order history. The owner site keeps its original store and checkout writes. Empty portals and session realm changes need migration review. Unrelated sites retain their stores. Private files, submissions and other operational data retain site access rules. See [tenant isolation and security](security.md) and [migration](migration.md).
- **Private files.** Keep editorial downloads intended for the public in the public library. Store editor-only files through the authenticated private file APIs. The API scopes access to the selected site and authorises each short-lived hosted download. Shopper downloads or attachments need their own authorised operation.
- **Operational records.** Orders, payments, inventory reservations, course progress, bookings, access entitlements and customer activity belong to the API operations that govern them. A Source management surface can expose authorised data and actions. Published content and generic record edits must preserve the underlying rules.

## Configure integrations

Define provider settings in the API for server integrations and keep secrets in its protected environment. Keep website use provider-neutral through SDK contracts. Expose differences such as deferred settlement or refund support as capabilities and states. When changing a provider, plan for existing references, subscriptions and transaction history.

- **Forms.** Configure custom definitions in the API's scoped `PLATFORM_FORMS`. Read an enabled definition through the SDK, render the fields in the website, and send the advertised revision with the submission. `text`, `textarea`, `email`, `boolean` and `select` are supported. Historical submissions retain the submitted schema labels and values. Keep form content out of analytics.
- **Storage.** Public media can use the site's public R2 origin. Hosted private media needs a separate non-public bucket and credentials and a closed editor authentication configuration. Govern keys and object access through the API.
- **Payments.** Set up the provider in the website's own code and keep its keys in the website's Vercel project: test keys for staging, live keys for production. Retrying uses the same idempotency key for the same operation. Only the API can advance a payment attempt into settlement, after the website confirms the outcome with the provider. Failed or expired terminal attempts release reserved stock and discount usage. An authorised operator can reconcile a known attempt against the provider. Local fixtures and simulated provider responses establish code behaviour. Live settlement evidence requires a provisioned provider and environment.
- **Analytics.** Enable the website feature and publish Source's provider settings. Web sends eligible page views and allowlisted successful contact, enquiry and newsletter events after consent. It omits form payloads, customer identifiers, query strings, fragments and referrers, and skips account and checkout routes. See the [Web analytics guide](https://github.com/Three-Acts/three-acts-web/blob/main/docs/analytics.md) for provider settings and event names.

See the [prioritised roadmap](roadmap.md) for work beyond the current foundation.
