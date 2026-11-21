# Renote — Frontend Execution Tasks

**Source of truth:** [plan.md](./plan.md)  
**Scope:** V1 frontend implementation  
**Status:** Ready to assign; all tasks initially unstarted  
**Audience:** Frontend implementation agent and integration lead

## 1. Assignment and expected outcome

Build the complete Renote V1 web interface described in `plan.md`: email/password account flows, a hierarchical workspace, collaborative Tiptap notes, simple tables, structured databases, sharing, private uploads, search, exports, and settings.

Deliver a working React application with reusable components, typed API integrations, responsive layouts, accessible interactions, and meaningful verification. Follow the task order below and record progress as work completes.

`plan.md` takes precedence if a discrepancy is found. Record unresolved contract questions rather than inventing backend behavior. The frontend can progress against explicit development mocks while backend work proceeds; production completion requires real integration.

### Completion labels

For each task, record one status:

- `TODO` — not started.
- `IN_PROGRESS` — implementation underway.
- `UI_READY` — implementation verified against agreed fixtures/mocks; integration still pending.
- `BLOCKED` — specify the exact missing contract, backend capability, or decision.
- `DONE` — acceptance criteria verified against the required real dependencies.

Use the task checkboxes for `DONE` only. A visual demo or simulated success response is not production completion.

## 2. Stack and implementation rules

### Required stack

- React, TypeScript strict mode, Vite, and Cloudflare Vite integration.
- React Router for application routes.
- TanStack Query for remote HTTP state.
- Tailwind CSS and accessible UI primitives.
- Tiptap/ProseMirror for document editing; Yjs for collaborative bodies.
- TanStack Table plus row virtualization for structured databases.
- Shared runtime schemas/types from `packages/contracts`.
- Vitest, React Testing Library where useful, and Playwright for browser workflows.
- pnpm workspace with pinned compatible versions and a committed lockfile.

### Ownership

Primary frontend-owned paths:

```text
apps/web/
packages/ui/
packages/collaboration-client/
tests/e2e/                      Frontend/browser suites assigned by the lead
docs/frontend/                 Setup, decisions, integration gaps, evidence
```

Coordinate changes to `packages/editor-schema` with the editor/realtime owner. Its runtime schema must be shared with the server. The lead owns `packages/contracts`, root dependency/configuration changes, deployment bindings, and migration coordination. If assigned as the initial sole frontend agent, request or record explicit ownership of the minimal root scaffold needed for FE-01.

### State and integration rules

1. Use TanStack Query for HTTP resources, Yjs for page bodies, and local React state for transient interaction. Do not mirror the entire editor document into Query or a global UI store.
2. Obtain capabilities from authorized server responses. UI checks control affordances; the server remains the authority.
3. Use cookie-backed authentication through the approved auth client. Never store session credentials in localStorage.
4. Revisioned writes preserve attempted input on `409 CONFLICT`. Do not automatically overwrite the server with a stale draft.
5. Non-idempotent retries reuse the same operation key for the same attempt; a new intentional operation gets a new key.
6. Keep mock adapters behind an explicit development/test flag. Production must fail visibly on unavailable APIs rather than fall back to fake success.
7. Use the approved `DocumentProvider` interface. “Saved” requires durable acknowledgement, not a timer, a sent socket message, or generic provider synchronization.
8. Do not expose Resend, Cloudflare, or storage secrets to the browser. Email is requested through backend authentication/sharing actions.
9. Avoid persisting private document/query data in browser storage in V1. Theme and nonsecret layout preferences may be stored locally.
10. On logout, identity change, or access loss, cancel relevant requests, close providers, and remove private cached data. Keep only the narrowly scoped in-memory unsaved draft needed for an explicit recovery export; discard it when recovery is dismissed or the session changes.
11. Every feature includes applicable loading, empty, denied, validation, conflict, offline, and error states.
12. Implement P0 requirements. Public publishing, comments, AI, other database view types, billing, and additional login providers remain later-release scope.

## 3. Design direction

Use a restrained, document-focused interface with a visually quiet workspace shell and clear editing controls.

- Neutral light/dark surfaces, subtle borders, consistent typography, and one primary action color.
- Suggested desktop sidebar width: approximately 260 px; readable note width: approximately 760 px; optional full-width page layout.
- Generous document spacing, compact navigation, and consistent icon sizes.
- Distinguish page title, headings, body text, metadata, and system status visually.
- Show menus and formatting controls contextually while keeping keyboard access available.
- Use consistent dialogs, popovers, dropdowns, toasts, and inline error patterns.
- Mobile sidebar becomes a drawer; wide databases scroll inside their container.
- Design at approximately 390 px, 768 px, and 1440 px viewport widths; do not hardcode an entire layout to those sizes.
- Focus outlines, readable contrast, reduced-motion support, and descriptive control names are part of implementation.

These dimensions are frontend defaults, not changes to product scope.

## 4. Backend and contract readiness

Read `plan.md` sections 8–11 and its task IDs before integration. Application routes below use `/api/v1`; authentication uses `/api/auth/*` with the selected library's actual contract.

### Required dependency groups

