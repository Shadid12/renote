# Renote — Backend Execution Tasks

**Source of truth:** [plan.md](./plan.md)  
**Related checklists:** [frontend-tasks.md](./frontend-tasks.md), [integration-tasks.md](./integration-tasks.md)  
**Scope:** V1 application services, persistence, authentication, collaboration, jobs, and operational tooling  
**Status:** Ready to assign; implementation has not started

## 1. Assignment

Build the Cloudflare-hosted backend required by the Renote PRD and its frontend tasks. Deliver actual APIs, storage workflows, authorization, durable collaboration, and operational tools with reproducible verification.

The PRD takes precedence. `BE-*` IDs below decompose its `T01–T22` tasks; they do not replace those requirements. Integration tasks own composition and cross-system verification, while backend tasks own service implementation and service-level tests.

### Status conventions

- `TODO`: not started.
- `IN_PROGRESS`: actively implementing.
- `SERVICE_READY`: implemented and service-tested; specified staging or cross-service verification remains.
- `BLOCKED`: identify the exact dependency and owner.
- `DONE`: all task acceptance criteria verified with required dependencies.

Check an item only when its work is complete. A local emulator pass is not evidence of production runtime compatibility when deployed behavior is part of acceptance.

## 2. Stack, ownership, and invariants

### Stack

- TypeScript strict mode, pnpm workspace, pinned dependencies.
- Hono on Cloudflare Workers; Zod shared request/response validation.
- Better Auth, contingent on the Workers/D1 feasibility gate.
- D1, Drizzle, and Wrangler-applied migrations.
- SQLite-backed Durable Objects for canonical Yjs bodies and WebSocket coordination.
- Private R2 buckets for uploads and backup objects.
- Cloudflare Queues, dead-letter queues, and Cron Triggers for background work.
- Resend for transactional email.
- Vitest and Cloudflare Workers testing tools, plus deployed integration/load checks.

### Owned paths

```text
apps/api/                       API entrypoint and route modules
apps/collab/                    Document Durable Objects
apps/jobs/                      Queue consumers, scheduled jobs, webhooks
packages/auth/                 Authentication configuration
packages/db/                   Schema, repositories, migrations, fixtures
packages/permissions/          Shared authorization service
packages/domain/               Page, sharing, database, asset, export services
packages/email/                Templates and delivery adapter
tests/integration/             Service-level verification
docs/backend/                  Setup, API examples, verification
docs/runbooks/                 Operational procedures
```

The integration lead owns root manifests/lockfile coordination, shared contracts, CI, and deployment topology. Designate one migration owner. Coordinate `packages/editor-schema` with the frontend/editor owner; do not create a separate incompatible server schema. Integration agents consume backend runbooks and exercise them rather than implementing competing versions.

### Mandatory invariants

1. D1 owns identity, metadata, ACLs, structured tables, and operation records. Document objects own page-body Yjs state. R2 owns file/backup bytes. Search is a derived projection.
2. Every resource read/write—including assets, search, exports, operations, and WebSockets—uses the central permission model.
3. Strongest applicable direct/ancestor grant wins; a trashed ancestor blocks guest access. Database rows inherit database permissions and cannot have direct grants.
4. D1 batches are not arbitrary interactive transactions. Guard dependent statements against conditional writes that affect zero rows.
5. No distributed transaction is assumed across D1, objects, queues, R2, or Resend. Persist intent and use idempotent repairable steps.
6. Persist accepted document changes before durable acknowledgement. Check all mutation-bearing Yjs sync paths, not just explicit update messages.
7. Current authority governs new requests. Active connection revocation/session expiry must meet the PRD's five-second bound and fail closed on unverifiable authority.
8. Keep credentials/tokens/document content out of logs. Use Cloudflare secrets; no browser-exposed service credentials.
9. Internal object/job entrypoints require trusted bindings or equivalent verified service authentication; client-supplied internal headers confer no authority.
10. Preserve P0 scope and resource limits from `plan.md`; record compatibility failures rather than silently substituting hosted infrastructure.

## 3. Execution phases

