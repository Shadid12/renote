# Renote — Integration and Release Execution Tasks

**Source of truth:** [plan.md](./plan.md)  
**Implementation checklists:** [frontend-tasks.md](./frontend-tasks.md), [backend-tasks.md](./backend-tasks.md)  
**Scope:** Contract coordination, real frontend/backend integration, Cloudflare environment composition, and release evidence  
**Status:** Ready to assign; all tasks initially unstarted

## 1. Assignment and boundaries

Make the independently developed frontend and backend work as one production-capable application. Establish shared contracts early, integrate vertical slices as their services become ready, and verify the PRD's critical journeys against real Cloudflare infrastructure.

The integration agent owns composition and cross-system verification. Feature implementation remains with its FE/BE owner. Integration fixes may touch feature code only with coordinated ownership; do not create duplicate auth clients, permission logic, schema definitions, or provider implementations.

### Status labels

- `TODO`, `IN_PROGRESS`, `BLOCKED`, or `DONE`.
- For partial completion, list which services/scenarios passed and which remain blocked.
- `DONE` requires the listed real integration evidence. Mock-only browser tests do not satisfy staging acceptance.

### Shared ownership

The integration lead coordinates:

- Root manifests/lockfile and shared dependency compatibility.
- `packages/contracts` and `docs/contracts` approvals.
- Root CI and Cloudflare deployment/binding configuration.
- Shared fixture identities and reset tooling.
- `tests/e2e`, assigned cross-system tests, and load orchestration.
- `docs/integration`, release evidence, and final readiness status.

The backend migration owner authors/integrates D1 migrations. The editor owner coordinates `packages/editor-schema`. Platform/backend owners supply backup and incident tooling; integration exercises it independently.

## 2. Dependency and completion rules

1. Start INT-01/02 immediately with foundation work; integration is not postponed until every feature is built.
2. INT-02 contracts are finalized incrementally after BE-02 spike decisions. Provisional mocks may unblock UI work but are not production contracts.
3. INT-03 uses the BE-01 skeleton and can establish staging before full APIs exist.
4. INT-04–INT-10 consume implemented services and `UI_READY` frontend tasks; their passing evidence lets those feature owners finish `DONE` acceptance.
5. INT-11–INT-14 consolidate cross-system security, resilience, recovery, and performance evidence. Do not wait for FE-24 to begin them.
6. INT-15 is the final release decision after FE-22/23, BE-24, and previous integration evidence. FE-24 and INT-15 share final release evidence rather than cyclically waiting on each other's checkbox.
7. A failing acceptance case is routed to its FE/BE owner, fixed in the owning module, and rerun with the relevant regression checks.
8. Record PRD requirement IDs, commit/build identifiers, environment, fixtures, timestamps, commands, and results. Do not claim a test passed if infrastructure or credentials prevented it.

## 3. Execution sequence

- **Preparation:** INT-01 → INT-02 → INT-03, with provisional contracts and staging scaffolding developed together.
- **Private notes:** INT-04 → INT-05 → INT-06.
- **Shared/structured work:** INT-07; INT-08; INT-09; then INT-10 when search/export services are ready.
- **Cross-system assurance:** INT-11/12/13/14 as their prerequisites become available.
- **Release:** INT-15.

Each slice states its FE/BE dependencies. A single agent can follow this sequence; multiple assigned lanes must coordinate shared test fixtures and staging mutations.

## 4. Detailed tasks

### INT-01 — Establish integration ownership and repository baseline

**Status:** TODO  
**PRD:** T01/T03; section 15  
**Dependencies:** Existing documents and repository inspection; coordinates FE-01/BE-01

- [ ] Inspect repository instructions, active branches/worktrees, and existing user/agent changes.
- [ ] Assign ownership of root configuration, migrations, contracts, editor schema, deployment config, and shared test paths.
- [ ] Agree package layout, package names, route composition, and environment naming across FE-01/BE-01.
- [ ] Align React/Tiptap/Yjs/shared schema dependencies and avoid duplicate incompatible Yjs instances in the browser dependency graph.
- [ ] Establish common install/typecheck/lint/build/test commands and merge expectations.
- [ ] Create `docs/integration/status.md` with feature readiness, current owners, and blockers.