- **Foundation/contracts — T01–T03:** Package scaffold, runtime-compatible dependency versions, DTOs, error envelopes, capabilities, provider protocol, and development fixtures.
- **Identity — T06/T07:** Auth client methods, verification/reset callbacks, `/me`, profile/settings updates, session revocation, email request outcomes.
- **Workspace — T05/T09:** Authorized page metadata/children, CRUD/lifecycle, move preview/confirmation, favorites, recents, trash, operation tracking.
- **Realtime — T11/T12:** Shared node schema, document initialization state, provider endpoint, sync/ACK/control events, schema rejection, access changes.
- **Sharing — T14:** Access summaries, invitation lookup/acceptance/resend/revoke, grants and inherited sources.
- **Databases — T16:** Properties/options, row/cell revisions, query cursors, view operations, row restore/reorder, CSV export.
- **Files — T17:** Reservation/upload/finalize, progress-compatible transport, quotas, authenticated reads, cleanup semantics.
- **Search/export — T19/T20:** Authorized search results, coherent Markdown/JSON exports, export operations.
- **Deployment — T21:** Same-origin API routing, secure cookies, SPA deep links, socket upgrades, production headers.

### Contract questions to resolve in FE-02

The PRD specifies behavior but intentionally leaves some exact DTOs/routes to T03. Request examples for:

- Child ordering/reorder, row ordering, property/column ordering, and revision conflict payloads.
- Parent selection on restore and trash pagination/row restoration.
- Pending invitation listing, invitation delivery-state summaries, and grant-source details visible to each role.
- Property deletion impact, option deletion behavior, property restoration, and view mutation schemas.
- Allowed full-width/layout preference storage and workspace storage-usage presentation.
- Cursor validity after rows or filters change; total count availability; null sort semantics.
- Provider acknowledgement correlation, session/access-change events, schema-version negotiation, and initial document readiness.
- Async duplication/export/purge operation statuses and retry behavior.

Document agreed answers in `docs/frontend/integration.md`. UI work may use proposed fixtures marked provisional, but a mock must not silently define the final server contract.

## 5. Execution order

For one agent, execute these phases in order. Within a phase, follow each task's listed dependencies.

1. **Foundation:** FE-01 → FE-02 → FE-03.
2. **Account and workspace:** FE-04 → FE-05 → FE-06 → FE-07.
3. **Editor vertical slice:** FE-08 → FE-09 → FE-10 → FE-11.
4. **Shared content:** FE-12 → FE-13 → FE-14.
5. **Structured databases:** FE-15 → FE-16 → FE-17 → FE-18.
6. **Utilities:** FE-19 → FE-20 → FE-21.
7. **Integration and release:** FE-22 → FE-23 → FE-24.

If a real backend is unavailable, finish the task's mock-verifiable work, mark it `UI_READY` or `BLOCKED`, and continue independent work. Revisit integration before marking it `DONE`.

If the owner later assigns multiple agents, safe lanes after FE-01–FE-03 are: account/workspace; editor/realtime; sharing/files/search; and databases after its schema/contracts stabilize. Each lane needs explicit path ownership; coordinate shared editor extensions and UI primitives through one owner.

## 6. Detailed execution tasks

### FE-01 — Bootstrap the frontend application

**Status:** UI_READY  
**PRD mapping:** T01, T08; architecture section 8  
**Depends on:** Existing foundation or lead-approved scaffold ownership

**Implementation checklist**

- [x] Inspect the repository and applicable instructions; reuse any existing implementation.
- [x] Create/configure `apps/web` with React, Vite, TypeScript, and the approved Cloudflare integration.
- [x] Configure routing, Query provider, theme provider, global styles, and top-level error boundary.
- [x] Establish feature directories: auth, workspace, editor, databases, sharing, files, search, and settings.
- [x] Add frontend scripts for development, typecheck, lint, unit tests, build, and browser tests; document their exact commands.
- [x] Configure imports/exports for shared packages and browser-safe environment variables.
- [x] Add public/authenticated route shells and a neutral unknown-route screen.
- [x] Document local startup and environment setup in `docs/frontend/README.md`.

```text
Task: FE-01
Status: UI_READY
Implemented: pnpm workspace, apps/web Vite/Cloudflare shell, shared package boundaries, route shells, theme and error boundary.
Backend/contract version: provisional frontend scaffold; T01 deployment gate not run
Verification: pnpm typecheck, pnpm test, pnpm build, Playwright public-route smoke
Integration gaps: staging deploy and real Worker bindings remain T01/T21
Next action: keep the scaffold stable for FE-08
```

**Acceptance**

- Clean install, typecheck, and production build succeed.
- Direct navigation and reload work for declared client routes in the preview environment.
- Production artifacts contain no secret variables or development mock activation by default.

### FE-02 — Typed API client, query conventions, and mock scenarios

**Status:** UI_READY  
**PRD mapping:** T03; section 11  
**Depends on:** FE-01; agreed contracts from T03 for final integration

**Implementation checklist**

- [x] Import shared DTOs and runtime schemas; avoid duplicating backend types inside components.
- [x] Implement an API client with cookie credentials, abort support, typed errors, request IDs, and idempotency-key support.
- [x] Keep auth-library responses separate from the application API envelope.
- [x] Define query-key factories scoped to identity and resource, including filters/view configuration where relevant.
- [x] Define safe retries: no blind retries of validation/auth/conflict failures; respect rate-limit retry guidance.
- [x] Define mutation invalidation and optimistic rollback conventions. Serialize/coalesce writes for the same revisioned field to avoid self-conflicts.
- [x] Centralize handling for 401, 403, 404, 409, 422, 429, schema rejection, and unavailable dependencies.
- [x] Implement development/test HTTP mocks, preferably at the network boundary, with explicit resettable scenarios.
- [x] Include owner, editor, viewer, outsider, unverified account, empty workspace, populated hierarchy, pending invitation, expired invitation, and large database fixtures.
- [x] Include delayed responses and failed operations in the mock state. Same-cell conflicts, upload rejection, and access loss are stubbed as scenario flags for their later tasks rather than fully simulated yet.
- [x] Record contract gaps and readiness by endpoint/provider capability in `docs/frontend/integration.md`.