1. **Foundation and risk:** BE-01 → BE-02; draft BE-03 while spikes run, finalize it after their decisions.
2. **Data and common services:** BE-04 → BE-05/BE-06 → BE-07/BE-08.
3. **Private notes:** BE-09/BE-10 and BE-11 → BE-12 → BE-13.
4. **Shared and structured content:** BE-14 → BE-15; BE-16 → BE-17 → BE-18; BE-19.
5. **Utilities and lifecycle:** BE-20/BE-21 → BE-22.
6. **Operations and service handoff:** BE-23 → BE-24.

After contracts and common services stabilize, identity/email, pages/access, realtime, databases, and files/search are independent assignment lanes where their explicit dependencies permit. Shared migrations and schemas still have one owner.

## 4. Detailed tasks

### BE-01 — Worker foundation and local environment

**Status:** TODO  
**PRD:** T01; section 8  
**Depends on:** Repository inspection and agreed root/config ownership  
**Frontend consumers:** FE-01/02

- [ ] Inspect existing work; establish API, collaboration, and jobs entrypoints without overwriting another agent's scaffold.
- [ ] Configure strict types, environment binding types, Hono composition, and local Wrangler development.
- [ ] Add public minimal liveness and protected diagnostic/readiness behavior.
- [ ] Define local/staging/production binding names and secret requirements; commit examples without values.
- [ ] Add scripts for typecheck, lint, build, tests, local migrations, and fixtures.
- [ ] Write `docs/backend/README.md` with startup and environment instructions.

**Acceptance:** A fresh checkout runs the local API with bindings and builds deployment artifacts. A staging skeleton is reachable through the topology coordinated in INT-01/03. Missing bindings produce actionable failures rather than fallback storage.

### BE-02 — Cloudflare feasibility gates G1, G2, and G3

**Status:** TODO  
**PRD:** T02; section 8.4  
**Depends on:** BE-01 and isolated staging resources  
**Frontend consumers:** FE-04/08/11/15

- [ ] **G1:** Deploy minimal registration, verification, login, reset, and session revocation against D1; measure password hash CPU/memory on the intended Workers plan.
- [ ] Validate auth adapter transaction behavior, request bindings, cookie/origin handling, token storage/consumption, and email-hook durability.
- [ ] **G2:** Deploy two-client Tiptap/Yjs synchronization with durable ACKs, readonly enforcement, object restart/hibernation, and active-session revocation.
- [ ] Test mutation-bearing sync replies from viewers, malformed updates, schema mismatch, encoded/decoded limits, and acknowledgement semantics.
- [ ] Validate the selected provider/server pairing on Workers; do not assume an unchanged Node Hocuspocus server will run there.
- [ ] **G3:** Benchmark D1 hierarchy authorization, conditional batches, FTS5, typed filters/sorts, and 10,000-row fixtures.
- [ ] Test race-safe hierarchy/ACL mutation strategy and primary-authoritative security reads.
- [ ] Record exact versions, runtime flags/date, measurements, protocol choices, and limitations in ADRs.

**Acceptance:** Each gate has reproducible deployed evidence. If a gate fails, record a revised design satisfying the PRD or request an explicit product decision. Spikes use isolated fixtures and do not depend on finished production services.

### BE-03 — Freeze API, event, and provider contracts

**Status:** TODO  
**PRD:** T03; section 11  
**Depends on:** BE-01; BE-02 decisions before finalization; integration lead ownership  
**Frontend consumers:** FE-02 and all feature adapters

- [ ] Define shared DTOs, runtime schemas, page kinds, capabilities, role sources, errors, cursors, revision/conflict payloads, and operation statuses.
- [ ] Specify application `/api/v1/*`, auth-library `/api/auth/*`, and `/collab/pages/:pageId` contracts separately.
- [ ] Specify exact reorder, restore-destination, pending-invitation listing, property-option lifecycle, and view routes omitted from the PRD's high-level inventory.
- [ ] Specify idempotency scope/retention, request digest rules, pagination, upload finalization, and async-operation responses.
- [ ] Freeze sync/update/awareness/ACK/control envelopes, document generation, schema negotiation, and provider error behavior.
- [ ] Specify outbox/event source revisions, retry rules, and payload confidentiality.
- [ ] Publish success/failure examples and schema-valid fixtures used by FE-02.
- [ ] Resolve frontend contract questions with INT-02 and record approved answers in `docs/contracts`.

