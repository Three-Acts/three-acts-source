# Three Acts Source

Source is the shared management app for Three Acts and authorised clients. Staff and client editors sign in, open a workspace and website they can access, then manage its content, settings, publishing and enabled operational areas.

The repository root is the standalone React and Vite application. Three Acts API owns access control, data, deployment orchestration and provider credentials. Source uses the Three Acts SDK for transport and sessions, and the API-maintained authoring package for collection definitions and types. Three Acts Web is the Astro template for client websites. [API](https://github.com/Three-Acts/three-acts-api) · [SDK](https://github.com/Three-Acts/three-acts-sdk) · [Web](https://github.com/Three-Acts/three-acts-web)

## Run Source locally

Use Node.js 24 and npm 11.

```sh
node scripts/install-platform.mjs
npm ci
npm run dev
```

The bootstrap verifies the SDK and generated authoring archives against `platform-release.json` before npm reads them. Sign in to GitHub CLI with read access to the SDK, or set `THREE_ACTS_RELEASE_DIR` to a locally staged SDK release directory. Automated builds can use a repository-specific SDK read credential. Fork pull requests cannot access private release credentials or artifacts. [SDK releases and upgrade process](https://github.com/Three-Acts/three-acts-sdk)

Open [Source locally](http://localhost:5174). Mock mode starts by default with sample workspaces and content. Sign in as `cameron@studio.example` with any nonempty password to try the staff view, or `hannah@cedarhouse.example` to try a client administrator's view. Mock edits stay local to the browser tab.

### Connect the API

Check out the compatible Three Acts API revision beside this repository, then install and run the platform API.

```sh
cd ../three-acts-api
npm ci
cp .env.example .env
npm run dev
```

Set `CMS_AUTH_MODE=open` in the API's local environment to try the single-site editor with any nonempty email and password. Local open sign-in is for disposable development data. To exercise multiple workspaces and agency roles, configure the API's agency store and users. Workspace admins can set optional features from the website card’s **Manage capabilities…** action. The API enforces the saved configuration and the website picks it up on rebuild. [Platform workspace guide](https://github.com/Three-Acts/three-acts-api/blob/main/docs/cms/client-workspaces.md)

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

## Organize sites

In the workspace overview, **Create new** offers **New site** and **New project**. Drag a site card or list row into a project, or open its **••• → Move site** menu. To move a site out, choose **No project**. A project’s **•••** menu lets you rename it, create a site there, move an existing site in or delete the project. Deleting a project returns its sites to the workspace with their content and settings intact.

Site managers can move sites within one workspace. The site keeps its address, CMS data and deployment settings. A site that supplies shared content or participates in a shared shop must be unlinked from that service before it can move. A site whose slug is already a registered project key can move between projects but cannot take that same key as a standalone site.

## Preview a draft

Click the play icon while editing a record. Source waits for pending record saves. Save page or site settings first. Preview opens the selected page or the current item’s generated detail page using saved drafts. For an individual FAQ or another item without a dedicated page it opens Home. The website’s route map determines which items have pages, even when several collections use slugs. Internal links open the corresponding draft and update the page picker. In-page links and native controls work locally. A renderer with the optional client runtime also enables compiled website components, such as a product quantity stepper. Changing the device width reuses the render. Click the play icon again to resume editing.

The preview picker in the middle of the top bar lists static pages first, then groups CMS pages under their collection names. Search by page name, CMS record title, collection or URL. Use the arrow keys and Enter to open a result. The picker uses **Page name** from Pages or the CMS record title. The meta title remains separate for search results and browser tabs. Purple identifies a CMS item. The pencil marks a draft, the clock a queued change, the check a published item and the slashed eye an unpublished item. Use the refresh button beside the picker to reload saved changes.

Preview keeps the current page visible while the next one loads. Drag either side handle or edit the pixel width. Desktop runs from 1024 px to the available width. Drag to the edge to follow the window. Tablet spans 768–1023 px and mobile spans 320–767 px. Each remembers its width while Preview stays open. The **Other devices** menu offers rotatable foldable, flip and dual-screen dimensions. These presets scale to fit and simulate the CSS viewport only. They do not emulate a physical hinge or device sensors.

## Publish changes

In **Settings → Publishing**, each environment has its own Vercel project, GitHub branch and primary domain. Either project can be absent. A connected project can publish on its verified `vercel.app` address without a custom domain.

- Select a branch to change the branch tracked by that project. A push can trigger a Vercel build. Use **Rebuild site** to build the selected branch with the last published content.
- Use **Add domain** in the intended environment. Copy the records shown into your DNS provider, then select **Check DNS**. Choosing another primary address redirects the previous primary and its redirects to the new address. Check the confirmation before applying.
- Source reads the current settings when you open Publishing or return to the tab. Use the refresh button to check again. Site administrators can change these settings.
- Mock mode simulates both projects and resets on reload. Wait five seconds before checking a new domain. Keep the example DNS values out of your DNS provider.

Open **Publish** to review the branch and URL for each destination. Staging is checked by default when available. Expand **Queued changes** to open an item in its editor. Uncheck both destinations to disable the Publish button.

A staging build includes the reviewed queue and keeps it available for production. Draft-only edits remain in Preview. Selecting both waits for staging to succeed before publishing the same reviewed queue to production. Use the API’s separate staging project configuration and site migration to enable this flow. Source disables unavailable destinations on older backends.

The preview runs in an isolated iframe. It cannot use the editor's session or local storage. External navigation, live form submissions, sign-in and payments stay disabled. Changing pages or refreshing resets temporary component state. Older renderers without a runtime can still preview internal links and native controls.

In REST mode, preview uses the authenticated API and a private renderer running the website's Web checkout. A missing renderer shows a setup message. The **Visit** action on a website card still opens the live address. For mock mode, install dependencies in the adjacent `../three-acts-web` checkout and open the Vite development server on localhost or 127.0.0.1. Source starts the local website renderer on demand. Only the current tab’s saved editorial data is sent to the local renderer. Follow links to explore that build, or refresh the preview to pick up code and data changes. Reloading the Source tab resets the mock data. The bridge is unavailable in production builds.

Configure a unique server secret on the API and renderer, then run `npm run preview:drafts` from the website checkout. The Source application needs only its usual API connection. [Renderer setup](https://github.com/Three-Acts/three-acts-web/blob/main/docs/draft-preview.md) · [API settings](https://github.com/Three-Acts/three-acts-api/blob/main/docs/cms/saved-preview.md)

## Verify

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The browser suite creates, changes and removes editor fixtures. Run it against the platform API with a fresh file data directory and local open sign-in.

From the API root, after installing dependencies, run the API in one terminal.

```sh
PORT=5195 THREE_ACTS_SKIP_LOCAL_ENV=1 PLATFORM_FEATURES=auth,commerce,forms,analytics CMS_DATA_BACKEND=file CMS_STORAGE_BACKEND=file CMS_DATA_DIR="$(mktemp -d)" \
  PUBLISH_TOKEN=local CMS_AUTH_MODE=open npm run dev
```

From the Source root, start the REST editor in another terminal.

```sh
VITE_CMS_BACKEND=rest API_ORIGIN=http://localhost:5195 \
  npm run dev -- --port 5194 --strictPort
```

With Chrome installed, run the browser suite from the Source root.

```sh
npm run test:browser
npm run test:browser -- article-workflow
```

The second command runs one matching script. The runner uses `CMS_URL` at `http://localhost:5194` and `API_URL` at `http://localhost:5195` by default. Screenshots and failure frames go to `output/browser-suite/`.

With the Web renderer connected to the disposable API, `npm run test:browser -- draft-preview` also checks the editor-to-website workflow, sandbox, toolbar layout and public isolation.

CI runs the standard browser suite against `three-acts-api` on `main` by default. Set the Source repository variable `THREE_ACTS_API_REF` to pin a compatible API revision, or use the workflow's manual `api_ref` input to verify an API candidate.

## Deploy the app

Configure Vercel to build from the repository root with the supplied npm scripts. Its install step uses the same verified SDK bootstrap. Provide `THREE_ACTS_RELEASE_READ_TOKEN` with Contents read access limited to the SDK repository as an install-time secret. Set `VITE_CMS_BACKEND=rest` and `API_ORIGIN` for the deployment environment. Production builds require REST mode and an API address. The root Vercel config handles the API rewrite and deep links into workspaces, team, settings and invitations.

[Source developer context](CONTEXT.md) · [Platform architecture](docs/platform/) · [Design system](docs/design-system/README.md)
