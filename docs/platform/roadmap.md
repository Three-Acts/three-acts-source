# Platform roadmap

The shared foundation supports editorial publishing, scoped forms, customer accounts, optional project data sharing, private asset management and a server-owned checkout lifecycle. Extend it when a client use case gives a new capability a clear operational owner. See the current implementation coverage and code evidence before planning a release. [Capability catalogue](capabilities.md) · [Verification](verification.md)

## 1. Future hosted validation and migration

The current delivery is code-only. When a hosted rollout is requested, reconcile the canonical repository and connect the approved environments using the migration runbook. Confirm package access, update compatible revision pins and rehearse the lossless migration locally before any hosted action.

Exercise actual Source, the unified API's platform and enquiry contracts, a representative static site, private storage and a payment sandbox with isolated credentials. Record data and deployment recovery points. Prove restore, release rollback and payment reconciliation before moving production consumers. [Migration runbook](migration.md)

## 2. Project access and schema evolution

The explicit project binding supports a designated site that owns shopper data and an approved member portal that accesses the current shopper's account and orders. Use a reviewed migration if an existing portal needs to join with its own records. Resolve identity and order ownership conflicts, preserve the original data and rotate the affected session realm at cutover. Add additional shared domains only after agreeing purpose, ownership, access rules and recovery.

Custom editorial schemas support approved relationships and initial provisioning. Use reviewed migrations for subsequent field changes and check stored data, live snapshots and existing readers. Consider managed schema change review when clients need to make such changes in Source. Plan project reassignment, deletion and narrower project roles with explicit validation of affected site and sharing boundaries.

## 3. Financial operations and providers

The checkout foundation owns idempotent attempts, reservations and provider-confirmed settlement. Verify live provider configuration separately. Add refunds, recurring payments, disputes, receipts or additional providers against committed use cases and their applicable reporting and tax requirements. Keep provider differences explicit in the Finance contract. Preserve payment references and pending attempts through adapter changes and test interrupted settlement and reconciliation.

## 4. Additional operations and integrations

Extend deployment status and agency activity with provider health, actionable alerts, per-site traces and durable audit history as operating requirements grow. Add scheduled recovery, durable rate limits, backup drills and isolated queue workers where load or failure recovery requires them.

Develop scheduling, protected editorial content, media processing, attachments for the appropriate private workflows and richer reporting from shared requirements. Prefer the existing domains, schemas and integration seams when composing a new website configuration. [Website build playbook](build-a-website.md)