**Acceptance:** Browser and server compile against the same contract package. Examples cover happy paths and conflicts/denials/limits. Provider ACK fields identify the exact local changes durably committed; production consumers do not independently invent their own wire format.

### BE-04 — D1 schemas, migrations, and repository primitives

**Status:** TODO  
**PRD:** T04; section 10  
**Depends on:** BE-02/03  
**Frontend consumers:** All data-backed features

- [ ] Implement auth-library schema, workspaces/preferences, pages/ancestry, grants/invitations, favorites/recents, and audit events.
- [ ] Implement database/property/option/row/value/view entities and indexes; keep row title backed only by the page title.
- [ ] Implement assets/reservations, search projections/FTS5, operations/idempotency, outbox/email delivery, and backup metadata.
- [ ] Enforce uniqueness, foreign keys, scoped references, nullable typed values, and revision columns.
- [ ] Provide supported atomic conditional-write helpers with guarded dependent statements.
- [ ] Create realistic fixtures including overlapping grants, trashed ancestors, concurrency, large datasets, and quota boundaries.
- [ ] Test empty and populated migrations; document append-only numbering and expand/contract changes.

**Acceptance:** Invalid cross-workspace hierarchy/value references and duplicate personal workspaces are rejected. A failed revision predicate cannot still insert a success event. Migrations and key query plans pass locally and on staging D1.

### BE-05 — Central authorization and capability service

**Status:** TODO  
**PRD:** T05; SHARE-02/03; section 9  
**Depends on:** BE-04  
**Frontend consumers:** FE-06/07/11–FE-21

- [ ] Implement owner, direct/inherited viewer/editor, no-access, and action-specific capability resolution.
- [ ] Enforce live-ancestor and row-inheritance rules; reject independent row grants.
- [ ] Produce safe breadcrumbs and role-source summaries appropriate to the requester.
- [ ] Design authorization revision changes and document invalidation events for grants, hierarchy, trash, and sessions.
- [ ] Integrate mutation authorization with current-state predicates/serialized operations, not unguarded check-then-write.
- [ ] Centralize inaccessible-resource responses; filter list/count/snippet/cursor metadata before exposure.
- [ ] Test every role against every action category, including multiple grant paths and inaccessible linked targets.

**Acceptance:** One service defines permission behavior for HTTP, document objects, jobs acting on behalf of users, assets, search, and exports. Removing one grant does not falsely remove another valid inherited grant; trashed ancestors still block guests.

### BE-06 — HTTP middleware, operation records, outbox, and jobs foundation

**Status:** TODO  
**PRD:** T03/T04/T21; sections 9/11/12  
**Depends on:** BE-03–BE-05

- [ ] Implement validated HTTP envelopes/status codes, request IDs, trusted-origin/CSRF hooks, body limits, and private no-store responses.
- [ ] Implement configurable rate-limit primitives backed by a runtime-appropriate shared authority, not isolate-local counters alone.
- [ ] Implement actor-scoped idempotency records with payload-digest validation and at least 24-hour retention.
- [ ] Reauthorize access before returning cached operation results; idempotency must not bypass later revocation.
- [ ] Implement D1 transactional outbox dispatch, leases, retries, reconciliation, and completion state.
- [ ] Implement versioned Queue messages, idempotent consumers, backoff, dead-letter routing, and protected replay tooling.
- [ ] Implement authorized operation polling for duplication, purge, and export operations.
- [ ] Add minimal audit events and log redaction utilities.

**Acceptance:** Duplicate requests/jobs do not repeat side effects. Crashes between commit and queue dispatch are repaired. Unknown or unauthorized operation IDs reveal no private results. A job's successful enqueue is not mislabeled completion.

### BE-07 — Authentication, account settings, and personal provisioning

**Status:** TODO  
**PRD:** AUTH-01–03; T06  
**Depends on:** BE-02–BE-06; BE-08 delivery integration for DONE  
**Frontend consumers:** FE-04/05/21

- [ ] Configure approved Better Auth email/password flows with the vetted hashing configuration.
- [ ] Enforce display name 1–80 characters, password 12–128 characters, consistent email matching, and verified-content gating.
- [ ] Implement 24-hour verification, 30-minute single-use resets, seven-day maximum sessions, current-session logout, and all-session revocation.
- [ ] Preserve generic account-existence responses, secure cookies, redirect allowlists, origin/CSRF checks, and auth/send rate limits.
- [ ] Password change requires current password and revokes other sessions; reset revokes all sessions and emits realtime invalidations.
- [ ] Implement `/me` and allowed profile/theme changes; keep email change out of V1.
- [ ] Provision exactly one workspace/welcome page idempotently. Persist pending document initialization for BE-09/12 to finalize.
- [ ] Connect email hooks to durable delivery and document library-specific partial-failure recovery.

