# Repository migration and deployment compatibility

The repository migration is a code change. Future hosting and provider cutovers have their own targets and acceptance evidence.

## Preserve the canonical Source repository

The original `Three-Acts/three-acts` is GitHub repository ID `1280255832`. Retain its history, PRs, issues, branches, public visibility and fork relationship when renaming it to `three-acts-source`. Its baseline is `3226919b75068021f929a4e17322ce1f4539e704`. Reconcile any newer legitimate work before changing the default branch.

The earlier private `three-acts-source` is ID `1492305293`. The inspection found one branch at `ac3a4163f0100d83659ad411e2d8914ebda2c77a`, no private-only PRs, issues, releases, tags, registered deployments, keys or secrets, and one Actions variable for the earlier API revision. Preserve the private commit in a verified local Git bundle. Apply the useful final Source changes on the original repository above the original baseline. Keep the private SDK release artifacts and private candidate ancestry outside the public Source repository.

Before retiring the duplicate, compare the last remote refs and metadata to the inventory, verify the new Source tree and CI, and reconcile any external bindings that exist. Temporarily move the duplicate out of the canonical name, then rename the original repository. Verify both numeric repository identities after renaming. If the canonical rename fails, restore the duplicate's name. Once the canonical repository and references are verified, delete the duplicate by its verified identity and confirm that `three-acts-source` still resolves to ID `1280255832`. [GitHub repository renames](https://docs.github.com/en/repositories/creating-and-managing-repositories/renaming-a-repository)

## Verify release revisions and dependencies

Record the API revision that owns the wire sources, the SDK source and versioned artifact, and the Source and Web candidate heads. Run the dependency bootstrap for both consumers and verify the lockfile digests from clean checkouts. Record the root application builds, the existing enquiry contract checks, browser parity and the cross-repository workflows. Keep site credentials and provider configuration in the API environment, and payment keys in each website's own Vercel project.

Source builds from its repository root. The shared API also builds from its root, with one dispatcher for hosted and local serving. The enquiry contract remains available through the shared dispatcher. The established enquiry hostname retains its health behavior. Use the platform health route for internal platform monitoring. [API routes and setup](https://github.com/Three-Acts/three-acts-api)

## Carry forward site and data identities

Keep the immutable workspace key and website slug in API configuration, public build requests and site storage prefixes. Main sites retain compatibility with the workspace-only header where the API supports it. Additional sites send both workspace and site. Keep signing keys, provider settings, media buckets, service roles and deploy hooks paired with the site they already serve.

Use separate isolated fixtures for migrations and recoveries. Record schema revisions and verify a restore before writes resume. Legacy per-site accounts and orders remain site-scoped. An opt-in project portal resolves the configured owner site from the server registry and uses its approved data and access path. Preserve historical ownership and avoid granting access to a prior order based solely on an email match. Rehearse activation and rollback with existing identities and orders before changing a project.

## Verify hosting when a target is provisioned

1. Establish which repository revision, domain, environment and credentials belong to the target. Deploy the root-built API and Source to isolated preview targets with disposable agency data, site data, storage and provider accounts.
2. Check the enquiry contract independently, then verify permitted and denied API requests. Test local and preview health, browser origin rules, draft privacy, publication, and an authorized editor's Source workflow. Point the site publishing hook at its preview deployment and confirm the selected site's previous static deployment remains available during a failure.
3. Build a marketing website and an authenticated website against the selected API. Serve built HTML with the API unavailable and check that only dynamic functionality depends on the service. Test account and checkout behavior with isolated data. Verify actual Stripe callbacks, R2 access and communications with their own provisioned sandbox or approved preview credentials.
4. Record the expected rollback revision before promotion. Retain the previous site build and compatible service configuration. If a store's data format changed, pause writes during reconciliation. Route provider callbacks to the writer that owns their in-progress transactions. Restore only after accounting for intervening orders, stock updates, submissions and provider events.