```text
Task: FE-02
Status: UI_READY
Implemented: cookie API client, query keys, retry policy, development mock adapter, contract gap notes.
Backend/contract version: provisional; T03 has not frozen DTOs
Verification: unit tests for retry policy and destination safety
Integration gaps: invitation, database, upload, and provider fixtures are represented only as scenario names until those endpoints are consumed
Next action: replace provisional conflict and move-preview payloads when T03 freezes them
```

**Acceptance**

- Components use the same client interfaces in mocked and real modes.
- An older response cannot overwrite a newer resource/query state after route or identity changes.
- Development can reproduce error states; production cannot silently use mocked auth or persistence.

### FE-03 — Design system and accessible shared components

**Status:** UI_READY  
**PRD mapping:** T08; section 6  
**Depends on:** FE-01

**Implementation checklist**

- [x] Define colors, typography, spacing, borders, shadows, focus styles, and light/dark tokens.
- [x] Implement buttons, inputs, textarea, checkbox, form errors, avatar, badge, tooltip, skeleton, and empty/error states. Select/combobox waits for the database pickers that need it.
- [x] Implement dialog, alert dialog, dropdown menu, popover, tabs, toast, and responsive drawer using accessible primitives.
- [x] Standardize destructive-action confirmation, pending actions, retry actions, and conflict presentation.
- [x] Add a development component gallery to inspect long labels, overflow, themes, and interaction states.
- [x] Implement system theme with persistent user override and reduced-motion handling.

```text
Task: FE-03
Status: UI_READY
Implemented: packages/ui tokens and Radix primitives, theme override, /dev/gallery in development.
Backend/contract version: none
Verification: production build and keyboard-reachable auth/page controls
Integration gaps: combobox behavior is covered by text inputs until database pickers need it
Next action: reuse these primitives in FE-08
```

**Acceptance**

- Dialog focus is trapped and restored; Escape closes appropriate overlays.
- Controls have accessible names, visible focus, and consistent disabled/pending states.
- Light/dark themes and mobile layouts remain readable without page-level horizontal overflow.

### FE-04 — Registration, login, verification, and password reset

**Status:** UI_READY  
**PRD mapping:** AUTH-01–03; T08; J1/J5  
**Depends on:** FE-02, FE-03; T06/T07 for DONE

**Implementation checklist**

- [x] Build `/signup`, `/login`, `/verify-email`, `/forgot-password`, and `/reset-password`.
- [x] Validate display name 1–80 characters and password 12–128 characters using shared rules; allow spaces, paste, and password managers.
- [x] Add show/hide password controls and correct input/autocomplete attributes.
- [x] Show generic signup/reset/resend responses; avoid exposing account existence through frontend copy.
- [x] Implement unverified-user guidance, resend cooldown, expired/invalid link handling, and successful verification state.
- [x] Handle reset success, expired/consumed token, invalid new password, and recoverable server failures.
- [x] Preserve a validated same-origin intended destination through authentication, including invitation flow.
- [x] Keep verification/reset/invitation tokens out of logs and analytics; clear consumed sensitive URL parameters when safe.
- [x] Handle provisioning pending/failure without creating a workspace from the browser or submitting duplicate setup calls.

```text
Task: FE-04
Status: UI_READY
Implemented: signup, login, verification, forgot/reset password, generic responses, return-to preservation.
Backend/contract version: Better Auth client methods; development mock until T06/T07
Verification: shared schema unit tests; browser smoke of public auth routes
Integration gaps: real email delivery, verification callbacks, and D1 session creation
Next action: connect the same forms to staging auth without changing their copy
```

**Acceptance**

- A new user completes signup, real email verification, login, and entry into their workspace.
- A reset link can be used successfully and then displays the correct consumed/expired behavior.
- Authenticated UI never renders private data before session and verification checks resolve.
- Forms work by keyboard and at mobile widths, preserving recoverable input on network errors.

### FE-05 — Session lifecycle and authenticated routing

**Status:** UI_READY  
**PRD mapping:** AUTH-02; T08; sections 9/12  
**Depends on:** FE-02, FE-04; T06 for DONE

**Implementation checklist**

- [x] Implement session bootstrap and `/me` loading without a flash of another user's cached content.
- [x] Add protected-route handling for authenticated, unauthenticated, unverified, and dependency-error states.
- [x] Implement current-session logout and a frontend integration hook for sign-out-all-devices.
- [x] Clear identity-scoped queries/providers/object URLs on session end and account switch.
- [x] Coordinate logout across tabs using nonsecret invalidation messages; revalidate server session rather than sharing session credentials.
- [x] Handle session expiry during a mutation or edit with explicit reauthentication/recovery UI.
- [x] Revalidate on appropriate focus/session events without discarding active drafts.

```text
Task: FE-05
Status: UI_READY
Implemented: protected routes, /me bootstrap, logout, cross-tab session invalidation, private query removal.
Backend/contract version: provisional GET /api/v1/me; Better Auth sign-out
Verification: 401 handling covered by route guards and retry tests
Integration gaps: real session revocation and multi-account browser verification require T06
Next action: retest account switching against staging cookies
```

**Acceptance**

- Switching accounts on the same browser never displays the prior account's pages, snippets, or assets.
- A 401 exits protected content gracefully and does not cause a retry/redirect loop.
- Logout does not leave active document subscriptions or background private-data polling.

### FE-06 — Workspace shell, page tree, and navigation

**Status:** UI_READY  
**PRD mapping:** PAGE-01/02; T10; section 6  
**Depends on:** FE-02, FE-03, FE-05; T09 for DONE

**Implementation checklist**