**Acceptance:** Frontend/backend scaffolds coexist and build from the same lockfile. There is a single owner for each shared artifact, and no agent assumes it can independently redefine contracts or bindings.

### INT-02 — Align contracts, fixtures, and protocol behavior

**Status:** TODO  
**PRD:** T02/T03; section 11  
**Dependencies:** INT-01, FE-02, BE-03; final choices incorporate BE-02

- [ ] Review all frontend integration questions against actual backend DTOs and routes.
- [ ] Freeze response/error envelopes, capabilities, revision conflicts, cursor/query semantics, idempotency, and async operations.
- [ ] Freeze document schema/version handshake, initial sync readiness, durable ACK correlation, and access/session control messages.
- [ ] Align auth-library methods/callbacks with browser forms; application API envelope assumptions must not leak into auth responses.
- [ ] Share fixtures for identities, roles, inheritance, row pages, inaccessible targets, invalid links, limits, and operations.
- [ ] Validate fixtures against shared schemas and compare representative mocked responses with real service responses.
- [ ] Record exact reorder, restore, invitation listing, property-option deletion, and view mutation contracts.
- [ ] Define safe compatibility handling for old clients/server rollout and document contract change review.

**Acceptance:** FE/BE consume one approved contract set. Realistic examples cover conflicts/errors as well as success. Production feature integration is blocked explicitly if its contract is still provisional.

### INT-03 — Compose local development, CI, and isolated staging

**Status:** TODO  
**PRD:** T01/T21  
**Dependencies:** INT-01; accepted route/binding subset of INT-02; FE-01/BE-01

- [ ] Configure frontend assets/API routing, Worker bindings, collaboration namespace, jobs, D1, private R2, Queues/DLQ, and scheduled handlers.
- [ ] Keep local/staging/production data, auth secrets, callback origins, senders, and buckets isolated.
- [ ] Verify Worker-first routing for API/collaboration/protected files and SPA fallback only for appropriate client routes.
- [ ] Configure CI frozen-lockfile installation, typecheck/lint/build, service tests, and browser suites; coordinate migration checks with the data owner.
- [ ] Provide nonproduction seed/reset commands and test accounts without a public reset endpoint.
- [ ] Configure staged auth/email delivery using approved recipients and verified sender setup.
- [ ] Verify same-origin cookie handling, socket upgrades, deep links, TLS, and restrictive private-response caching.
- [ ] Document required credentials and deployment commands; record missing external access as a blocker.

**Acceptance:** A mock-disabled frontend talks to the staging Worker with actual bindings. Reloading `/app/pages/:id` serves the SPA while `/api/*` failures remain API responses, never HTML fallback. Staging cannot accidentally mutate production resources.

### INT-04 — Account, email, settings, and session vertical slice

**Status:** TODO  
**PRD:** AUTH-01–03; J1 account setup/J5  
**Dependencies:** INT-02/03; FE-04/05/21; BE-07/08; provisioning services as required

- [ ] Register, receive a real Resend verification email, verify, log in, and observe one provisioned workspace/welcome page.
- [ ] Repeat callbacks/retries and test existing-email/unknown-email generic responses.
- [ ] Verify expired/invalid verification and reset links, resend cooldown, incorrect password, and rate-limit UX.
- [ ] Reset password, reject replay, invalidate prior sessions, and log in with the new credential.
- [ ] Change display name/theme/password and verify persisted state and expected session revocation.
- [ ] Exercise account switching and cross-tab logout; inspect caches/provider cleanup for old identity data.
- [ ] Verify queued/provider-accepted/delivered distinctions and safe email failure behavior.

**Acceptance:** J5 and account onboarding work without auth mocks or manual DB edits. Credentials/tokens are absent from browser/server logs. Session behavior matches the PRD across HTTP and, when available, active document connections.

