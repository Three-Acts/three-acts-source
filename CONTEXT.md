# Three Acts Source context

Source is the standalone React and Vite management app. Its entry point, configuration and application source are at the repository root. Maintain one Source application for staff and client editors. Client websites start from Three Acts Web, render separately, and consume published data or enabled runtime features through the Three Acts SDK.

## Authority

| Concern | Owner |
| --- | --- |
| Workspace and site navigation, editor controls, browser state, presentation and publishing feedback | Three Acts Source |
| Authentication, permissions, tenancy, schemas, storage, operational records, publishing and provider credentials | Three Acts API |
| Typed clients, transport, sessions and browser-safe adapters | Three Acts SDK |
| Astro starter, public routes, website presentation, and static build | Three Acts Web |

Use the approved typed transport and authoring contract in Source. The SDK bootstrap verifies the release archives against `platform-release.json` and places them in the ignored `.platform/releases/` directory. Update the release pin and npm lockfile together. Keep provider calls, secret credentials and authoritative access checks in Three Acts API.

## Source conventions

- **Workspace** is the client organisation whose members receive access. The immutable workspace key selects the tenant. The workspace slug is a human-facing route segment and may change.
- **Project** groups websites under a workspace. Preserve the existing site-level data and session scope when rendering this grouping. See [tenancy and security](docs/platform/security.md).
- **Website** is the site selected within a workspace. Source sends the workspace key and site slug through `X-Workspace` and `X-Site`. The API checks the signed-in actor against that scope. Older callers that omit `X-Site` select the main site.
- **Editor session** is the signed-in management identity used for Source operations. The API distinguishes this identity from a website customer's session.
- **Site capabilities** describe features enabled for the current site. The UI uses capability data to expose relevant areas, and the API enforces permissions for each operation. Choose an authorised fixture to verify each area.
- **CMS backend** is the interface that Source uses for records, assets and publishing. The `rest` backend calls the API and the `mock` backend uses local sample fixtures for development. Keep new user-facing workflows testable through real API routes.
- **Collection registry** defines fields, relationships, validation metadata and collection modes. Add or extend approved collection definitions through the API repository and follow its migration procedure. Render fields in Source from the contract.
- **Editorial records** move through draft, queued and published states. The website gets the live snapshot and rebuilds its static HTML from that published content.
- **Operational records** come from business operations such as checkout, sign-up and form submission. Source displays the fields and actions allowed by the API. Keep management controls consistent with each record's ownership and edit rules.
- **Assets** are uploaded through the authorised backend path. In hosted workspace mode the API signs a scoped upload URL, the browser uploads to object storage, then Source saves the asset reference.
- **Publish** promotes queued editorial changes. **Deploy** triggers and tracks the website rebuild. Keep both states visible so a successful content transition and a failed rebuild can be handled independently.

See [setup and verification](README.md) for commands. [Platform documentation](docs/platform/) owns the repository boundaries, migration plan and tenant model. The [design system](docs/design-system/README.md) documents UI conventions.