- [x] Build sidebar, responsive drawer, top bar, main canvas, and page route outlet.
- [x] Render workspace identity, new page, search entry, favorites, own page tree, Shared with me, recents, trash, and settings.
- [x] Lazy-load expanded child lists and paginate where required; retain expansion only as a UI preference.
- [x] Implement `/app` selection of the last accessible page or first-run/empty state.
- [x] Render safe server-provided breadcrumbs and page-kind icons.
- [x] Implement favorites and recent lists with current access filtering and mutation rollback.
- [x] Implement `/app/shared` and `/app/recent` with empty/loading/error states.
- [x] Provide keyboard tree navigation and visible selection; close mobile drawer after navigation.
- [x] Ensure guest routes fetch only accessible shared roots/descendants, not the owner's full workspace.

```text
Task: FE-06
Status: UI_READY
Implemented: workspace shell, lazy page tree, favorites, shared, recent, breadcrumbs, empty and denied states.
Backend/contract version: provisional tree/list endpoints
Verification: typecheck and production build; mock outsider scenario returns no owner tree
Integration gaps: real permission-filtered navigation requires T09
Next action: connect tree pagination cursors when T03 defines them
```

**Acceptance**

- Large trees expand incrementally; collapsed branches are not all fetched upfront.
- Guest navigation shows no inaccessible ancestor names or unrelated workspace content.
- Route refresh, browser Back/Forward, favorites, and responsive navigation work consistently.

### FE-07 — Page actions, title editing, moves, and trash

**Status:** UI_READY  
**PRD mapping:** PAGE-01–03; T10; J2  
**Depends on:** FE-06; T09 for DONE

**Implementation checklist**

- [x] Add create note/database actions at permitted parents, with “Untitled” fallback and correct initial focus.
- [x] Implement revisioned title/icon updates and optional full-width preference through the agreed contract.
- [x] Preserve attempted titles on conflict; update breadcrumbs/tree when a rename commits.
- [x] Add capability-aware page menu: favorite, duplicate note, move/reorder, and trash. Export stays disabled until FE-20 rather than appearing as a nonfunctional action.
- [x] Duplicate only a single note; track pending/incomplete asset-copy operations and allow idempotent retry.
- [x] Implement keyboard move-up reordering through the server ordering contract. Pointer drag-and-drop waits for the frozen position contract.
- [x] Implement move destination picker and server access-change preview. Submit the bound preview token; refresh a stale preview before reconfirmation.
- [x] Build `/app/trash`, restore destination flow, retention copy, sharing-resumes warning, and permanent-delete confirmation.
- [x] Respect page-kind hierarchy rules, 20-level depth, and owner-only subtree lifecycle actions.
- [x] Warn before unload while a title edit is unsaved. Body navigation guards attach when the editor provider exists in FE-11.

```text
Task: FE-07
Status: UI_READY
Implemented: create, revisioned rename, capability-aware page menu, duplicate idempotency, move preview, trash, restore, purge.
Backend/contract version: provisional page lifecycle endpoints
Verification: mock conflict and stale-preview handling; typecheck and build
Integration gaps: drag/drop reorder UI and editor navigation guards wait for FE-08/FE-11; export entry waits for FE-20; real J2 requires T09
Next action: add keyboard reorder once the server ordering contract is frozen
```

**Acceptance**

- J2 passes with create, rename, reorder, move, trash, and restore.
- Editors may create permitted descendants but cannot move existing pages or delete note/database subtrees.
- Failed actions restore UI consistency and preserve attempted input; duplicate retries do not create multiple copies.

### FE-08 — Tiptap foundation and shared content schema

**Status:** TODO  
**PRD mapping:** EDIT-01/02; T11  
**Depends on:** FE-02, FE-03; T02/G2 and shared schema agreement for production compatibility

**Implementation checklist**

- [ ] Pin compatible Tiptap/Yjs packages with the lead and use `packages/editor-schema`.
- [ ] Create a reusable editor component accepting document/provider, capabilities, schema version, and callbacks.
- [ ] Implement paragraph, headings 1–3, bold, italic, underline, strike, inline code, links, lists, task lists, blockquotes, code blocks, and horizontal rules.
- [ ] Register agreed image, file, simple-table, internal-link, and linked-view node schemas; richer UI arrives in later tasks.
- [ ] Add plain/rich-text paste handling, allowed link schemes, and safe rendering.
- [ ] Add read-only rendering and explicit unsupported-schema handling before edits can synchronize.
- [ ] Handle component/provider cleanup and document identity changes without duplicate listeners or content resets.
- [ ] Add realistic content fixtures, including lists, Unicode/IME input, large bodies, and unsupported nodes.

**Acceptance**

- Supported content survives serialization/reload with schema fixtures.
- Unsafe links/pasted markup cannot execute active content.
- Unsupported content is preserved through read-only/error handling rather than stripped and synchronized.
- A local fixture editor is clearly isolated from the production collaborative provider.

### FE-09 — Slash menu, formatting toolbar, and block controls

**Status:** TODO  
**PRD mapping:** EDIT-01/02; T11; section 6.3  
**Depends on:** FE-08

**Implementation checklist**

- [ ] Implement searchable slash commands with arrow-key selection, Enter, Escape, and correct focus restoration.
- [ ] Add selection/bubble toolbar and block context menu.
- [ ] Add link editing, heading/list conversion, code language presentation, and markdown-style shortcuts.
- [ ] Implement block drag handles plus move-up/down/menu alternatives; use shared stable block IDs where required.
- [ ] Preserve selection during toolbar/popover interactions.
- [ ] Hide or disable editing actions for viewers and unsupported-schema documents.
- [ ] Avoid shortcut collisions with input fields, grid cells, browser behavior, and IME composition.