**Acceptance:** Real registration/verification/login/reset/settings flows work on staging. Reset replay and auth failure injection do not produce unauthorized sessions. Retries create no duplicate workspace or welcome page. Authored hash claims match measured runtime behavior.

### BE-08 — Resend templates, delivery, and webhooks

**Status:** TODO  
**PRD:** UTIL-03; T07  
**Depends on:** BE-03/04/06  
**Frontend consumers:** FE-04/12/13/21

- [ ] Build accessible HTML/plain-text verification, reset, invitation, and password-changed templates.
- [ ] Configure verified staging/production senders and `RESEND_API_KEY` secrets.
- [ ] Implement queued delivery with stable event IDs and provider idempotency keys; handle the pinned SDK's documented error/response behavior.
- [ ] Track queued, provider-accepted, delivered, bounced, complained, uncertain, and permanently failed outcomes as applicable.
- [ ] Handle uncertain send results and retries beyond provider deduplication retention explicitly; do not promise exactly-once inbox delivery.
- [ ] Encrypt recoverable sensitive email payloads with a documented key lifecycle and purge after completion/expiry.
- [ ] Verify webhook signatures over the required raw payload and deduplicate/reconcile out-of-order delivery events.
- [ ] Test Resend-approved delivery/bounce/complaint addresses and safe staging recipients.

**Acceptance:** Real test delivery works, replayed jobs/webhooks are safe, and persistent failure reaches the DLQ. Logs contain no link tokens or full payloads. User-facing send status distinguishes queue acceptance from delivery.

### BE-09 — Pages, navigation, metadata, and provisioning

**Status:** TODO  
**PRD:** PAGE-01/02; T09  
**Depends on:** BE-04–BE-07; BE-12 initialization integration for DONE  
**Frontend consumers:** FE-06/07

- [ ] Implement note/database creation, page metadata reads, revisioned title/icon updates, and permitted layout preferences.
- [ ] Enforce page-kind parent rules and workspace owner authority; guests may create only allowed descendants.
- [ ] Implement lazy authorized child lists, favorites, recents, Shared with me, and safe breadcrumbs.
- [ ] Implement stable ordering/reorder with deterministic tie-breaks and rebalance behavior.
- [ ] Persist page/document creation as an idempotent operation with retryable initialization state.
- [ ] Expose capabilities, revisions, schema version, and initialization state needed by the editor.
- [ ] Trigger title search projection updates and safe audit events.

**Acceptance:** Guest tree queries never expose unrelated workspace content. Metadata conflicts return the latest authorized state. A D1-created page whose object initialization fails becomes ready on retry without duplicate pages/bodies.

### BE-10 — Hierarchy moves, trash, and restoration

**Status:** TODO  
**PRD:** PAGE-03; T09  
**Depends on:** BE-05/06/09  
**Frontend consumers:** FE-07; FE-13 access transitions

- [ ] Implement owner-only move preview and confirmation bound to source/destination authorization revisions.
- [ ] Serialize/guard concurrent hierarchy changes; enforce same workspace, valid kinds, depth ≤20, and no cycles.
- [ ] Atomically change hierarchy/ancestry so authorization does not observe partially updated descendants.
- [ ] Implement subtree trash/owner trash listing/restore, using deletion batches to preserve independently trashed descendants.
- [ ] Prevent restoring a subtree from accidentally resurrecting content deleted independently before the parent.
- [ ] Resolve invalid original parents through the agreed destination flow; rows require a live database parent.
- [ ] Preserve grants on restore and emit invalidation/index/lifecycle events.
- [ ] Schedule 30-day retention purge via BE-22 rather than performing unbounded synchronous deletion.

**Acceptance:** Concurrent moves cannot create cycles or transient permission leaks. A trashed ancestor blocks all guest access paths. Stale previews fail; restoring preserves intended deletion state and sharing semantics.