### INT-05 — Page hierarchy and lifecycle vertical slice

**Status:** TODO  
**PRD:** PAGE-01–03; J2  
**Dependencies:** INT-04; FE-06/07; BE-05/09/10; duplication completion uses BE-19/22

- [ ] Create notes/databases/allowed children and inspect incremental sidebar fetches and safe breadcrumbs.
- [ ] Rename/icon-update with revision conflicts; confirm tree, favorites, and recents stay consistent.
- [ ] Exercise reorder/move using pointer and keyboard UI, stale previews, depth limits, and cross-workspace rejection.
- [ ] Race moves that could form cycles and confirm the server rejects unsafe results.
- [ ] Trash/restore a subtree with independently trashed descendants and a missing original parent.
- [ ] Verify grants resume only as documented on restore and deleted ancestors hide guest content.
- [ ] Verify single-note duplication, incomplete asset-copy recovery, and authorized permanent purge once services are ready.

**Acceptance:** J2 passes against real services; hierarchy changes never produce orphans/cycles or hidden title leaks. Pending duplicate/restore operations are represented accurately in the frontend.

### INT-06 — Collaborative editing and durable-save vertical slice

**Status:** TODO  
**PRD:** EDIT/STABLE; J1 editing/J6; T11–T13  
**Dependencies:** INT-04/05; FE-08–FE-11; BE-11–BE-13

- [ ] Open the same page in independent browser contexts and edit supported text, lists, simple tables, and blocks concurrently.
- [ ] Verify shared schema, stable node identities, selection behavior, local undo/redo, and presence cleanup.
- [ ] Delay durable ACKs while allowing sync/broadcast; confirm “Saved” is not displayed prematurely.
- [ ] Edit title and body concurrently and confirm the combined status waits for both authoritative writes.
- [ ] Disconnect/reconnect, force object restart/hibernation, and replay operations; verify convergence and no duplicated initialization.
- [ ] Exercise malformed payloads, unsupported schema, large/chunked synchronization, and viewer mutation-bearing sync replies.
- [ ] Revoke access while pending changes exist and verify local recovery export without unauthorized resubmission.
- [ ] Test rapid route changes, mounting/unmounting, and account change for leaked providers/listeners.

**Acceptance:** Acknowledged edits survive restarts and converged content matches across clients. UI save states reflect durable persistence. Unsupported clients cannot strip unknown nodes or corrupt the document.

### INT-07 — Sharing, invitation, and guest experience

**Status:** TODO  
**PRD:** SHARE-01–03; J4  
**Dependencies:** INT-04–INT-06; FE-12/13; BE-14/15

- [ ] Invite both an existing user and a new user using real email and explicit acceptance.
- [ ] Test signed-out, unverified, wrong-account, expired, revoked, accepted, and resent-link cases.
- [ ] Open an invitation with a GET/link scanner simulation; confirm it does not accept or grant access.
- [ ] Verify role-source UI and overlapping direct/ancestor grants across changes and moves.
- [ ] Confirm guest tree/breadcrumb requests expose only accessible content.
- [ ] Downgrade an editor to viewer, then remove all effective access; measure HTTP and active socket outcomes.
- [ ] Verify row pages inherit database access and cannot be independently shared.
- [ ] Confirm copying a page link does not grant public access.

**Acceptance:** J4 passes for both account paths. Revocation is reflected within five seconds on live connections, while new requests use current authority. The UI accurately explains access that remains through another grant.

### INT-08 — Private files and cross-page references

**Status:** TODO  
**PRD:** FILE-01; EDIT reference behavior  
**Dependencies:** INT-06/07; FE-14; BE-19; linked-reference checks complete with FE-18

- [ ] Upload supported images and general files through reservation/upload/finalize; verify progress, persistence, and safe download behavior.
- [ ] Interrupt/cancel/retry uploads, lose finalize responses, and repeat finalization to test idempotency.
- [ ] Exercise file-size/quota boundaries and concurrent reservations.
- [ ] Copy an asset URL to another account and revoke original access; confirm fetches fail without public R2 bypass.
- [ ] Verify HTML/SVG/download headers, unsafe filenames, and rejected content types.
- [ ] Remove a block reference, duplicate a note, and verify asset ownership/reference semantics remain correct.
- [ ] Check inaccessible internal page/database/asset references display neutral placeholders without embedded private title/data leakage.