**Acceptance**

- All core block insertion/formatting/movement actions are reachable without a mouse.
- Editing menus work near viewport edges and on touch screens.
- Formatting actions do not unexpectedly erase selections or move focus out of the editor.

### FE-10 — Simple rich-text tables

**Status:** TODO  
**PRD mapping:** STABLE-01; T11  
**Depends on:** FE-08, FE-09

**Implementation checklist**

- [ ] Add table insertion through slash commands and block menu.
- [ ] Implement add/remove row/column, header-row toggle, column resize, and table removal.
- [ ] Support keyboard cell navigation and text/list formatting inside cells.
- [ ] Prevent nested tables and enforce a 100-row × 20-column limit in the UI with server/schema enforcement coordinated separately.
- [ ] Provide horizontally scrollable presentation without breaking page layout.
- [ ] Use the document's collaboration/history stack rather than a separate table persistence mechanism.

**Acceptance**

- Table shape, width, and formatting survive reload.
- Viewer mode exposes no persistent table edits.
- Collaborative table editing is verified when FE-11 is integrated.

### FE-11 — Collaboration client, durable save state, and recovery

**Status:** TODO  
**PRD mapping:** EDIT-02/03; T13; J1/J4/J6  
**Depends on:** FE-05–FE-10; T12 and passing G2 for DONE

**Implementation checklist**

- [ ] Implement the agreed `DocumentProvider` adapter in `packages/collaboration-client`.
- [ ] Connect to `/collab/pages/:pageId` using approved authentication/origin behavior; implement protocol version negotiation.
- [ ] Wait for appropriate schema/document readiness before mounting a writable editor. Never initialize server content from a client empty-document check.
- [ ] Configure Tiptap Collaboration and collaborator presence/cursors; disable conflicting regular undo/redo history.
- [ ] Track local operation identities and durable ACK coverage; ignore stale acknowledgements for other document generations.
- [ ] Implement connecting, synced, saving, saved, offline-with-pending-changes, read-only, and error states.
- [ ] Aggregate body acknowledgement and outstanding metadata writes so the page is not globally labeled saved prematurely.
- [ ] Implement reconnect/backoff, safe resync, and reauthorization before submitting pending changes.
- [ ] Handle downgrade/access loss/session expiry, close or reconfigure subscriptions, and stop editing immediately on the corresponding signal.
- [ ] Preserve unacknowledged local changes in memory and provide an explicit local JSON/Markdown recovery download where supported.
- [ ] Add navigation/close warnings for pending changes; explain browser limitations honestly.
- [ ] Dispose subscriptions, awareness, timers, and Yjs instances at the correct lifecycle boundaries.

**Acceptance**

- Two independent browser sessions edit concurrently and converge; local undo does not blindly undo the other person's work.
- A delayed or missing durable ACK keeps the save indicator pending even if another client sees the update.
- Restart/reconnect after acknowledged saves preserves content; initial sync never duplicates the document.
- Downgrade/revocation is reflected within the PRD's 5-second bound when integrated with the backend.
- Offline edits followed by revoked access yield a local recovery option, not an unauthorized retry loop.

### FE-12 — Sharing dialog and effective access presentation

**Status:** TODO  
**PRD mapping:** SHARE-01–03; T15  
**Depends on:** FE-06, FE-07; T14 for DONE

**Implementation checklist**

- [ ] Add owner share dialog with recipient email and viewer/editor selection.
- [ ] Show pending/accepted/expired/revoked invitations, resend/revoke actions, and recoverable delivery-request errors based on the agreed response.
- [ ] Show direct/inherited grants, source page, effective role, and owner-only change/remove actions.
- [ ] Explain that a remaining stronger ancestor/direct grant still provides access after another grant is removed.
- [ ] Show who receives the invitation and that the email includes the page name.
- [ ] Implement copy authenticated page link; explain that copying a link does not grant access.
- [ ] Keep row-page access tied to its database; direct the owner to the database's sharing controls.
- [ ] Limit guest access presentation to data their capability response allows; do not request owner-only grant rosters for viewers.

**Acceptance**

- Owner can invite, change a grant, resend/revoke an invitation, and remove access.
- A direct viewer grant never appears to override an inherited editor grant.
- UI does not claim an email reached an inbox merely because the request was accepted/queued.

### FE-13 — Invitation landing and guest access transitions

**Status:** TODO  
**PRD mapping:** SHARE-01–03; T15; J4  
**Depends on:** FE-04, FE-05, FE-11, FE-12; T14 for DONE

**Implementation checklist**

- [ ] Build `/invite/:token` with minimal authorized landing information.
- [ ] Support signed-out, unverified, matching-account, wrong-account, accepted, expired, revoked, and invalid states.
- [ ] Offer login/signup and restore the invitation destination afterward without exposing tokens to telemetry or third-party embeds.
- [ ] Require an explicit authenticated Accept action; never accept on component mount or GET.
- [ ] Prevent duplicate submissions and reuse acceptance idempotency identity on uncertain retries.
- [ ] After acceptance, refresh Shared with me and open the permitted page.
- [ ] Handle access changes on an open page by refreshing capabilities, clearing affected cached resources, and applying FE-11 recovery rules.

**Acceptance**

- Existing and newly registered users can complete the same invitation flow.
- Wrong-email users cannot accept; the interface offers switching accounts without fetching the page body.
- Revocation clears stale page/tree/search/asset presentation and prevents continued editing.

### FE-14 — Image and attachment upload experience

**Status:** TODO  
**PRD mapping:** FILE-01; T17  
**Depends on:** FE-08, FE-09, FE-11; T17 backend for DONE

**Implementation checklist**