### BE-11 — Shared editor schema, validation, and extraction

**Status:** TODO  
**PRD:** EDIT-01/02, STABLE-01; T11  
**Depends on:** BE-02/03; shared ownership with FE-08

- [ ] Define the shared supported nodes, schema versions, stable IDs, and reference attributes with the frontend.
- [ ] Implement server-safe body/schema validation and deterministic migration fixtures.
- [ ] Validate simple-table bounds, nesting restrictions, safe link schemes, and bounded node attributes.
- [ ] Extract plain text and coherent JSON/Markdown representations without requiring browser DOM globals unavailable on Workers.
- [ ] Keep linked target content and permanent public asset URLs out of reference nodes.
- [ ] Define malformed/unsupported document handling that preserves canonical state.

**Acceptance:** Browser/server fixtures agree. Unknown schema versions cannot silently strip nodes. Extraction operates in the actual Workers runtime and preserves documented export fallbacks.

### BE-12 — Durable document persistence and synchronization

**Status:** TODO  
**PRD:** EDIT-02/03; T12; section 9.1/9.2  
**Depends on:** BE-02–BE-06, BE-11  
**Frontend consumers:** FE-08–FE-11/18

- [ ] Implement stable server-derived document addressing and trusted internal initialization/snapshot methods.
- [ ] Initialize content exactly once and persist document generation/schema identity.
- [ ] Implement the approved Yjs sync/update protocol with operation correlation and durable ACKs.
- [ ] Validate proposed changes in isolated candidate state before mutating canonical Yjs state; bound parsing/application CPU and memory.
- [ ] Handle out-of-order/dependency-bearing Yjs updates without silently losing valid edits; document buffering/rejection/resync behavior and limits.
- [ ] Persist accepted updates before ACK and broadcast; replay duplicates idempotently.
- [ ] Implement checkpoint/log compaction, initially at 100 updates or 1 MB accumulated updates, with atomic truncation.
- [ ] Reconstruct state/connection attachments after hibernation/restart and implement bounded chunked initial sync.
- [ ] Enforce 256 KB frame, 1 MB body JSON, and 5 MB compacted Yjs limits as specified in the PRD.
- [ ] Provide coherent snapshot/extraction methods and durable projection/backup outbox records.

**Acceptance:** Concurrent clients converge; ACKed content survives crashes before/after compaction and deployments. Replayed operations are safe; invalid updates leave canonical state intact. Large initial sync respects frame bounds.

### BE-13 — Live authorization, presence, and revocation

**Status:** TODO  
**PRD:** SHARE-02/03; T12; section 9.3  
**Depends on:** BE-05/07/12  
**Frontend consumers:** FE-05/11/13

- [ ] Validate session, Origin, capabilities, schema, and live page state before upgrade.
- [ ] Revalidate writes and recipients of newly protected content; do not trust cached handshake roles indefinitely.
- [ ] Reject every mutation-bearing viewer message, including sync replies, while permitting bounded read synchronization/awareness.
- [ ] Bind awareness identity to authenticated users and validate payload size/rate; prevent identity spoofing and expire stale presence.
- [ ] Consume grant/hierarchy/trash/session invalidations with bounded lease/revalidation fallback.
- [ ] Test idle sockets, hibernation wake, expired sessions, missed invalidation messages, and authority failures.
- [ ] Define fail-closed behavior, close/control codes, and editor-to-viewer downgrade semantics consumed by FE-11.
- [ ] Benchmark fan-out authorization and lease costs against the G2 design.

**Acceptance:** Active loss/downgrade and session expiry take effect within five seconds; new HTTP/upgrades use current authority. A viewer cannot inject an update through alternate protocol paths. Failed permission checks never result in continued protected broadcasts.

### BE-14 — Invitations and acceptance lifecycle

**Status:** TODO  
**PRD:** SHARE-01; T14  
**Depends on:** BE-05–BE-10  
**Frontend consumers:** FE-12/13

- [ ] Implement owner-only invitation create/list/resend/revoke and minimal token lookup.
- [ ] Generate high-entropy tokens, store digests, enforce seven-day expiry, and protect delivery copies through BE-08.
- [ ] Require explicit authenticated acceptance by the matching verified normalized email.
- [ ] Atomically transition invitation and upsert its direct grant using the supported conditional operation pattern.
- [ ] Make retries safe; resolve accept-versus-revoke/resend races deterministically.
- [ ] Resend rotates tokens; GET/link scanning never consumes invitations.
- [ ] Enforce initial owner invite limits and return minimal, non-leaking invalid/expired responses.

