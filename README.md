# Three Acts Source

Source is the shared management app for Three Acts and authorised clients. Staff and client editors sign in, open a workspace and website they can access, then manage its content, settings, publishing and enabled operational areas.

The repository root is the standalone React and Vite application. Three Acts API owns access control, data, deployment orchestration and provider credentials. Payments are the exception: each website sets up its own provider in code and keeps the keys in its Vercel project. Source uses the Three Acts SDK for transport and sessions, and the API-maintained authoring package for collection definitions and types. Three Acts Web is the Astro template for client websites. [API](https://github.com/Three-Acts/three-acts-api) · [SDK](https://github.com/Three-Acts/three-acts-sdk) · [Web](https://github.com/Three-Acts/three-acts-web)

## Run Source locally

Use Node.js 24 and npm 11.

```sh
node scripts/install-platform.mjs
npm ci
npm run dev
```

The bootstrap verifies the SDK and generated authoring archives against `platform-release.json` before npm reads them. Sign in to GitHub CLI with read access to the SDK, or set `THREE_ACTS_RELEASE_DIR` to a locally staged SDK release directory. Automated builds can use a repository-specific SDK read credential. Fork pull requests cannot access private release credentials or artifacts. [SDK releases and upgrade process](https://github.com/Three-Acts/three-acts-sdk)

Open [Source locally](http://localhost:5174). Mock mode starts by default with sample workspaces and content. Sign in as `cameron@studio.example` with any nonempty password to try the staff view, or `hannah@cedarhouse.example` to try a client administrator's view. The sample includes archived sites in Cedar House and a paused site setup in Northline Goods. Mock edits stay local to the browser tab.

### Connect the API

Check out the compatible Three Acts API revision beside this repository, then install and run the platform API.

```sh
cd ../three-acts-api
npm ci
cp .env.example .env
npm run dev
```

Set `CMS_AUTH_MODE=open` in the API's local environment to try the single-site editor with any nonempty email and password. Local open sign-in is for disposable development data. To exercise multiple workspaces and agency roles, configure the API's agency store and users. Workspace admins can set optional features from the website card’s **Manage capabilities…** action. A feature the site still uses, such as forms it already has, can’t be switched off. The API enforces the saved configuration and the website picks it up on rebuild. [Platform workspace guide](https://github.com/Three-Acts/three-acts-api/blob/main/docs/cms/client-workspaces.md)

In the Source checkout, copy its environment example and restart Source.

```sh
cp .env.example .env
npm run dev
```

| Setting | REST mode |
| --- | --- |
| `VITE_CMS_BACKEND` | Set to `rest` to use API-backed sign-in, workspaces, records and publishing. |
| `API_ORIGIN` | Platform API origin without an `/api` suffix. The Vite proxy and Vercel rewrite forward same-origin `/api/*` requests here. |
| `VITE_API_URL` | Optional direct browser API URL including `/api`. Allow the Source origin in `API_ALLOWED_ORIGINS` on the API. |

Use the platform API origin for REST mode. Source's environment contains public settings only. Keep database, storage, mail and deployment credentials in the API environment.

### Try paged Articles

Use the local REST editor with a file or memory API fixture. Open a website, add `?pagedArticles=1` to its editor URL before the hash and reload. Remove the option to return to the ordinary list. This pilot is available in the development server only.

The Articles table loads 15 rows at a time. Search and status filters cover the collection. Arrow keys cross page boundaries, and Home and End reach the first and last matches. The header checkbox selects the current page. Selections carry across pages until you change the search, status or sort. **Export view** includes all matching articles.

## Organize sites

In the workspace overview, select **New site** or open the adjoining menu and choose **New project**. Drag a site card or list row into a project, or open its **••• → Move site** menu. To move a site out, choose **No project**. A project’s **•••** menu lets you rename it, create a site there, move an existing site in or delete the project. Deleting a project returns its sites to the workspace with their content and settings intact.

Site managers can move sites within one workspace. The site keeps its address, CMS data and deployment settings. A site that supplies shared content or participates in a shared shop must be unlinked from that service before it can move. A site whose slug is already a registered project key can move between projects but cannot take that same key as a standalone site.

**Archive site…** takes a site out of the workspace and keeps everything in it. Its public website stays online with what was last published, but its forms and checkout stop working. Payments that customers had already started still arrive, so their orders are there when you restore the site. If money arrived after a checkout ended, Source asks you to handle it in **Orders** first. While a workspace has archived sites, **N archived** beside its site and member counts opens them. Restore one from its **•••** menu there.

When a site’s setup stops partway, its card says **Setup paused** and the site can’t be opened. Agency staff select the card to see what went wrong and choose **Retry setup**.

## Make collections and forms

Select **+** beside **Collections** to make one. Name it and add its fields; the preview shows the item form as editors will see it. Right-click a collection made in Source to edit, rename or delete it. The built-in collections can’t be changed. A field’s type can only change to one its saved values fit, and a field or collection is only deleted once it’s empty.

In **Forms**, select **+** beside **Form submissions** to make a form: its questions, who gets an email and whether it accepts messages. The website shows it once a developer adds the form by its ID, and later changes to its questions reach the website without a new build. Right-click a form to edit it. Forms the website sets up itself only let you choose who gets an email. **••• → Default email recipients…** sets who hears about every form without its own addresses. A form that still has messages can’t be deleted. Switch off **Accept new messages** to stop it instead.

## Preview a draft

Click the play icon while editing a record. Source waits for pending record saves. Save page or site settings first. Preview opens the selected page or the current item’s generated detail page using saved drafts. FAQ items open on their language page when the website maps them there. Items without a route open Home. The website’s route map determines which items have pages, even when several collections use slugs. Internal links open the corresponding draft and update the page picker. In-page links and native controls work locally. A renderer with the optional client runtime also enables compiled website components, such as a product quantity stepper. Changing the device width reuses the render. Click the play icon again to resume editing.

The preview picker in the middle of the top bar lists static pages first, then groups CMS pages under their collection names. Search by page name, CMS record title, collection or URL. Use the arrow keys and Enter to open a result. The picker uses **Page name** from Pages or the CMS record title. The meta title remains separate for search results and browser tabs. Purple identifies a CMS item. The pencil marks a draft, the clock a queued change, the check a published item and the slashed eye an unpublished item. Use the refresh button beside the picker to reload saved changes.

Preview keeps the current page visible while the next one loads. Drag either side handle or edit the pixel width. Desktop runs from 1024 px to the available width. Drag to the edge to follow the window. Tablet spans 768–1023 px and mobile spans 320–767 px. Each remembers its width while Preview stays open. The **Other devices** menu offers rotatable foldable, flip and dual-screen dimensions. These presets scale to fit and simulate the CSS viewport only. They do not emulate a physical hinge or device sensors.

The preview runs in an isolated iframe. It cannot use the editor's session or local storage. External navigation, live form submissions, sign-in and payments stay disabled. Changing pages or refreshing resets temporary component state. Older renderers without a runtime can still preview internal links and native controls.

In REST mode, preview uses the authenticated API and a private renderer running the website's Web checkout. A missing renderer shows a setup message. The **Visit** action on a website card still opens the live address. For mock mode, install dependencies in the adjacent `../three-acts-web` checkout and open the Vite development server on localhost or 127.0.0.1. Source starts the local website renderer on demand. Only the current tab’s saved editorial data is sent to the local renderer. Follow links to explore that build, or refresh the preview to pick up code and data changes. Reloading the Source tab resets the mock data. The bridge is unavailable in production builds.

Configure a unique server secret on the API and renderer, then run `npm run preview:drafts` from the website checkout. The Source application needs only its usual API connection. [Renderer setup](https://github.com/Three-Acts/three-acts-web/blob/main/docs/draft-preview.md) · [API settings](https://github.com/Three-Acts/three-acts-api/blob/main/docs/cms/saved-preview.md)

## Review and restore changes

Open **More actions → Version history** on a collection item, page, product, category, discount, site setting or redirect. Compare a saved version with the current values, then confirm **Restore version**. Save or discard pending edits first. An editorial restore creates a working copy and leaves the live site alone until publication. Discounts and manual redirect settings take effect in the CMS immediately. Changes to redirect settings reach the website on its next build.

History starts with the first edit after setup. Restoring a previous version saves the values it replaces. Deleting a record removes its history. History excludes media files, payment and order state, stock and redemption counters, account credentials and form submissions. **People** shows recent changes to account access. Use the account controls to enable or disable access.

Shared sites retain up to 20 edits per editorial record within a 2 MiB history budget per website. The oldest edits expire as space runs low.

In **Assets**, replace a managed image and publish the replacement to update its uses. Before deleting a file, remove references to the current file and any earlier versions. Check drafts and publish updated references to production and any staging snapshot that still uses the file. A failed reference check blocks deletion. A previous version that depends on a missing managed file cannot be restored.

## Redirect a renamed page

For an article, use the redirect checkbox to keep its previous URL. When you change the slug of another supported record such as an author, category or product, wait for the edit to save and select **Create 301 redirect** beneath the slug. You can skip this step. The rule appears in **Settings → Redirects** immediately and takes effect on each destination when the new URL is published there. If you edit the slug again before publishing, select **Update 301 redirect** to confirm the new target. Remove the rule in Redirects to cancel it. Static page routes are managed in the website code.

## Publish changes

In **Settings → Publishing**, each environment has its own Vercel project, GitHub branch and primary domain. Either project can be absent. Managed websites keep both projects on `main`. Staging uses the assigned Vercel address. Production requires a verified custom domain. A manually configured project can use its verified `vercel.app` address when that matches the configured publishing origin.

- For manually configured projects, select a branch to change the branch tracked by that project. A push can trigger a Vercel build. Use **Rebuild site** to build the selected branch with the last published content.
- Use **Add domain** in the intended environment. Copy the records shown into your DNS provider, then select **Check DNS**. Choosing another primary address redirects the previous primary and its redirects to the new address. Check the confirmation before applying.
- Source reads the current settings when you open Publishing or return to the tab. Use the refresh button to check again. Site administrators can change these settings.
- Mock mode simulates both projects and resets on reload. Wait five seconds before checking a new domain. Keep the example DNS values out of your DNS provider.

### Choose what goes live

- For one saved draft or queued change, open **More actions → Publish this page…** or **Publish this item…**. You can skip the queue. Changes to site settings have their own **Publish site settings…** action.
- For a group, open **Publish → Queued changes**. Check the items to include. Clicking a title opens its editor. With all checked, the review must still match the entire queue at publication time.
- Choose staging, production or both. Staging starts with the published website and overlays the reviewed changes. It leaves the production queue intact. With both selected, production waits for a successful staging build. An empty queue allows a rebuild of the existing published content.

A publication advances only the approved record versions. The website rebuilds all pages using that snapshot, so listings, related items and metadata pick up the same changes. Publish referenced drafts first or include them in the selection. Each website deployment is independent.

### Schedule for later

Choose one destination, then select **Schedule…** and enter a date and time in the displayed time zone. The time starts publication. The build still has to complete before visitors see it. Use **Publish → Schedules** to inspect jobs and cancel a pending publication. Cancel and create a new schedule to change its time or contents.

The server checks saved versions, editor access and the destination again when the job runs. Editing a scheduled version can make the job fail. A manual publish that includes a reserved version for the same destination is blocked. Deselect that version or cancel the schedule first.

The schedule action is available on configured dedicated databases. Shared CMS sites support immediate publication of selected items. To enable scheduling on a dedicated database, set up the [publishing worker and migrations](https://github.com/Three-Acts/three-acts-api/blob/main/docs/cms/scheduled-publishing.md). The local mock simulates the worker while the tab stays open. Demo sites share sample records. Reloading clears mock changes, version history and schedules.

### Restore the site

**Settings → Published versions** lists every publish with its date, how it was made and who made it. Open an older row's **•••** menu and choose **Restore this version…** to put the whole live site back to it. The restore becomes the newest version, so the one it replaced stays in the list, and production rebuilds as it does after a publish. Restoring a staging version puts that content on the live site. Only content changes: products, orders, customers and form messages stay as they are, and items added since are unpublished, not deleted. Redirects go back too (ones added since are deleted), and items deleted since come back. Client and agency administrators can restore.

### Analytics and discovery

In **Settings → Analytics & SEO**, pause analytics to retain the saved provider configuration while stopping collection. Visitors can accept, decline or withdraw consent. Manage AI search and training crawler requests separately in `robots.txt` and choose whether to publish `llms.txt`. These public files guide cooperating clients. Keep private content behind access controls. Save and publish site settings to update the website.

**Show the live site in search engines** is on by default and the staging switch is off. An orange icon beside the live switch explains when the site is hidden, or will be after the next publish. To hide one page, turn on **Hide this page from search engines** in Pages.

## Website members, live values and activity

On a connected site, administrators see the sections Three Acts has enabled under **Settings**.

- In **Website members**, search for a person and choose **Manage** to assign available roles or suspend and restore membership. Invite new accounts from **People**. Removing a direct assignment still leaves access supplied by other roles or payments. Suspension blocks member access and leaves billing unchanged.
- In **Live values**, use **Edit** to change an available field or total capacity. The next website request sees the saved value. If a reservation or another edit has changed it, reload and check the new figures first.
- In **Website activity**, search or filter the latest 100 events. If an action fails, give Three Acts its label and time so they can investigate. Only Three Acts can change the underlying rules or retry a delivery.

[Agency setup and rollout](https://github.com/Three-Acts/three-acts-api/blob/main/docs/client-workflows.md)

## Shop, emails and usage

- **Settings → Shop** sets the currency, VAT, country and delivery fees. It appears on sites that sell, for client and agency administrators. A new site opens with defaults, which the first save stores. Payment providers are set up in each website.
- **Settings → Emails** sets the name and address a site's emails come from. Only agency administrators see it. Leave every field empty to use the agency's sender.
- **Settings → General** shows administrators how many items and form submissions the site holds, and the size of its content.

## Verify

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The browser suite creates, changes and removes editor fixtures. Run it against the platform API with a fresh file data directory and local open sign-in. The disposable suite editor needs administrator access for the publishing and permissions checks.

From the API root, after installing dependencies, run the API in one terminal.

```sh
PORT=5195 THREE_ACTS_SKIP_LOCAL_ENV=1 PLATFORM_FEATURES=auth,commerce,forms,analytics CMS_DATA_BACKEND=file CMS_STORAGE_BACKEND=file CMS_DATA_DIR="$(mktemp -d)" \
  PUBLISH_TOKEN=local CMS_AUTH_MODE=open CMS_ADMINS=suite@example.test npm run dev
```

From the Source root, start the REST editor in another terminal.

```sh
VITE_CMS_BACKEND=rest API_ORIGIN=http://localhost:5195 \
  npm run dev -- --port 5194 --strictPort
```

The dashboard and builder scripts also need Source on its sample data, in a third terminal.

```sh
npx vite build --outDir output/mock-site
npx vite preview --outDir output/mock-site --port 5193 --strictPort
```

With Chrome installed, run the browser suite from the Source root.

```sh
npm run test:browser
npm run test:browser -- article-workflow
```

The second command runs one matching script. The runner uses `CMS_URL` at `http://localhost:5194`, `API_URL` at `http://localhost:5195` and `MOCK_URL` at `http://localhost:5193` by default. Screenshots and failure frames go to `output/browser-suite/`.

Keep Playwright captures in `output/playwright/` or `output/browser-suite/`. Git ignores both directories. For UI work, inspect the running app and take fresh screenshots. Evidence linked from older reviews shows the app at the time of that review.

With the Web renderer connected to the disposable API, `npm run test:browser -- draft-preview` also checks the editor-to-website workflow, sandbox, toolbar layout and public isolation.

CI runs the browser suite against the API commit in `platform-release.json`. The SDK release script records the commit that built Authoring as `apiRevision`. When Source needs a newer API than that release, add its commit as `testApiRevision`. The next release file replaces it. Set the Source repository variable `THREE_ACTS_API_REF` to override it, or use the workflow's manual `api_ref` input to verify another API candidate.

## Deploy the app

Configure Vercel to build from the repository root with the supplied npm scripts. Its install step uses the same verified SDK bootstrap. Provide `THREE_ACTS_RELEASE_READ_TOKEN` with Contents read access limited to the SDK repository as an install-time secret. Set `VITE_CMS_BACKEND=rest` and `API_ORIGIN` for the deployment environment. Production builds require REST mode and an API address. The root Vercel config handles the API rewrite and deep links into workspaces, team, settings and invitations.

[Source developer context](CONTEXT.md) · [Platform architecture](docs/platform/) · [Design system](docs/design-system/README.md)