- [ ] Add file picker, drag/drop, and eligible clipboard image upload entry points.
- [ ] Validate the 20 MB limit early and present workspace quota/server errors; treat server validation as authoritative.
- [ ] Implement reserve → upload → finalize → document reference insertion with stable asset/operation identities.
- [ ] Use actual transport progress when available; otherwise show indeterminate progress rather than invented percentages.
- [ ] Render local pending placeholders outside persisted content until finalization succeeds; keep them out of the canonical Yjs body.
- [ ] Support cancel/retry and handle navigation, page deletion, or permission loss during upload.
- [ ] Add image alt text/caption editing, lazy loading, and authorized download controls.
- [ ] Preview only approved raster types; present other files as downloads.
- [ ] Revoke temporary object URLs and use authenticated asset routes for persisted references.
- [ ] Distinguish removing a block reference from deleting an underlying asset; only call asset deletion under the agreed ownership/reference contract.

**Acceptance**

- Successful upload appears once in the document and remains accessible after reload.
- Failed uploads retain actionable retry UI without publishing broken asset references.
- File URLs are not public R2 URLs; unavailable/revoked assets show neutral placeholders.

### FE-15 — Structured database grid and row lifecycle

**Status:** TODO  
**PRD mapping:** DB-01/02; T18  
**Depends on:** FE-02, FE-03, FE-06, FE-07; T16 for DONE

**Implementation checklist**

- [ ] Render database pages using TanStack Table with virtualized rows.
- [ ] Fetch schema/view and paginated row data through the approved query API.
- [ ] Add row creation, selection/focus, open-row action, soft deletion, restore access, and manual reorder when unsorted.
- [ ] Render required title column from the row page title, not a second independent value.
- [ ] Implement text, finite number, checkbox, date-only, select, multi-select, status, URL, and email cell editors.
- [ ] Display read-only created/last-edited system properties.
- [ ] Preserve null versus zero; avoid timezone shifts for date-only values.
- [ ] Implement Enter/Tab/arrows/Escape with explicit navigation and editing modes.
- [ ] Save cell values with expected cell revisions; use page metadata revision for row titles.
- [ ] Present same-cell conflicts with attempted and latest values; retry only after a deliberate user choice.
- [ ] Refetch active visible database data frequently enough to meet the 5-second propagation target, accounting for request latency; pause unnecessary background polling.
- [ ] Preserve active drafts and focus during polling, pagination, sorting, and row virtualization.

**Acceptance**

- Every required property type can be edited and reloaded with correct values.
- Changes to separate cells do not overwrite each other; same-cell conflicts remain visible and recoverable.
- A 10,000-row backend fixture is paginated/virtualized rather than mounted or downloaded wholesale.
- Viewer mode permits navigation/read-only interaction but no row/cell persistence.

### FE-16 — Property and option configuration

**Status:** TODO  
**PRD mapping:** DB-01; T18  
**Depends on:** FE-15; property/option contracts from T16

**Implementation checklist**

- [ ] Add property creation, rename, reorder, column width/visibility controls, deletion, and restoration.
- [ ] Support property types and stable-ID option lists with labels, colors, and order.
- [ ] Provide initial status options: Not started, In progress, Done.
- [ ] Show deletion impact and 30-day property restore availability.
- [ ] Prevent title/system-property deletion and unsupported type conversion on nonempty properties.
- [ ] Enforce the 50-property limit in affordances while handling authoritative server rejection.
- [ ] Handle schema revision conflicts without losing the user's configuration draft.
- [ ] Reconcile changed/deleted options with cell editors using backend-defined behavior; do not silently rewrite affected data.

**Acceptance**

- Property/option edits persist and appear consistently in the grid and row pages.
- Protected properties cannot be removed or rewritten through UI actions.
- Restoring a property exposes its retained values according to the server response.

### FE-17 — Saved views, filters, sorts, and column layout

**Status:** TODO  
**PRD mapping:** DB-03; T18  
**Depends on:** FE-15, FE-16; T16 view/query contracts

**Implementation checklist**

- [ ] Add view switching, create, rename, duplicate, and delete with at least one default view retained.
- [ ] Persist editor-managed shared column order, widths, visibility, filters, and sorts with view revisions.
- [ ] Keep viewer temporary filters/sorts local; label them as personal unsaved controls.
- [ ] Implement type-specific AND filters, maximum 10 clauses, and up to 3 sort keys.
- [ ] Send filters/sorts to the server before pagination; reset/invalidate cursors when query definitions change.
- [ ] Preserve stable row identity and explain/handle changed results after mutations.
- [ ] Enable manual row ordering only when appropriate for the unsorted view.
- [ ] Handle view deletion, stale view revision, deleted property references, empty matches, and the 20-view limit.
- [ ] Make filter/sort/view controls usable by keyboard and on a constrained viewport.

**Acceptance**

- Saved views persist after reload and query the full database, not just loaded rows.
- A viewer's temporary controls never mutate another user's saved view.
- Filtering/sorting preserves correct null/date/number/option semantics from the shared contract.

### FE-18 — Row pages, linked database views, and internal page links

**Status:** TODO  
**PRD mapping:** DB-02/03, EDIT-01/02; T18  
**Depends on:** FE-11, FE-15–FE-17

**Implementation checklist**

- [ ] Open a row in a side panel and as `/app/pages/:pageId`; show properties above its collaborative body.
- [ ] Preserve background route, table position, and focus on panel close; support browser Back/Forward and direct full-page links.
- [ ] Reuse cell/property editors so grid and row-page edits share revisions and cache invalidation.
- [ ] Apply database-inherited capabilities; do not offer row-specific grants or child-page creation.
- [ ] Add authorized database/view picker and linked-view node UI using the same query/grid components.
- [ ] Add internal page-link picker and rendering from authorized target lookups.
- [ ] Persist only reference IDs and presentation options allowed by the shared schema; resolve private titles/data separately.
- [ ] Render neutral unavailable placeholders for inaccessible/deleted targets, including after access loss.

