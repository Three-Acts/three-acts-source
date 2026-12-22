# Tenancy and security

## Scope model

| Level | Purpose | Resolution |
| --- | --- | --- |
| Three Acts | Agency staff and oversight | Agency identities and grant rules. |
| Client organisation | Client ownership and staff access | Workspace with an immutable API key and an editable address for Source URLs. |
| Project | Groups related sites and authorises deliberate sharing | Project key within one workspace. A legacy site keeps an implicit project and its existing data identity. |
| Website or application | API context for content, operational data, assets and deployments | Immutable site slug within a workspace. Legacy requests with a workspace key and no site header select `main`. |

Send the immutable workspace key in `X-Workspace` and the site slug in `X-Site`. In Web the corresponding settings are `PUBLIC_WORKSPACE` and `PUBLIC_SITE`. These identifiers select context. The API separately checks the user, permission, enabled capability and record ownership for private operations. Hosted sites retain their assigned databases, credentials, media and deployment targets. Workspace address and project display name changes preserve those assignments. [Workspace setup](https://github.com/Three-Acts/three-acts-api/blob/main/docs/cms/client-workspaces.md)

## Staff and customer boundaries

- Agency owners and administrators can exercise agency administration. Agency editors need access to the selected workspace. A client workspace member has the role granted there. The API rechecks current membership and role for management operations.
- The API owns effective capabilities. Workspace users can read the authorised site's configuration through the agency management contract. A user with site management permission can change the override. An empty override disables optional features. Inherited settings apply when the override is cleared. Source renders the management controls available for the selected site and user. Web reads the effective capabilities at build time and needs a rebuild to reflect changes in the generated release. The API enforces site configuration and permissions on protected operations. Other instances can take approximately five seconds to refresh the cached agency configuration.
- Shopper account endpoints and order history are scoped to the active shopper and their site. An explicitly approved project can resolve certain operations through its designated owner. Each requester site still validates its own session. A stale or wrong-site session cannot supply access.
- Public content APIs expose published snapshots. A static build can embed public content and media references. Keep drafts, orders, private files, entitlements and session material out of generated assets and public caches.

Use a per-request server SDK client and carry only the current request's session. Store provider credentials, service keys, session-signing secrets and deployment hooks in the API environment. Payment keys stay in each website's own Vercel project. Keep credentials, tokens, personal information and storage links out of analytics and diagnostics. [HTTP contract](https://github.com/Three-Acts/three-acts-api/blob/main/docs/http-contract.md) · [Session implementation](https://github.com/Three-Acts/three-acts-api/blob/main/src/services/auth/sessions.ts)

## Form submission access

Grant site access first. Enabling the site's forms accepts public enquiries. Private inbox access is separate.

| Team member | What they can do in Forms |
| --- | --- |
| Copy editor | Edit site content. The inbox and submission counts stay hidden. |
| Responder | Read submissions and their briefs, copy the email address, reply, and mark messages read for the whole team. |
| Site administrator | All responder actions plus CSV export, backup, restore and deletion, including attached briefs. |

Agency owners and administrators, and workspace administrators, manage submissions by role. For environment-managed sites list the operators in `CMS_ADMINS`. Add responders to the site's comma-separated `FORM_RESPONDERS` email list. Use the normal site prefix for both settings, for example `WORKSPACE_STUDIO__SITE_LAUNCH_FORM_RESPONDERS`. A responder must retain workspace membership. Scope applies to local workspaces too. The standalone local development identity and mock fixtures can manage submissions.

The API checks current permissions for direct links and before each built-in export. Source refreshes the inbox on return to the window and after permission refusals. Any authorised reader can still copy information they see. Downloaded files cannot be revoked. Private PDF briefs are excluded from backups.

### Optional unread queue and responder alerts

After applying the form permissions migration, configure `FORM_INBOX` on the API for the selected site. For example, `{"contact":true,"inquiry":"reply@example.org"}` adds new contact and inquiry submissions to the shared unread queue. Only inquiry sends an email, using the existing email provider and trusted `CMS_ORIGIN`. Pick a current responder or administrator in that workspace. The alert includes only a sign-in link to the submission. The first committed insert makes at most one delivery attempt. A failed delivery leaves the submission in the queue. Restores and retries do not send alerts. Remove the setting to stop adding new alerts.

### Permission wording and requests

Built-in forms send `formRevision` with a boolean checkbox choice. `contact-v1` and `inquiry-v1` cover storing details to reply. `newsletter-v1` covers optional product and release news. A newsletter submission is a signup request. Neither the receipt nor the `newsletter_signup_requested` event confirms enrolment. The exported `replyConsent` and `marketingConsent` columns distinguish `yes`, `no` and `unconfirmed`. Historical checkboxes have no confirmed purpose. Never infer marketing permission from a signup request, a legacy flag, a configured answer or a lead score. Only a recorded marketing choice of `yes` can qualify for that use. There is no automated campaign enrolment in this flow.

## Approved project sharing

### Published editorial collections

A project can grant its member sites public read access to allowlisted published collections from one registered source site. The operator configures `WORKSPACE_<WORKSPACE_KEY>__PROJECT_<PROJECT_KEY>_SHARED_CONTENT`, with keys uppercased and hyphens replaced by underscores. The SDK's published-content client exposes `listProjectRecords(collectionId)` through `GET /api/content/project/collections/:collectionId/records`. The reader's registered workspace and site determine the project. The source site's published snapshot and collection access rules still apply. Ordinary reads continue to use each site's own content. [Project content contract](https://github.com/Three-Acts/three-acts-api/blob/main/docs/http-contract.md)

### Shopper accounts and order history

A project with a store and customer portal can opt in through `WORKSPACE_<WORKSPACE_KEY>__PROJECT_<PROJECT_KEY>_SHARED_SHOP`. The configuration identifies one owning `sourceSite`, approved `memberSites` and a `sessionVersion`. The owner and each member must belong to the same explicit project. The owner enables Auth and Commerce. A portal enables Auth and can enable Order history without Commerce. A portal with existing local orders, customers or identities requires a reviewed reconciliation before the binding is usable.

The owner remains authoritative for inventory, orders, Finance and staff People management. An approved portal can register or sign in shoppers, edit their own profiles and read orders whose customer identity matches the active account. Project order ownership uses the customer ID. Shopper credentials are validated against the requesting site and the applicable project owner and session version. A shopper signs in separately on each site. Keep separate site databases and rotate the binding's session version when changing the ownership arrangement. Plan a new site session realm when rolling back. [Project shop implementation](https://github.com/Three-Acts/three-acts-api/blob/main/src/services/shop/project-shop.ts)

The sharing modes are independent. Project membership alone leaves shopper data, content, private files, form submissions and other operational records in their normal site boundaries.

## Media and Finance

- **Public assets.** Source can obtain a short-lived upload grant for the selected site's key. Public asset delivery uses a separate origin and the selected site's path prefix. Legacy main-site paths retain their original layout.
- **Private files.** Source requires a current CMS editor session and permission for the requested site. The private API rejects a publishing bearer, shopper session and anonymous access. It mediates uploads and uses private storage, separate from the public bucket. The hosted adapter issues a short-lived attachment URL. Handle it as a temporary credential. The local private store exists for isolated verification. [Private media API](https://github.com/Three-Acts/three-acts-api/blob/main/docs/media.md)
- **Payments.** The API creates an idempotent attempt and records expected amount, currency and scope before redirecting to the configured provider. Stock and discount reservations, provider confirmation, settlement and release are API operations. A webhook must match the verified provider event and the stored attempt. A guest can read status with the scoped secret. Authenticated shoppers can read their own result. Staff reconciliation requires its own authorisation. [Finance API](https://github.com/Three-Acts/three-acts-api/blob/main/docs/http-contract.md)

## Verification boundaries

Use access proofs spanning organisations, projects, sites and individual shoppers. Test a permitted operation and its relevant denial. Include modified roles, expired or wrong-site sessions, private files, disabled capabilities, draft visibility, denied project membership, repeated payment events and interrupted settlement. Exercise local isolated data and provider fixtures for the code handoff. Check actual storage permissions, signing and deployment against the intended environment during any future gated rollout. [Acceptance matrix](acceptance.md) · [Verification](verification.md)
