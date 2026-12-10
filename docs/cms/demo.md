# Hands-on demo

A local copy of the CMS full of fake but realistic content, so you can click through every screen without connecting Supabase, R2 or Vercel. It runs the real API with its file stores, so edits persist until you reset.

## Start, reset, stop

```bash
npm run seed:demo   # first time, and whenever you want a clean slate
npm run dev:demo    # CMS on http://localhost:5174, API on :5175
```

In Claude Code, the `cms-demo` entry in `.claude/launch.json` runs `npm run dev:demo`.

The seed deletes and rebuilds `apps/api/data/demo` (ignored by git). Dates are relative to the moment you run it, so "2 hours ago" stays true. Restart `dev:demo` after re-seeding, because the API keeps loaded collections in memory.

## Sign in

Everyone uses the password in `DEMO_PASSWORD` at the top of [`apps/api/scripts/seed-demo.ts`](../../apps/api/scripts/seed-demo.ts): `demo-studio-2026`.

| Person | Email | What they see |
| --- | --- | --- |
| Cameron Cole | cameron@studio.example | Agency owner. Every workspace, Team and agency Settings. Start here. |
| Ama Mensah | ama@studio.example | Agency admin. Every workspace. |
| Tom Becker | tom@studio.example | Agency editor. Cedar House and Northline Goods only. |
| Sofia Marin | sofia@studio.example | Agency editor. Fieldwork Studio and Three Acts. |
| Jonah Park | jonah@studio.example | Agency editor. Three Acts only. |
| Hannah Reid | hannah@cedarhouse.example | Client admin for Cedar House. |
| Daniel Okoye, Lena Fischer | daniel@ / lena@cedarhouse.example | Client editors for Cedar House. |
| Oskar Lund | oskar@fieldwork.example | Client admin for Fieldwork Studio. |
| Grace Whitfield | grace@northline.example | Client admin for Northline Goods. |
| Mateo Ruiz | mateo@northline.example | Client editor for Northline Goods. |

Shop customers on each site (People) also have accounts with the same password.

## Where to find each feature

| Feature | Where |
| --- | --- |
| Workspaces dashboard, notifications | Dashboard after signing in. Four workspaces with site previews; unread activity in the bell. |
| Team, pending invitations | Team: five people, two pending invitations. |
| Agency settings | Settings: name, reply-to, team email domain, client invites, ownership. |
| Workspace members and invitations | Cedar House › Members (pending invite). Northline Goods has an older invite; Fieldwork Studio has an expired one. |
| Workspace logo, address, delete | Any workspace › Settings. |
| Brand-new empty site | Cedar House › Wholesale: no content anywhere, so you see every empty state. |
| Every field type in one record | Fieldwork Studio › Main website › Composer examples › "Kiln Lane Library, a reading room for everyone": rich text, purple single and multi references, link and page link, image, gallery, video, PDF, SVG logo, object (testimonial) and list (results) tables, JSON-LD, computed and locked fields. |
| Case studies | Fieldwork Studio › Main website › Case studies (seven, with galleries, films and results). |
| Long lists to scroll, search, sort and filter | Northline Goods › Main website: 32 products, 190 orders, 90 shop customers, 75 reviews. Three Acts › Main website: 40 articles. |
| Drafts, queued edits, unpublished items | Every collection mixes Published, Draft, Queued to publish and Unpublished; some drafts keep an older live version. |
| Pending publish | Publish menu on any main website. Cedar House has 9 queued items; Northline Goods has 13, including Site settings. |
| Pages and SEO | Pages on every site: meta, canonical, Open Graph and search fields; the home page has JSON-LD. |
| Site settings | Settings › General (name, locale, favicon), Publishing, Analytics & SEO (Plausible, default meta, OG image), Redirects (10 per site, one with a CSV attached). |
| Assets | Assets on every site: images, PDFs, CSVs and a short film; some unused, some missing alt text, a few marked sensitive or licensed. |
| Forms | Forms: contact, newsletter and inquiry submissions with lead scores; some inquiries have PDF attachments. Spring launch and the Cedar House journal are mostly sign-ups. |
| Ecommerce | Cedar House, Northline Goods, Fieldwork Studio and Three Acts main websites: orders in every status, discounts, products, categories. |
| People | People on each shop: active, invited and disabled shop accounts. |
| Imports | Sample CSVs in `apps/api/data/demo/import-examples/`: Cedar House products (with image URLs), articles, Fieldwork page SEO, Northline redirects and people, and a Cedar journal newsletter backup for form submissions. |

## What stays offline

- **Uploading files** (assets, workspace logos, images fetched during a product import) goes to Cloudflare R2 whenever workspaces are on, so it fails without R2 keys. The seeded files are served from `apps/api/data/demo/uploads`.
- **Publishing** marks items live and shows "Published, but no rebuild started", because no site is connected to Vercel. Settings › Publishing shows the not-connected state.
- **Preview** opens the site's address. Client sites use fake `.example` addresses, so their preview is blank; Three Acts previews the real threeacts.dev.
- **Every site lists every collection.** The registry is shared, so microsites such as Spring launch show empty Ecommerce and Studio areas.

## Changing the demo

The seed is in [`apps/api/scripts/seed-demo.ts`](../../apps/api/scripts/seed-demo.ts) and `apps/api/scripts/demo/`:

- `agency.ts`: people, workspaces, sites, invitations and activity.
- `brands.ts`: one kit per site (copy, products, sizes, palette).
- `content.ts`: turns a kit into records for every collection, checking each value against the registry.
- `placeholders.ts`: draws the placeholder PNGs, SVG logos, PDFs and the film (ffmpeg if installed, otherwise a public-domain sample clip).

The Three Acts site reuses the shared seed in `@three-acts/cms-schema/seed`, with its images and files redrawn locally and its dates moved up to today.