**Acceptance**

- J3 works end to end, including row body editing and an embedded database view.
- Opening/reloading a row route displays the correct properties and body without duplicate provider instances.
- Access to a source page never reveals an unshared linked target's title, rows, or body.

### FE-19 — Global search

**Status:** TODO  
**PRD mapping:** UTIL-01; T19  
**Depends on:** FE-06; T19 backend for DONE

**Implementation checklist**

- [ ] Build search dialog available from sidebar and `Cmd/Ctrl+K`.
- [ ] Implement debounced input, abortable requests, pagination, and stale-result protection.
- [ ] Render safe title, page kind, breadcrumb, and snippet from authorized results.
- [ ] Highlight text without injecting untrusted HTML.
- [ ] Support keyboard result selection, open action, Escape, and focus restoration.
- [ ] Provide initial prompt, searching, no matches, failure/retry, and rate-limited states.
- [ ] Remove stale results on identity/access changes and handle a result becoming unavailable before navigation.
- [ ] Avoid promising instant body search when indexing is pending.

**Acceptance**

- Search can open notes, databases, and row pages.
- Rapid query changes never display an old query's results as current.
- No inaccessible names/snippets persist after a received revocation/session signal.

### FE-20 — Page and database exports

**Status:** TODO  
**PRD mapping:** UTIL-02; T18/T20  
**Depends on:** FE-07, FE-17; T16/T20 for DONE

**Implementation checklist**

- [ ] Add per-page Markdown and versioned Renote JSON export actions for authorized readers.
- [ ] Explain Markdown fidelity limits for custom blocks and attachments.
- [ ] If changes are pending, offer waiting for durable save or clearly labeled local recovery export; do not present an older server snapshot as the current unsaved draft.
- [ ] Add database CSV export using current effective filter/sort configuration across all matching rows.
- [ ] Handle synchronous download or tracked async operation based on the agreed endpoint.
- [ ] Provide pending, retry, cancellation where supported, limit-exceeded, and expired/revoked access states.
- [ ] Use authenticated downloads and safe suggested filenames; clean temporary blob URLs.
- [ ] Verify exported CSV behavior with the backend's formula-injection fixtures.

**Acceptance**

- Page exports contain the expected coherent saved content.
- CSV includes all matching rows, not merely the rendered page, and respects the 10,000-row export limit.
- Export failures never download an API error envelope disguised as a successful file.

### FE-21 — Profile, appearance, password, and session settings

**Status:** TODO  
**PRD mapping:** AUTH-03; T08  
**Depends on:** FE-03–FE-05; T06 and settings contracts for DONE

**Implementation checklist**

- [ ] Build `/app/settings` with profile, appearance, and account security sections.
- [ ] Support display-name editing and show email as read-only.
- [ ] Persist system/light/dark preference through the agreed settings contract with local boot-time fallback.
- [ ] Implement current-password/new-password flow and field-specific feedback.
- [ ] Expose sign out and sign out all devices with pending/error states and the FE-05 cleanup path.
- [ ] Explain session revocation following a password change/reset.
- [ ] Where the backend exposes it, show read-only storage usage/quota and explain upload-limit errors.

**Acceptance**

- Profile/theme preferences persist and propagate to shell/avatar presentation.
- Password change calls the real auth API and handles revoked sessions correctly.
- Settings contain only supported V1 actions; no nonfunctional account-management controls.

### FE-22 — Cross-feature integration and failure-state audit

**Status:** TODO  
**PRD mapping:** T22; J1–J6; sections 9/18  
**Depends on:** FE-04–FE-21 UI_READY or DONE; all relevant real services for DONE

**Implementation checklist**

- [ ] Run the app against real staging APIs/providers with mocks disabled.
- [ ] Verify J1 registration/first note, J2 organization, J3 database tracker, J4 sharing/co-editing, J5 recovery, and J6 reconnect.
- [ ] Exercise owner/editor/viewer/outsider and wrong-email invitation cases with separate browser contexts.
- [ ] Exercise title/cell/view revision conflicts, out-of-order requests, duplicate clicks, aborted uploads, and transient API failures.
- [ ] Test delete/move/downgrade/revoke while another client has the affected page, row, linked view, or image open.
- [ ] Verify that clearing stale caches does not destroy the limited pending-draft recovery flow.
- [ ] Confirm editor/table/provider disposal on rapid route changes and account switching.
- [ ] Reconcile every mock contract with actual responses and remove provisional assumptions.
- [ ] Record blockers by endpoint/protocol and responsible backend task, with reproduction evidence.

**Acceptance**

- All six journeys pass without development mocks.
- No false saved/sent/exported success states or nonfunctional P0 actions remain.
- Frontend evidence is linked to each task; unresolved backend failures remain explicit blockers.

### FE-23 — Accessibility, responsive behavior, and performance

**Status:** TODO  
**PRD mapping:** Sections 6/13/18; T22  
**Depends on:** Feature UI complete; FE-22 for final measurements

**Implementation checklist**