**Acceptance:** Both existing/new verified accounts can accept. Wrong emails, old rotated tokens, expired/revoked links, and unauthorized owners fail. Duplicate acceptance cannot create extra grants or revive revoked invitations.

### BE-15 — Grant management and effective access API

**Status:** TODO  
**PRD:** SHARE-02/03; T14  
**Depends on:** BE-05/06/13/14  
**Frontend consumers:** FE-12/13

- [ ] Implement authorized access summaries, owner grant rosters, role updates, and grant removal.
- [ ] Show direct/inherited role sources without leaking inaccessible ancestry to guests.
- [ ] Reject grants on row pages and grant administration by guests.
- [ ] Commit ACL revision/audit/outbox changes atomically; deliver realtime invalidations.
- [ ] Test overlapping direct/ancestor grants, move-induced access changes, and grant mutation during acceptance.

**Acceptance:** UI receives accurate effective access after each change. Removing a weaker grant does not falsely downgrade stronger inherited access. Confirmed permission removal meets BE-13's bound across active descendants.

### BE-16 — Database schema, properties, and options

**Status:** TODO  
**PRD:** DB-01; T16  
**Depends on:** BE-04–BE-06, BE-09  
**Frontend consumers:** FE-15/16

- [ ] Create databases with one default table view, required row-title property, and system properties.
- [ ] Implement text/number/checkbox/date/select/multi-select/status/URL/email definitions with stable property/option IDs.
- [ ] Implement schema revisions, rename/order, option configuration, deletion impact, 30-day soft deletion, and restoration.
- [ ] Prevent title/system deletion and nonempty property type conversions in V1.
- [ ] Define option deletion and invalid saved-view reference behavior explicitly; preserve data rather than silently converting it.
- [ ] Enforce 50-property limits and relational ownership for properties/options.

**Acceptance:** Property mutations round-trip with correct revisions; incompatible stale edits fail without partial schema changes. Restored properties recover retained values and cannot reference another database's options.

### BE-17 — Database rows, typed cells, and row bodies

**Status:** TODO  
**PRD:** DB-02; T16  
**Depends on:** BE-09/10/12/16  
**Frontend consumers:** FE-15/18

- [ ] Implement row create/order/trash/restore, mapping exactly one row to its page and database parent.
- [ ] Use page metadata for row title and object bodies for row rich text; disallow row children/direct grants.
- [ ] Implement type validation, finite numbers, null-versus-zero, false checkbox defaults, date-only values, and stable option membership.
- [ ] Implement per-cell conditional revisions and clear same-cell conflict responses.
- [ ] Couple row/cell mutation, audit/operation state, and relevant metadata timestamps atomically within supported boundaries.
- [ ] Permit database editors to manage rows while preserving owner-only permanent purge.
- [ ] Enforce workspace/database quotas without concurrent-create bypass.

**Acceptance:** Independent cell edits succeed without needless row-wide conflicts; same-cell races preserve one accepted value and return a conflict. Row pages and database endpoints have identical inherited access and deletion behavior.

### BE-18 — Database queries, saved views, and cursor semantics

**Status:** TODO  
**PRD:** DB-03; T16  
**Depends on:** BE-16/17  
**Frontend consumers:** FE-15/17/18/20

- [ ] Implement validated query compilation with parameterized values and allowlisted identifiers/operators.
- [ ] Apply up to 10 AND clauses and 3 sort keys to the full dataset before pagination.
- [ ] Specify null ordering, stable row-ID tie-breaks, manual unsorted order, and cursor behavior after changes.
- [ ] Bind cursors to query/resource context; reject invalid/stale cursors with actionable errors.
- [ ] Implement named view CRUD with revisions, column config, and a minimum of one default view; enforce 20-view limit.
- [ ] Keep viewer temporary controls read-only queries; filters/hidden columns are not row/column permissions.
- [ ] Benchmark typed indexes and authorization on 10,000-row fixtures; page size maximum is 100.

