# Three Acts

The shared editorial CMS and API for Three Acts client websites. Editors manage client workspaces in one CMS. Each website has its own repository and reads its workspace’s published content.

Create client sites from the standalone [Three Acts Web template](https://github.com/Three-Acts/three-acts-web). The template builds static Astro pages with React islands and uses Cloudflare URLs for media. [Set up client workspaces and media delivery](docs/cms/client-workspaces.md).

## Choose a project path

### Lightweight website

Create a repository from the standalone template and run `npm ci` and `npm run dev` in it. The template’s mock mode builds the site with sample content and requires no API or CMS.

### Application-backed website

Run this repository’s CMS and API when the website needs published content or server-side features.

```sh
npm ci
cp apps/api/.env.example apps/api/.env
cp apps/cms/.env.example apps/cms/.env
npm run dev
```

Run `npm run dev` in the website checkout separately. Use the [workspace setup guide](docs/cms/client-workspaces.md) to connect the CMS, API, and website.

## Apps

- `apps/cms` - private editorial interface with sign-in and client workspace selection. Supports a local mock backend and the REST API.
- `apps/api` - Vercel functions for CMS records, public content, authentication, shop and forms, upload authorization, and publishing.
- `packages/cms-schema` - shared collection registry, field types, typed errors, REST wire contract, and column-mapping helpers for the CMS, exported from `@three-acts/cms-schema`. Consumed by `apps/cms` and `apps/api` so both validate against the same schema. See [ADR 0003](docs/adr/0003-pluggable-cms-backend.md).
- `packages/content` - typed read models and a fetch client for editorial collections (articles, authors, categories, FAQs, testimonials, site/page settings, redirects), exported from `@three-acts/content`. Includes a seed-backed fetch implementation so the zero-config web build runs the same client code with no server.
- `packages/ecommerce` - product/order/customer models, pricing (VAT, shipping, discounts), a storage-agnostic cart store, and the shop API contract, exported from `@three-acts/ecommerce`. `src/config.ts`'s `shopConfig` is the fork-time knob for currency, VAT, shipping, and order numbering.
- `packages/auth` - session/user models, a storage-agnostic session store, a sign-up/sign-in/sign-out client, and (via `./server`) session token signing/verification and password hashing, exported from `@three-acts/auth`. Shared by `apps/api` and `apps/cms`.
- `packages/forms` - the contact/newsletter/inquiry form contract, validation, and lead scoring, exported from `@three-acts/forms`.
- `packages/utils` - shared utility helpers such as `cn`, `clsx`, and `cv`, exported from `@three-acts/utils`.

`packages/content`, `packages/ecommerce`, `packages/auth`, and `packages/forms` contain reusable logic and API contracts. See [ADR 0005](docs/adr/0005-domain-packages-and-api-bridge.md).

## Architecture boundaries

- The standalone site owns public routes, presentation, SEO, React islands, and build-time content reads.
- `apps/cms` owns private editorial UI. It talks to a `CmsBackend`, using either a browser-local mock or the API's REST bridge.
- `apps/api` owns secrets, CMS writes, published-content reads, storefront and form submissions, and deployment orchestration. It authorizes the CMS to upload files directly to R2 with short-lived signed URLs.
- `packages/cms-schema` owns the collection registry and CMS contract shared by the editor, API, and build-time content source.
- `packages/utils` contains provider-neutral utility code shared by the apps. The CMS and the standalone website each own their theme tokens.

Each client workspace groups its sites. Deployed sites use separate Supabase projects for records and shopper identities. Cloudflare R2 stores site media for public delivery.

## Commands

```sh
npm install
npm run dev
npm run dev:cms
npm run dev:api
npm run build
npm run lint
npm run typecheck
```

The root `build`, `lint`, and `typecheck` commands run their corresponding scripts in every app workspace. Package-specific commands can be run with the named scripts above or npm's `-w` flag.

## API App

Deploy `apps/api` as its own Vercel project. The API mediates data writes and signs CMS uploads to Cloudflare. Site-scoped API calls use `X-Workspace` and `X-Site` when `CMS_WORKSPACES` is enabled. Existing site integrations that send `X-Workspace` alone target the main site.

- `GET /api/health` - health check endpoint.
- `GET /api/meta` - template metadata endpoint.
- `GET /api/cms/workspaces` - list the client workspaces available to the signed-in editor.
- `POST /api/deploy` - trigger the selected workspace’s Vercel deploy hook.
- `GET /api/deploy-status` - normalized Vercel deployment state for progress feedback.
- `POST /api/auth/sign-up` - creates a shop identity + `customers` record, returns a `scope: "shop"` session.
- `POST /api/auth/sign-in` - `{ email, password, scope? }` (`scope` defaults to `"shop"`) -> a session.
- `POST /api/auth/sign-out` - stateless; the client drops its token.
- `GET /api/auth/session` - the signed-in user for the given bearer token, or `null`.
- `GET`/`PUT /api/auth/account` - the signed-in shopper's `customers` record.
- `GET /api/shop/products` / `GET /api/shop/products/:slug` - live (published, non-discontinued) products.
- `GET`/`POST /api/shop/products/:slug/reviews` - approved reviews; submitting one creates an unapproved, `source: "site"` review.
- `POST /api/shop/discounts/validate` - validates a discount code against a cart.
- `POST /api/shop/checkout` - prices the cart, charges through the configured `PaymentProvider`, creates the order (system write path), and upserts the customer.
- `GET /api/shop/orders` / `GET /api/shop/orders/:orderNumber` - a signed-in shopper's own order history.
- `POST /api/forms/submit` - accepts the public site's contact, newsletter, and inquiry forms (`form`, `email`, optional `name`/`message`/`company`/`phone`/`consent`, optional `website` honeypot); writes a `form-submissions` record through the system write path. Replaces the retired `/api/contact`.
- `GET /api/content/redirects` - published redirect rules for the website build.
- `GET /api/uploads/[...path]` - serves existing uploads from the legacy file-backed store.
- `API_ALLOWED_ORIGINS` - optional comma-separated browser origins for direct cross-origin calls.
- `PUBLISH_TOKEN` - optional server-only bearer for single-site API scripts. Workspace mode requires a CMS editor session with membership.
- `VERCEL_API_BASE` - optional override for the Vercel REST API base URL (self-hosted proxies or local testing); defaults to `https://api.vercel.com`.
- Provider credentials and payment logic stay in the API app. See `apps/api/.env.example` for setup.

The standalone website and `apps/cms` call `/api/*` by default. Their dev servers and Vercel rewrites forward these requests to `API_ORIGIN`. Set that variable in each application that uses the API.

If a specific deployment needs to call the API directly from the browser, set `PUBLIC_API_URL` (web) or `VITE_API_URL` (CMS) to the full API base URL and allow the caller with `API_ALLOWED_ORIGINS`. The web app's client bundle only ever sees `PUBLIC_`-prefixed vars, so it does not use `VITE_API_URL`.

## CMS backend

The CMS reads and writes content through a swappable backend (`@three-acts/cms-schema`'s `CmsBackend`), injected via `CmsBackendProvider`. Two implementations ship today, picked by `VITE_CMS_BACKEND`:

- `mock` (default) - an in-browser copy of the shared seed data (see _Seed data_) with a mock `AuthClient`. No env vars, no network calls.
- `rest` - talks to the REST bridge in `apps/api` (`/api/cms/*`) for records and assets, and to `/api/auth/sign-in` (`scope: "cms"`) through an `AuthClient` built on `@three-acts/auth`.

### Running mock vs rest locally

Mock needs nothing beyond the normal dev command:

```sh
npm run dev:cms
```

For REST mode, copy the API and CMS example environment files, set `VITE_CMS_BACKEND=rest`, and run `npm run dev`. Local single-site records persist in `CMS_DATA_DIR` by default. Follow the [workspace setup guide](docs/cms/client-workspaces.md) to test multiple client workspaces locally or configure persistent storage for deployment.

### Publishing is two steps

Clicking Publish in the CMS runs:

1. **Publish transition** - the data store flips every record queued to publish over to published.
2. **Site deploy** - `POST /api/deploy` rebuilds the static site.

The CMS then polls `GET /api/deploy-status` in the selected workspace until the rebuild finishes.

### Adding a backend

Implement the data or blob store interface in `apps/api/api/_lib/cms/` and register it in `resolve-store.ts`. The REST bridge owns the provider selection.

### Database schema from the registry

`packages/cms-schema/src/registry.ts` is the single source of truth for collections, fields, and constraints. The database follows it through the scripts in `apps/api/scripts/` (see `apps/api/schema/README.md`):

- `npm run schema:sql -w @three-acts/api` prints the full, idempotent Postgres schema: `CREATE TABLE IF NOT EXISTS` per collection, `CHECK` constraints for select options and publish status, partial unique indexes for slug (and any `unique: true`) fields, and the `updated_at` trigger.
- `npm run schema:diff -w @three-acts/api` prints the migration SQL between the committed snapshot (`apps/api/schema/snapshot.json`) and the current registry. `npm run schema:migrate -w @three-acts/api -- <name>` writes it to `apps/api/schema/migrations/` and updates the snapshot. Destructive statements are emitted commented out; renames appear as drop + add.
- `npm run schema:json -w @three-acts/api` prints the registry as plain JSON for other tools.

Review generated SQL before applying it with `psql` or the Supabase SQL editor.

See [ADR 0003](docs/adr/0003-pluggable-cms-backend.md) for the backend interfaces and [ADR 0004](docs/adr/0004-registry-driven-schema-and-public-content.md) for the schema tooling and the public content route.

## Seed data

Every app demos the same fictional brand, **Fynbos & Fire**: a Cape Town specialty coffee roaster with an online shop and a brewing journal. The dataset covers every registry collection: articles and authors, products and categories, about 400 orders with matching customers, reviews and discount codes, plus site settings, page settings, redirects, media, and form submissions. It includes a realistic mix of published, draft, queued and unpublished records.

- **Where it lives:** `packages/cms-schema/src/seed/`, exported as `@three-acts/cms-schema/seed`. `content.ts`, `shop.ts` and `site.ts` each own a group of collections. `keys.ts` lists the shared reference keys (author, category and product slugs, static page paths). `index.ts` merges everything into `seedCollections` and exports `cloneSeedCollections()`, which returns a mutable deep copy.
- **CMS mock backend** (`apps/cms/src/cms/mock-adapter.ts`) starts from `cloneSeedCollections()`. Its edits stay in memory and follow the publish model.
- **API memory store** (`apps/api/api/_lib/cms/memory-store.ts`) is seeded the same way, but only outside production. The public content route serves each record's `liveValues` snapshot.

**Adding records:** add them in the file that owns the collection and build them with `seedRecord()`. `seedRecord()` fills in `liveValues` from the status. Records in data and readonly collections use `not_published` with `liveValues: null`. References must use keys from `keys.ts` or real records. `seed.test.ts` checks references across files (redirect targets, order numbers and discount codes in messages, author and product slugs). Each file's own test checks field values against the registry.

**Determinism rule:** seeds must produce identical output on every run. Never use `Math.random()` or `new Date()`. Use `createRandom(seed)` and dates relative to `seedNow` (`daysAgo()`). Keep the seed cheap to build, because the test fails if building it takes 500 ms or more.

## Environment variables

The `.env.example` files are the authoritative per-app setup references. The matrix below explains how the variables fit together; most are optional for the lightweight path.

| Variable | App | Purpose |
| --- | --- | --- |
| `VITE_SITE_URL` | web | Canonical public-site origin used for metadata, sitemap, robots, and social URLs. Required for production unless Vercel can derive it. |
| `API_ORIGIN` | web, cms | Server/build-time API origin used by local proxies and production `/api/*` rewrites. Required in production for app features that call the API. |
| `PUBLIC_API_URL` | web | Optional direct browser API base URL instead of the same-origin rewrite. Requires matching API CORS configuration. |
| `VITE_API_URL` | cms | Optional direct browser API base URL instead of the same-origin rewrite. Requires matching API CORS configuration. |
| `API_ALLOWED_ORIGINS` | api | Optional comma-separated origins allowed to call the API directly from browsers. Normal same-origin rewrite traffic does not need it. |
| `CMS_WORKSPACES` | api | Optional JSON array of client workspaces, their members, and their sites. |
| `PUBLISH_TOKEN` | api | Server-only bearer for legacy single-site API scripts. |
| `VITE_CMS_BACKEND` | cms | `rest` talks to the API's REST bridge, built on `@three-acts/auth` for sign-in; `mock` is the in-browser Test Collection Set with a mock auth client. |
| `CMS_DATA_BACKEND` | api | Single-site data backend. Options are `file`, `memory`, and `supabase`. See the API environment example for defaults. |
| `CMS_STORAGE_BACKEND` | api | Asset backend in single-site mode. Use `r2` for Cloudflare R2. Workspace mode uses R2. |
| `R2_ACCOUNT_ID` / `R2_BUCKET` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_PUBLIC_ORIGIN` | api | R2 bucket, signing credentials, and public media origin. |
| `PUBLIC_WORKSPACE` / `PUBLIC_MEDIA_ORIGIN` | website | Workspace and Cloudflare media origin for the existing site template, which uses the main site. |
| `CMS_DATA_DIR` | api | Directory the `file` data/storage backend reads and writes, resolved relative to `apps/api`. Defaults to `./data` (gitignored except `.gitkeep`). |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | api | Service-role Supabase settings for the reserved `default` workspace or legacy single-site API. Named workspaces and additional sites use prefixed variables. |
| `AUTH_SECRET` | api | Signs/verifies session tokens (`@three-acts/auth/server`). Required in production and in every deployed workspace environment. |
| `AUTH_TOKEN_TTL_SECONDS` | api | Session token lifetime, in seconds. Defaults to `1209600` (14 days). |
| `CMS_AUTH_MODE` | api | `open` allows local development sign-in. Deployed workspaces require a matching `CMS_EDITORS` entry. |
| `CMS_EDITORS` | api | Editor credentials for `CMS_AUTH_MODE=env`, as `email:password,email:password`. |
| `SHOP_OPEN_PASSWORDS` | api | Whether a seeded/site-created `customers` record with no identity yet may sign in with any password on first try (that password becomes its identity). Defaults to `true` in local development. Disabled in deployed workspaces. |
| `PAYMENT_PROVIDER` | api | Payment provider checkout charges through. `mock` is the only implementation today (card/Apple Pay/PayPal/gift card settle immediately, EFT comes back "awaiting"); any other value 503s. |
| `CONTENT_SOURCE` | web | `api` reads published content from `GET /api/content/collections/:id/records` at build time. Mock mode uses local sample content. |
| `CONTENT_API_ORIGIN` | web | Optional override of `API_ORIGIN` for the build-time content fetch only. |
| `VERCEL_DEPLOY_HOOK_URL` / `VERCEL_TOKEN` / `VERCEL_PROJECT_ID` / `VERCEL_TEAM_ID` / `VERCEL_API_BASE` | api | Deploy hook and polling credentials used by the site deploy step. |

## Create a client site

Create a new repository from the [Three Acts Web template](https://github.com/Three-Acts/three-acts-web). Customize the brand and page content in the new repo, then follow the [client workspace guide](docs/cms/client-workspaces.md) to connect the site, editors, deployment, and media. The shared CMS uses one collection registry across workspaces. Changes to that registry need corresponding migrations in client databases.

## Documentation map

- [Client workspaces and website delivery](docs/cms/client-workspaces.md) - setup, Cloudflare uploads, and migration.
- [Hands-on demo](docs/cms/demo.md) - `npm run seed:demo` and `npm run dev:demo`: four fake client workspaces to click through, with sign-in details.
- [`CONTEXT.md`](CONTEXT.md) - current architecture, boundaries, domain language, and adaptation rules for developers and coding agents.
- [`docs/adr/`](docs/adr/) - decisions and their history. Superseded ADRs remain as historical records and are labeled accordingly.
- [`docs/superpowers/specs/`](docs/superpowers/specs/) - dated design snapshots; read their status notes before treating them as current guidance.
- [`apps/api/schema/README.md`](apps/api/schema/README.md) - registry-driven Postgres schema and migration workflow.
