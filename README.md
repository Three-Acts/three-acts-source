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

CI runs the full browser suite against `three-acts-api` on `main` by default. Set the Source repository variable `THREE_ACTS_API_REF` to pin a compatible API revision, or use the workflow's manual `api_ref` input to verify an API candidate.

## Deploy the app

Configure Vercel to build from the repository root with the supplied npm scripts. Its install step uses the same verified SDK bootstrap. Provide `THREE_ACTS_RELEASE_READ_TOKEN` with Contents read access limited to the SDK repository as an install-time secret. Set `VITE_CMS_BACKEND=rest` and `API_ORIGIN` for the deployment environment. Production builds require REST mode and an API address. The root Vercel config handles the API rewrite and deep links into workspaces, team, settings and invitations.

[Source developer context](CONTEXT.md) · [Platform architecture](docs/platform/) · [Design system](docs/design-system/README.md)