**Acceptance:** Cross-page results are correctly filtered/sorted, without duplicate ordering under a stable dataset. View conflicts are explicit. Query cost meets the PRD target or remains a documented release blocker.

### BE-19 — Private R2 asset lifecycle and quotas

**Status:** TODO  
**PRD:** FILE-01; T17  
**Depends on:** BE-04–BE-06, BE-09  
**Frontend consumers:** FE-14 and editor/row asset nodes

- [ ] Implement page-owned asset reservation, bounded upload, validation/finalize, authorized reads/downloads, and deletion semantics.
- [ ] Enforce 20 MB file and default 1 GB workspace storage limits with race-safe reservations and finalization accounting.
- [ ] Use private buckets/random keys; validate bytes/type/signature and sanitize download filenames.
- [ ] Preview only approved raster formats; download other content with safe disposition and `nosniff`.
- [ ] Require current owning-page access for reads; do not issue unrestricted public URLs.
- [ ] Define reference removal versus asset deletion so removing one block does not unexpectedly break surviving references.
- [ ] Implement copy-to-new-page service for note duplication, including quota and operation state.
- [ ] Expire abandoned reservations after 24 hours; reconcile D1/R2 partial failures and duplicate finalize.

**Acceptance:** Outsiders and revoked users cannot fetch assets. Interrupted uploads are reclaimable; repeated finalize/copy retries do not double-count quota or duplicate files. Active user HTML/SVG is never served inline as executable content.

### BE-20 — Revisioned projections and authorized search

**Status:** TODO  
**PRD:** UTIL-01; T19  
**Depends on:** BE-05/06/09/11–BE-13  
**Frontend consumers:** FE-19

- [ ] Project title/body text into D1 FTS5 from canonical snapshots and metadata revisions.
- [ ] Handle title and body revisions independently so a delayed body event cannot revert a renamed title.
- [ ] Reject stale generations/sequences and deduplicate jobs; target body index lag ≤5 seconds normally.
- [ ] Query owned/shared live content with current ACL checks before snippets, counts, and pagination are exposed.
- [ ] Include notes, database/row titles, and row bodies; omit arbitrary property-value search in V1.
- [ ] Return safe snippets/breadcrumbs and implement protected full reindex tooling.

**Acceptance:** Search remains permission-safe with a deliberately stale index. Out-of-order projection jobs do not overwrite newer data. Index rebuild is repeatable and meets fixture-scale latency targets.

### BE-21 — Page snapshots, exports, and database CSV

**Status:** TODO  
**PRD:** UTIL-02; T16/T20  
**Depends on:** BE-05/06/11–BE-13, BE-18/19  
**Frontend consumers:** FE-20

- [ ] Export coherent authorized page bodies as Markdown or versioned Renote JSON with generation/sequence/schema metadata.
- [ ] Represent unsupported Markdown custom blocks with documented fallbacks, not silently dropped data.
- [ ] Query all matching authorized database rows for CSV, respecting effective filter/sort and 10,000-row bound.
- [ ] Escape CSV and neutralize spreadsheet formula-injection prefixes.
- [ ] Implement bounded sync output or tracked jobs; reauthorize operation results/downloads and handle revocation during work.
- [ ] Keep generated files private, expire temporary outputs, and avoid leaking public asset URLs.

**Acceptance:** Exports match a coherent saved snapshot; CSV includes all matching pages of results. A failed job never returns an error payload as a successful file. Revoked users cannot retrieve previously queued export artifacts.

### BE-22 — Note duplication, purge, and reconciliation

**Status:** TODO  
**PRD:** PAGE-01/03; T20  
**Depends on:** BE-09/10/12/19/21

- [ ] Duplicate one note body and page-owned assets using operation IDs and coherent snapshots; do not duplicate grants, descendants, or linked databases.
- [ ] Keep incomplete copies explicitly pending/retryable and safely remap copied asset IDs.
- [ ] Implement owner permanent purge and scheduled 30-day trash/property retention cleanup with bounded batches/checkpoints.
- [ ] Tombstone purged document generations and cancel obsolete queued work so delayed jobs cannot recreate purged content.
- [ ] Reconcile page-without-body, orphan objects/assets, pending copies, quota reservations, expired tokens/payloads, and abandoned exports.
- [ ] Make cleanup respect concurrent restore/new references and documented backup expiry.

