# Three Acts platform architecture

Source is the shared management application for Three Acts and authorised clients. Registered websites and applications use one shared API through the Three Acts SDK. Website teams start with Astro, compose the capabilities registered for their site, and own its presentation and bespoke experience.

## Repository ownership

| Repository | Responsibility | Reference |
| --- | --- | --- |
| [three-acts-source](https://github.com/Three-Acts/three-acts-source) | Standalone React and Vite management application at the root. Staff and clients manage the workspaces and sites they can access. | [Local setup](../../README.md) · [Website build playbook](build-a-website.md) |
| [three-acts-api](https://github.com/Three-Acts/three-acts-api) | One root HTTP application. Owns tenant resolution, capability configuration, contracts, authorisation, schemas, persistence and provider adapters, except the payment provider, which each website sets up itself. The existing enquiry route passes through the same dispatcher and preserves its external contract. | [Local setup](https://github.com/Three-Acts/three-acts-api#readme) · [HTTP contract](https://github.com/Three-Acts/three-acts-api/blob/main/docs/http-contract.md) · [Schema](https://github.com/Three-Acts/three-acts-api/tree/main/schema) |
| [three-acts-sdk](https://github.com/Three-Acts/three-acts-sdk) | Official `@three-acts/sdk` package. Provides typed transports and scoped clients for builds, browsers and server requests. | [SDK setup and exports](https://github.com/Three-Acts/three-acts-sdk#readme) |
| [three-acts-web](https://github.com/Three-Acts/three-acts-web) | Astro template for independent client repositories. Generates public pages and includes runtime features appropriate to the configured capabilities. | [Template setup and environment](https://github.com/Three-Acts/three-acts-web#readme) |

Three Acts Supply can provide components and design assets for a client website.

## Request and data flow

```mermaid
flowchart LR
  Staff[Staff and client users] --> Source[Three Acts Source]
  Source -->|SDK transport and editor session| API[Shared Three Acts API]
  Astro[Astro build] -->|SDK public content and site capabilities| API
  Astro -->|Rendered HTML and assets| Host[Static host]
  Visitors[Website visitors] --> Host
  Visitors -->|SDK dynamic actions| API
  API -->|Resolves site or approved project owner| Data[Scoped persistent data]
  API -->|Signed uploads, provider operations, deploy hooks| Providers[Configured integrations]
  Providers -->|Verified events and status| API
```

- **Management.** Source sends the selected workspace and site with the editor's session. The API resolves current permissions, effective capabilities and collection definitions. In local mock mode, the management UI uses API-authored fixtures. In REST mode, data and management decisions come from the API.
- **Static delivery.** Astro reads the API's effective capabilities, published content, SEO settings and redirects at build time. Astro includes the appropriate routes and islands for the site. Existing published HTML and assets can remain available during an API incident. A new build needs the API to produce a new static release.
- **Runtime.** Forms, shopper sessions, profiles, order history, stock, checkout and private operations use the API when needed. The API derives scope from its registry, validates live inputs and enforces role, record ownership and feature policy. Credentials and provider calls stay in the API.
- **Publishing.** Source promotes the selected site's eligible snapshots and can trigger that site's configured rebuild. Other sites consume explicitly shared published collections when their builds use the project content client.

## Contracts and dependencies

The API owns wire types, codecs and domain rules under `src/contracts` and its internal domain modules. A release of the SDK compiles the approved API contract revision into its public types and typed clients. Its build and browser entry points consume published or appropriately scoped functionality. The server-only entry point is for a single authenticated request. Source and Web own presentation helpers.

Source and Web install the same versioned private SDK. Run `node scripts/install-platform.mjs && npm ci` from either repository root. The bootstrap verifies the release archive's SHA-256 from `platform-release.json` before npm installs it from its ignored release cache. Source also consumes an internal authoring archive generated from the compatible API revision. It supplies editor schemas, primitives and fixtures and has no independent release lifecycle. Generated archives stay out of the committed application trees. Use the official producer and documented update path to change either dependency. [Source setup](../../README.md) · [SDK release instructions](https://github.com/Three-Acts/three-acts-sdk#readme)

Maintain compatible wire behavior as the API evolves. Add fields and routes where possible. Give a breaking change an explicit transition period and compatibility plan. A compatible implementation update can ship to the shared API independently. Changed SDK code, presentation or published static content may call for rebuilding a consuming site.

## Baseline and verification

- The original monorepo supplied the CMS, API, editorial registry, workspace access model, commerce and forms handling, and publication workflow. The v2 candidate keeps those application responsibilities, with standalone roots and approved project and site capabilities. [Original reference commit](https://github.com/Three-Acts/three-acts/tree/3226919b75068021f929a4e17322ce1f4539e704)
- The first extraction demonstrated a scoped SDK, static builds and publication through Source. Its exact proof remains a historical reference. The current acceptance record specifies the v2 behavior and proof. [Acceptance matrix](acceptance.md) · [Verification](verification.md)
- The enquiry handlers preserve the existing external contract through the unified API. Hosted routing and repository consolidation are tracked in the migration runbook. The current handoff covers local code and verification. [API deployment contract](https://github.com/Three-Acts/three-acts-api/blob/main/docs/deployment.md) · [Migration runbook](migration.md)

## Documentation map

| Topic | Authority |
| --- | --- |
| Capabilities, website compositions and provider conventions | [Capabilities](capabilities.md) |
| Organisation, project, site and user boundaries | [Tenancy and security](security.md) |
| API paths, schemas and provider integration | [API contract](https://github.com/Three-Acts/three-acts-api/blob/main/docs/http-contract.md) |
| SDK use and release package | [SDK README](https://github.com/Three-Acts/three-acts-sdk#readme) |
| Template and client workflow | [Web README](https://github.com/Three-Acts/three-acts-web#readme) · [Build a website](build-a-website.md) |
| Verification and known gaps | [Acceptance matrix](acceptance.md) · [Verification](verification.md) · [Roadmap](roadmap.md) |