- [ ] Audit keyboard-only auth, navigation, editor menus, sharing, grid editing, filters, row panel, and settings.
- [ ] Verify screen-reader names, dialog announcements, error association, grid semantics, and non-disruptive save-status announcements.
- [ ] Check light/dark contrast, focus, reduced motion, zoom, long text, Unicode, and IME input.
- [ ] Check approximately 390/768/1440 px layouts plus mobile portrait/landscape usability.
- [ ] Lazy-load large feature bundles where beneficial; prevent query re-renders from rebuilding the active editor.
- [ ] Verify database virtualization preserves focus and screen-reader position metadata.
- [ ] Profile large supported documents and the 10,000-row fixture using paginated data.
- [ ] Measure first usable page against the PRD's 2.5-second p75 reference target; report the device/network and sample method.
- [ ] Measure observed durable-save/remote-change behavior with the backend team rather than claiming frontend-only latency guarantees.
- [ ] Run Chromium plus Safari/WebKit and Firefox smoke coverage.

**Acceptance**

- Core workflows meet the WCAG 2.2 AA target with automated findings reviewed and manual keyboard/screen-reader evidence.
- Mobile reading/editing works; wide tables scroll within their container.
- Performance results and remaining issues are recorded with reproducible fixtures, not estimated scores.

### FE-24 — Cloudflare frontend release and handoff

**Status:** TODO  
**PRD mapping:** T21/T22; section 18.4  
**Depends on:** FE-01–FE-23 DONE; deployment owner support

**Implementation checklist**

- [ ] Verify production build and approved Workers Static Assets integration.
- [ ] Test direct/deep-linked client routes, cookie-authenticated APIs, protected downloads, and WebSocket upgrades on staging.
- [ ] Verify no mock service worker/data, fixture accounts, debug controls, secrets, or verbose private-data logging ship.
- [ ] Coordinate production CSP/connect/image sources with actual editor/uploads/socket requirements.
- [ ] Verify a frontend deployment with an older open tab triggers safe schema/protocol compatibility behavior.
- [ ] Run typecheck, lint, relevant tests, production build, and release browser smoke suite.
- [ ] Finish `docs/frontend/README.md`, `docs/frontend/integration.md`, and `docs/frontend/verification.md` with setup, contracts, evidence, and limitations.
- [ ] Update this checklist truthfully and summarize remaining P1 follow-up work separately.

**Acceptance**

- A fresh developer can run the frontend and its documented checks.
- The staged production build completes J1–J6 and survives reload/deep links with real APIs.
- Release handoff includes versions, environment assumptions, verification commands/results, known issues, and any explicit launch blockers.

## 7. Required verification scenarios

Add meaningful tests alongside their features. These are the minimum cross-feature scenarios for the final frontend handoff:

- [ ] **Account:** Register → verify → login → workspace; invalid/expired verification; password reset; logout/account switch.
- [ ] **Organization:** Create/nest/reorder/move/rename/trash/restore; stale move preview; title conflict; incomplete duplication retry.
- [ ] **Editing:** Mixed supported blocks, IME input, safe paste, simple tables, image/file nodes, undo/redo, unknown schema.
- [ ] **Save reliability:** ACK withheld, disconnect with pending draft, reconnect, restart after ACK, access loss with recovery.
- [ ] **Sharing:** New/existing invitee, wrong email, explicit acceptance, expired/revoked/resend link, effective inherited access.
- [ ] **Database:** Every property type, zero/null/date handling, schema changes, property restoration, cell conflict, row restore, saved view conflicts.
- [ ] **Queries:** Full-dataset filtering/sorting, cursor reset, virtualized focus, active polling without overwriting drafts.
- [ ] **References:** Authorized and unauthorized internal page links, linked databases, row deep links, revoked assets.
- [ ] **Search:** Empty results, stale response, inaccessible target, revoked cached result, escaped snippets.
- [ ] **Export:** Coherent saved snapshot, unsaved-draft distinction, all-matching-row CSV, async failure, permission loss.
- [ ] **Accessibility:** Keyboard-only completion of core flows, dialog focus, grid navigation, mobile reading/editing, light/dark contrast.
- [ ] **Release:** Mock-disabled staging, direct URLs, same-origin cookies, socket upgrades, old-tab compatibility, clean build.

## 8. Progress and handoff format

Append concise updates under the task being worked on or maintain linked PR evidence in `docs/frontend/verification.md`:

```text
Task: FE-xx
Status: TODO | IN_PROGRESS | UI_READY | BLOCKED | DONE
Implemented: <specific behavior and owned paths>
Backend/contract version: <reference>
Verification: <commands, browser scenarios, results>
Integration gaps: <exact missing behavior and owning Txx task, or none>
Next action: <one concrete next step>
```

## 9. Copy-ready prompt for the frontend agent

```text
Build the Renote V1 frontend using plan.md and frontend-tasks.md.

Read both files and repository instructions first. Treat plan.md as the product
source of truth. Execute FE-01 through FE-24 in dependency order, updating task
status and recording evidence as you work.

Use React, TypeScript, Vite, React Router, TanStack Query, Tailwind, accessible UI
primitives, Tiptap/Yjs, and TanStack Table with virtualization. Follow the shared
contracts and approved Cloudflare-compatible dependency versions.

Build working interactions and all applicable loading, empty, conflict, denied,
offline, and failure states. Keep the UI clean, document-focused, responsive,
keyboard accessible, and usable in light/dark themes.

Use explicit development mocks where backend dependencies are unavailable.
Keep mocks behind adapters and disabled in production. Record those tasks as
UI_READY or BLOCKED until real integration passes. Do not simulate production
authentication, successful persistence, collaboration ACKs, or email delivery.

Coordinate shared schemas, root dependencies, and API contract changes with the
integration lead. Preserve existing user work. Build in small coherent slices,
run relevant checks, and finish with setup instructions, verification evidence,
and an exact list of remaining integration blockers.

Start with FE-01: inspect the repository and establish the frontend foundation.
```