**Acceptance:** Uploaded content persists once, quota accounting is consistent, and orphan cleanup works. Source-page access does not grant access to independently protected target resources.

### INT-09 — Structured database and row-page vertical slice

**Status:** TODO  
**PRD:** DB-01–03; J3  
**Dependencies:** INT-05–INT-07; FE-15–FE-18; BE-16–BE-18

- [ ] Create a database and exercise all typed cells, null/zero/false distinctions, date-only values, and status/option IDs.
- [ ] Create/delete/restore/reorder rows, open row bodies, and compare title/property values between grid and full page.
- [ ] Configure properties/options, deletion/restoration, protected title/system fields, and schema conflicts.
- [ ] Edit separate cells and the same cell from different contexts; confirm only same-cell conflicts require resolution.
- [ ] Poll remote updates without overwriting a focused local draft; measure propagation within five seconds under normal reference load.
- [ ] Create saved views and viewer-local filters/sorts; verify full-dataset server query semantics and cursor resets.
- [ ] Test a 10,000-row fixture with increased workspace quota as permitted by the PRD; verify pagination and virtualization.
- [ ] Embed a linked view in an independently shared page and test target authorization separately.

**Acceptance:** J3 passes, including collaborative row bodies and linked views. Filters/hidden columns are never presented as security boundaries. Restored properties/rows retain expected values and permissions.

### INT-10 — Search, exports, and operation tracking

**Status:** TODO  
**PRD:** UTIL-01/02; T19/T20  
**Dependencies:** INT-06–INT-09; FE-19/20; BE-20–BE-22

- [ ] Search authorized note/database/row titles and bodies; measure normal indexing delay.
- [ ] Deliver projections out of order and search with deliberately stale index entries after revoke/trash.
- [ ] Verify search counts/snippets/breadcrumbs and cache invalidation reveal no inaccessible metadata.
- [ ] Export Markdown/JSON from a coherent saved snapshot and distinguish pending local recovery data in the UI.
- [ ] Export filtered/sorted CSV across all matching rows, including pagination boundaries and formula-injection fixtures.
- [ ] Verify async operation polling, cancellation where supported, idempotent retry, expiry, and authorized result downloads.
- [ ] Revoke access mid-operation and inspect generated artifact access and cleanup.

**Acceptance:** Stale projections cannot bypass current ACLs. Exports have correct scope/content and limits; failures are not downloaded as success files. Operation IDs and cached results do not bypass later revocation.

### INT-11 — Cross-surface authorization and privacy verification

**Status:** TODO  
**PRD:** Sections 9/12/18.2  
**Dependencies:** Relevant INT-04–INT-10 slices available; completes after all are integrated

- [ ] Exercise owner/editor/viewer/outsider via direct HTTP requests, not only disabled UI buttons.
- [ ] Guess/substitute page, database, row, property, option, view, asset, invitation, operation, and export IDs across workspaces.
- [ ] Submit forbidden ownership/workspace fields, invalid nested references, and mutation-bearing viewer socket messages.
- [ ] Test ancestor deletion, subtree moves, overlapping grants, and session expiry on idle/reawakened sockets.
- [ ] Test invalid Origin/CSRF, malicious links/paste, unsafe download content, webhook forgery/replay, and request/protocol limits.
- [ ] Inspect server/browser logs, traces, analytics, cache keys, URLs, and telemetry for credentials/tokens/content leaks.
- [ ] Verify private cache headers and no public artifact/bucket fallback; verify internal service entrypoints reject untrusted callers.
- [ ] Record defects with exact actor/resource/action and expected authority; assign fixes to the permission/service owner.

**Acceptance:** No known cross-user read/write, session bypass, executable upload/paste, or sensitive-token logging defect remains. Cases are repeatable and linked to owning implementation tests.