**Acceptance:** Injected failures converge after retry without duplicate notes or dangling permanent storage. Purge is idempotent; restored content is not deleted by a stale cleanup job. Delayed projections/backups cannot resurrect live purged state.

### BE-23 — Backups, recovery tooling, metrics, and runbooks

**Status:** TODO  
**PRD:** T21; section 12.3  
**Depends on:** BE-06/12/19/22; platform environment support

- [ ] Implement dirty-document R2 backups at least every 15 minutes, checksums, immutable snapshot keys, and manifests.
- [ ] Schedule daily D1 export and document actual Time Travel availability/retention for the selected plan.
- [ ] Apply initial 30-day backup retention and private backup access; keep active upload retention separate.
- [ ] Provide repeatable restore/reconciliation tooling across metadata, bodies, and assets without claiming atomic cross-service snapshots.
- [ ] Restore with sessions invalidated and grants fail-closed until newer security events are reconciled.
- [ ] Provide request/save latency, failures, socket count, queue age/retries, email outcomes, index lag, storage, and backup freshness metrics.
- [ ] Write deploy/migration rollback, DLQ replay, incident, secret rotation, retention, and recovery runbooks.
- [ ] Exercise a service-level staging restore; hand scripts/evidence to INT-13 for the independent full recovery drill.

**Acceptance:** Tooling meets RPO 0 for acknowledged normal restarts, disaster document RPO ≤15 minutes, D1 independent-export RPO ≤24 hours, and target RTO ≤4 hours at launch scale. Backup expiry, restore checksums, and access isolation are demonstrable.

### BE-24 — Service verification and backend handoff

**Status:** TODO  
**PRD:** T22; section 18  
**Depends on:** BE-01–BE-23 service implementations and their required evidence

- [ ] Run typecheck/lint/build and relevant real-runtime service suites.
- [ ] Verify owner/editor/viewer/outsider and cross-workspace negatives on every endpoint/protocol family.
- [ ] Test conditional writes, token replay, duplicate/out-of-order jobs, missing dependencies, R2/D1 partial failures, and document restart boundaries.
- [ ] Verify redaction, rate limits, body/protocol limits, safe download headers, and trusted internal entrypoints.
- [ ] Publish endpoint examples, fixture/reset commands, schema/protocol versions, migration steps, runtime flags, and operational dependencies.
- [ ] Update `docs/backend/verification.md` with results and exact unresolved defects; link evidence to BE/T/requirement IDs.
- [ ] Hand service-ready artifacts to the integration agent; fix service defects discovered by INT tasks in their original owning modules.

**Acceptance:** Every backend P0 requirement has service-level evidence. Backend handoff does not claim frontend release readiness; that is established by the separate integration checklist. No known acknowledged-edit loss or unauthorized access defect remains.

## 5. Handoff format

```text
Task: BE-xx
Status: TODO | IN_PROGRESS | SERVICE_READY | BLOCKED | DONE
Implemented: <paths and behavior>
Contracts/migrations: <versions and rollout order>
Verification: <commands, environment, results, evidence>
Frontend consumers: <FE-xx>
Integration consumers: <INT-xx>
Blockers: <exact dependency, owner, next action>
```

## 6. Copy-ready backend agent prompt

```text
Implement the Renote V1 backend using plan.md, backend-tasks.md, and the shared
contracts coordinated with frontend-tasks.md and integration-tasks.md.

Inspect existing code and repository instructions first. Follow BE dependencies;
begin with BE-01 and the BE-02 Cloudflare feasibility gates. Use Hono/Workers,
D1/Drizzle, vetted Better Auth, SQLite-backed Durable Objects/Yjs, private R2,
Queues/Cron, and Resend. Pin versions and prove deployed compatibility.

Own the assigned backend paths. Coordinate root configuration, shared contracts,
migrations, and editor schemas with their designated owners. Implement actual
permission enforcement, revisioned writes, durable ACKs, idempotent operations,
outboxes, cleanup, and recovery. Do not treat mock/emulator results as deployed
evidence or silently replace the required infrastructure.

Build small coherent slices with service-level positive/negative tests. Update
task status, document API/protocol examples, and provide commands and evidence.
Continue independent work when blocked, recording the exact missing dependency.
Finish with the BE-24 service handoff and support integrated defect resolution.
```