### INT-12 — Failure injection and consistency verification

**Status:** TODO  
**PRD:** Sections 9/18; J6  
**Dependencies:** INT-06–INT-10; backend fault hooks restricted to test environments

- [ ] Inject failure before/after D1 commit, outbox dispatch, queue acknowledgement, R2 upload/finalize, and Resend acceptance.
- [ ] Duplicate/reorder queue events and requests; verify operation-key payload mismatches fail safely.
- [ ] Crash objects before/after persistence, ACK, checkpoint, and log truncation; verify acknowledged data survives.
- [ ] Simulate authority lookup failure and delayed invalidation; verify fail-closed behavior and revocation bounds.
- [ ] Exercise partial page provisioning, duplicate-note asset copy, export completion, and stale cleanup after restore.
- [ ] Purge a document and deliver old projection/backup/update jobs; ensure tombstones prevent resurrection.
- [ ] Verify visible pending/retry/recovery states correspond to authoritative operation state.
- [ ] Remove faults and run reconciliation; confirm convergence and bounded orphan storage/queue backlog.

**Acceptance:** Recoverable interruptions converge without duplicate side effects or false success. All acknowledged body edits remain durable; rejected/unsaved edits remain clearly distinguished. Repair tools are safe to rerun.

### INT-13 — Migration, deployment compatibility, and disaster recovery drill

**Status:** TODO  
**PRD:** T21; section 12.3  
**Dependencies:** INT-03/06/08/12; BE-22/23 tooling; migration/platform owners

- [ ] Apply migrations to empty and populated staging datasets; exercise upgrade order and failed migration recovery.
- [ ] Run old browser tabs against a compatible new deployment; safely block incompatible schema/protocol clients before editing.
- [ ] Verify frontend asset-version behavior, Worker/DO rollout, reconnect, and code rollback limitations after data migration.
- [ ] Produce D1 restore references/exports and document/asset backup manifests with checksums.
- [ ] Restore into an isolated recovery environment, measuring achieved RPO/RTO and documenting any data skew across services.
- [ ] Validate bodies, rows, attachments, schema versions, and search rebuild after recovery.
- [ ] Invalidate restored sessions and keep grants fail-closed until security history is reconciled; verify revoked users do not regain access.
- [ ] Verify retention expiry, DLQ replay, backup freshness alerts, and operational ownership.

**Acceptance:** The drill demonstrates the PRD's launch-scale recovery objectives and records actual timings/loss windows. Recovery is not claimed atomic across D1/DO/R2. Runbooks can be executed by someone other than their author.

### INT-14 — Performance, cost, accessibility, and browser validation

**Status:** TODO  
**PRD:** Sections 3.4/6/13; T22  
**Dependencies:** INT-04–INT-10; FE-23; backend metrics from BE-23

- [ ] Run the reference 100-active-user and 20-editors-per-document load scenarios, plus large-page/10,000-row fixtures.
- [ ] Measure p95 durable ACK ≤1 second, nearby-client remote visibility ≤500 ms, metadata API ≤400 ms, and search/table query ≤800 ms under defined reference conditions.
- [ ] Measure p75 first usable page ≤2.5 seconds using the stated browser/network profile; record sample sizes and test method.
- [ ] Repeat relevant checks from at least two regions and report placement/network differences rather than mixing them into unsupported global claims.
- [ ] Measure database propagation, index lag, authorization fan-out cost, hash CPU, queue lag, and storage growth.
- [ ] Estimate cost from observed Workers/DO/D1/R2/Queues/Resend usage; configure account-budget alerts with the deployment owner.
- [ ] Exercise keyboard/screen-reader flows, focus, mobile layouts, themes, IME, and Chromium/Firefox/WebKit smoke coverage.
- [ ] Record target misses as defects or explicit product-approved scope/target decisions; do not silently lower the PRD targets.

**Acceptance:** Evidence includes load shape, data size, regions, versions, timings, error rates, and cost assumptions. Core accessibility/browser flows pass; unresolved launch-target misses remain visible blockers.

### INT-15 — Release candidate, production smoke, and final handoff

**Status:** TODO  
**PRD:** T22; section 18.4  
**Dependencies:** INT-01–INT-14, BE-24, FE-22/23; coordinates final FE-24 evidence

- [ ] Trace every P0 requirement to completed FE/BE tasks and integrated evidence.
- [ ] Run J1–J6 against the mock-disabled release candidate with real services.
- [ ] Verify final resource isolation, secrets, sender/domain configuration, headers, private storage, alarms, and backup freshness.
- [ ] Confirm no development fixtures/reset endpoints/mock service workers/debug controls ship to production.
- [ ] Confirm schema/protocol/dependency versions, migration/deployment order, rollback plan, and credential ownership.
- [ ] Resolve release-blocking defects; document P1 follow-ups without reclassifying unfinished P0 work as done.
- [ ] Coordinate the approved production deployment and minimally invasive smoke checks with controlled accounts/content.
- [ ] Observe errors/save latency/queue/email/storage metrics and exercise rollback criteria if smoke fails.
- [ ] Publish `docs/integration/release.md`, updating readiness, commit IDs, evidence, incident/support owners, and known limitations.
- [ ] Complete FE-24 shared release handoff and report explicit production readiness or exact remaining blockers.

**Acceptance:** All PRD launch criteria have evidence. The deployed product supports authentication, notes, databases, sharing, and reliable collaborative saving with recovery procedures in place. Production completion is not claimed if credentials, domain setup, infrastructure access, or a release gate remain blocked.

## 5. Required evidence artifacts

- `docs/integration/status.md`: readiness by slice, owner, dependency, and blocking defect.
- `docs/integration/contracts.md`: approved contract versions and changes, linking to canonical `docs/contracts` rather than duplicating definitions.
- `docs/integration/verification.md`: reproducible commands, fixture identities without credentials, environments, build IDs, and scenario results.
- `docs/integration/performance.md`: load profiles, timings, regional differences, errors, and measured cost assumptions.
- `docs/integration/recovery.md`: independent restore/deployment drill evidence and measured RPO/RTO.
- `docs/integration/release.md`: final checklist, deployment references, readiness, residual issues, and ownership.

These files are implementation deliverables to create during execution; this task list does not imply they or their evidence already exist.

## 6. Issue and handoff format

```text
Task/scenario: INT-xx / <requirement or journey>
Status: TODO | IN_PROGRESS | BLOCKED | DONE
Build/environment: <commit, versions, staging URL/resource scope>
Dependencies: <FE/BE IDs and readiness>
Steps: <reproducible commands/browser actions>
Expected / actual: <observable outcomes>
Evidence: <test result, redacted logs, timing, screenshot reference>
Owner/fix: <module and assigned FE/BE task>
Rerun: <result after fix>
```

## 7. Copy-ready integration agent prompt

```text
Integrate and verify Renote using plan.md, frontend-tasks.md, backend-tasks.md,
and integration-tasks.md. Inspect repository instructions and existing work.

Begin with INT-01 ownership and INT-02 contract alignment while frontend/backend
foundation work proceeds. Compose isolated local/staging Cloudflare environments
in INT-03, then integrate real vertical slices as dependencies become ready.

Coordinate shared configuration, contracts, schemas, fixtures, and migrations
with their named owners. Do not create competing feature implementations. Route
defects to the owning FE/BE task and verify fixes with reproducible evidence.

Use real cookie authentication, Resend delivery, D1/R2/Queues, and Durable Object
collaboration for staging acceptance. Development mocks may support isolated UI
work but never count as passing integrated persistence, auth, or email delivery.

Verify J1–J6, permissions across every access surface, durable ACKs, concurrency,
failure recovery, deployment compatibility, backups, performance, accessibility,
and browser behavior. Keep status/evidence current and state exact blockers when
infrastructure access or a dependency is missing. Complete INT-15 and the shared
FE-24 release handoff only after their actual checks pass.
```
