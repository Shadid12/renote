# Renote — Product Requirements and Multi-Agent Implementation Plan

**Version:** 1.0  
**Date:** November 21, 2026  
**Status:** Implementation-ready proposal; validate technical gates before dependent development  
**Working product name:** Renote  
**Primary release:** V1 — collaborative notes, structured tables, and authenticated sharing

## 1. Executive summary

Build a polished, browser-based, Notion-inspired workspace where users can sign up with email and password, write and organize notes, manage structured information in tables, and share selected content with other registered users.

Tiptap is the required rich-text editor. Cloudflare hosts the frontend, API, application data, uploaded files, background processing, and real-time collaboration infrastructure. Resend delivers transactional emails.

V1 is a complete, usable product around these core workflows. It establishes extensible page, database, permission, and editor models without attempting every feature of Notion at launch.

This document is the source of truth for product scope, behavior, architecture, acceptance criteria, and agent work assignments. Requirements labeled **P0** are required for V1. **P1** items are follow-up improvements, and **P2** items are longer-term possibilities. Technical preferences are proposed decisions rather than claims that integrations have already been validated.

## 2. Confirmed constraints and planning assumptions

### 2.1 Confirmed by the product owner

- Build a Notion-like application with notes and tables.
- Use [Tiptap](https://github.com/ueberdosis/tiptap) for editing.
- Support authentication using email and password only for now.
- Allow users to share content with other users.
- Use Resend for sending email.
- Host all application infrastructure on Cloudflare.
- Structure implementation so multiple agents can work on independent tasks.
- Leave room to add more features later.

### 2.2 Proposed V1 defaults

These defaults let implementation proceed without waiting for every product detail. Changes must update this document and relevant contracts before affected agents continue.

1. **Personal workspaces first:** Every verified user owns one personal workspace. A user can also access pages shared by other owners. Team workspaces and workspace-wide membership come later.
2. **Two kinds of tables:** Support both simple rich-text tables and structured database tables with typed properties, sorting, filtering, and row pages.
3. **Private sharing:** Share with verified accounts through email invitations. Public/anonymous publishing is deferred.
4. **Two guest roles:** Viewer and editor. The workspace owner retains administrative control over all content in that workspace.
5. **Inherited sharing:** Sharing a page also shares its descendants. There are no explicit deny rules or private descendants inside a shared subtree in V1.
6. **Real-time collaboration:** Simultaneous editing and collaborator presence are P0, subject to the Cloudflare collaboration gate. Removing this requirement is an explicit scope change, not an agent shortcut.
7. **Desktop-first, responsive web:** Core reading and editing work on mobile; advanced database configuration is optimized for desktop.
8. **Open-source editor foundation:** Prefer Tiptap's open-source packages and custom UI. No dependency on hosted Tiptap Cloud or paid Tiptap features without a recorded product decision.
9. **English interface:** Store Unicode content correctly; localization comes later.
10. **No billing in V1:** Use configurable usage limits to control resource consumption.
11. **Resend is the explicit hosting exception:** It sends email; application compute and storage remain on Cloudflare. Source control and CI may use GitHub.

## 3. Product goals, users, and success criteria

### 3.1 Goals

- Make creating and organizing a note feel immediate.
- Let a user combine prose, checklists, images, simple tables, and structured records.
- Make sharing understandable: who has access, what they can do, and how to remove access.
- Preserve acknowledged edits through reconnects, process restarts, and deployments.
- Deliver a maintainable foundation with clear module boundaries and testable contracts.

### 3.2 Target users

- **Personal organizer:** Keeps notes, research, checklists, and lightweight trackers.
- **Project owner:** Shares selected project pages and tables with collaborators.
- **Collaborator:** Opens an invitation, reads shared content, or edits with permission.

### 3.3 Primary jobs to be done

- “I want to collect my notes in a hierarchy and find them later.”
- “I want to track items with a status, date, and other properties.”
- “I want to share a project with someone without sharing my entire workspace.”
- “I want two people to edit a page without overwriting each other.”
- “I want confidence that my changes were saved.”

### 3.4 Launch and product targets

Engineering launch targets are release gates; product targets are hypotheses to measure after launch.

- All critical user journeys in section 5 pass in staging.
- No known cross-user data access, unauthorized writes, or acknowledged-edit loss.
- At least 99.9% successful eligible API requests over the launch observation window, excluding expected validation/authentication failures; ongoing monthly availability objective is 99.9%.
- Page body changes acknowledged as durable within 1 second at p95 under the defined load profile.
- Remote body changes visible within 500 ms at p95 for clients near the document's serving region under the defined load profile.
- First usable page within 2.5 seconds at p75 on the reference desktop/broadband profile.
- Product hypothesis: at least 60% of verified new users create a nonempty page in their first session.
- Product hypothesis: at least 20% of weekly active users use a structured database or share a page within their first month.
- Track activation, weekly active users, retained creators, share acceptance, save failures, and database use without collecting document content in analytics.

## 4. Release scope

### 4.1 P0 — V1 launch

- Email/password registration, email verification, login, logout, password recovery, and password change.
- Personal workspace provisioning and basic profile/settings.
- Hierarchical pages, sidebar navigation, breadcrumbs, favorites, recent pages, and trash/restore.
- Tiptap block-style editing, formatting, slash commands, drag/keyboard block movement, and paste handling.
- Simple editor tables.
- Structured database tables, typed properties, row pages, saved table views, filters, and sorts.
- Autosave, reconnect handling, real-time page-body collaboration, and presence.
- Authenticated email invitations, viewer/editor access, inherited permissions, and revocation.
- Private image/file uploads to R2.
- Permission-aware title/body search.
- Basic per-page export and database CSV export.
- Responsive layout, accessible core workflows, light/dark themes, and complete error/empty/loading states.
- Cloudflare staging/production deployments, migration discipline, logging, backups, and recovery verification.

### 4.2 P1 — after V1

- Team workspaces, member/admin roles, ownership transfer, and workspace-wide sharing.
- Public read-only publishing with deliberate rules for nested pages, databases, and attachments.
- Comments, mentions, notifications, and activity UI.
- User-visible page version history and restore UI.
- Board, calendar, gallery, and list database views.
- Templates, backlinks, richer internal link suggestions, and bulk operations.
- Markdown/CSV import and Notion import with documented fidelity.
- Full workspace export, self-service account deletion, and richer storage management.
- Robust offline-first editing across browser restarts and devices.

### 4.3 P2 — future exploration

- Formulas, relations, rollups, automations, integrations, and public API.
- AI writing/search features.
- OAuth, passkeys, MFA, SSO, and enterprise controls.
- Billing, plans, organization administration, and audit log UI.
- Native desktop/mobile applications.

## 5. Critical user journeys

### J1 — Register and write a first note

1. A new user enters display name, email, and password.
2. The app gives a generic verification instruction and sends a verification email through Resend.
3. The user verifies the address and signs in.
4. The system idempotently creates their personal workspace and welcome page.
5. The user creates a page, edits its title and body, sees a saved indicator, refreshes, and sees the same content.

**Acceptance:** Repeat callbacks or retries never create duplicate workspaces/welcome pages. An unverified account cannot access workspace content.

### J2 — Organize notes

1. The owner creates child pages and reorders them.
2. They move a page to another parent and see a preview if inherited access changes.
3. They find it using search or favorites.
4. They trash the page and restore it with its descendants.

**Acceptance:** No hierarchy cycles, orphaned live descendants, or cross-workspace moves are possible. Moving a subtree updates inherited permissions consistently.

### J3 — Build a lightweight tracker

1. A user creates a database page.
2. They add text, status, date, and checkbox properties.
3. They create rows and open a row as a page with its own rich-text body.
4. They save an “Open items” table view with filters and sorting.
5. They embed that database view in another page they can edit.

**Acceptance:** Data and view configuration survive reload. Embedding a database never grants access to it.

### J4 — Share and collaborate

1. The owner invites an email address as viewer or editor.
2. An existing user signs in; a new user registers and verifies the invited email.
3. The invitee explicitly accepts and sees the page in “Shared with me.”
4. Two editors type at the same time and see each other's presence/cursors.
5. The owner changes the guest to viewer, then removes their grant.

**Acceptance:** Viewers cannot mutate via API or WebSocket. Revocation removes that grant; if another direct/ancestor grant still provides access, the share UI explains the remaining source. Otherwise access ends within the revocation bound in section 9.

### J5 — Recover account access

1. A user requests a password-reset email.
2. The app responds identically whether or not the address exists.
3. The user follows a valid, unexpired link and sets a new password.
4. Existing sessions are revoked, and the user signs in again.

**Acceptance:** Expired/consumed reset tokens fail, credentials are never logged, and active collaboration connections using revoked sessions stop receiving content within the defined bound.

### J6 — Survive a connection failure

1. A user edits a synced page and briefly loses connectivity.
2. The UI clearly distinguishes pending local changes from server-saved changes.
3. The provider reconnects, revalidates permission, and reconciles allowed edits.
4. If access was revoked, unsaved local changes are offered as a local recovery export without being uploaded.

**Acceptance:** Reconnection never resets the document or duplicates its initial content. The app never labels unacknowledged changes “Saved.”

## 6. Information architecture and interface

### 6.1 Main application shell

- **Sidebar:** Workspace name, new page action, search, favorites, private page tree, Shared with me, recent pages, trash, and settings.
- **Top bar:** Safe breadcrumbs, page icon/title, connection/save status, collaborator avatars, share button, and page menu.
- **Main canvas:** Readable centered page layout, optional full width, page title, then editor or database content.
- **Database row panel:** Opens a row in a side panel or full-page route with properties above its body.
- **Dialogs:** Share, move, search, property configuration, view configuration, and destructive-action confirmation.

### 6.2 Routes

- `/signup`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password`.
- `/app` — last accessible page or first-run state.
- `/app/pages/:pageId` — note, database, or database row.
- `/app/shared`, `/app/recent`, `/app/trash`, `/app/settings`.
- `/invite/:token` — invitation landing; preserve destination through authentication.

IDs are opaque. Client routes are navigational aids, never authorization boundaries. A guest deep link must not fetch or expose the owner's complete workspace tree.

### 6.3 Interaction requirements

- Keyboard-accessible slash menu, toolbar, dialogs, tree, and database cells.
- `Cmd/Ctrl+K` opens search; `Cmd/Ctrl+Z` and redo use the correct editing history.
- Menus close on Escape, dialogs trap focus, and focus returns to their trigger.
- Block movement and page movement have keyboard/menu alternatives to drag-and-drop.
- New pages display “Untitled” until named; the title is not duplicated in the body.
- Show skeleton/loading, empty, read-only, reconnecting, failed-save, deleted, unavailable, and unsupported-schema states.
- At mobile widths, sidebar becomes a drawer and wide tables scroll within their container.
- Theme follows system by default; user override is persisted.
- Target WCAG 2.2 AA for core flows, including contrast, focus, labels, and announced save/errors.

## 7. Functional requirements

### 7.1 Authentication and accounts — AUTH

**AUTH-01 [P0] Registration and verification**

- Collect display name, email, and password. Display name length: 1–80 characters after trimming.
- Normalize email consistently for account matching; do not apply provider-specific dot or plus-address rewrites.
- Password policy: 12–128 characters, spaces allowed, no arbitrary composition rules, and password-manager/paste support.
- Use a maintained authentication library; proposed choice is Better Auth with a D1-compatible adapter.
- Require verified email before creating/accessing application content or accepting an invitation.
- Verification links expire after 24 hours. Repeated use after successful verification must not create another session or mutate unrelated state.
- Registration and resend responses avoid exposing whether an account exists. Apply resend cooldowns and abuse limits.

**AUTH-02 [P0] Sessions**

- Use server-managed, revocable sessions with HttpOnly, Secure, SameSite cookies in production.
- Default session maximum age: 7 days. A rolling renewal must never prevent explicit revocation.
- Do not store authentication tokens in browser localStorage.
- Logout revokes the current session; “sign out all devices” revokes all sessions.
- Validate trusted origins and protect state-changing requests from CSRF, including cookie-authenticated WebSocket upgrades.
- Redirect destinations must be same-origin or explicitly allowlisted.

**AUTH-03 [P0] Password recovery and settings**

- Reset links expire after 30 minutes and are single-use.
- Reset success revokes all sessions; password change requires the current password and revokes other sessions.
- Password-reset failure at an intermediate database operation must fail closed and give the user a recoverable path to request a fresh link.
- Settings support display-name changes, theme preference, password change, and session logout actions. Email changes are deferred.
- Use the library's vetted password hashing only after measuring it on deployed Workers; do not weaken hashing to hide a runtime incompatibility.

**Acceptance:** Registration, verification, expiry, duplicates, incorrect credentials, reset replay, session revocation, and rate limits are covered in integration tests and staging smoke tests.

### 7.2 Workspaces and page hierarchy — PAGE

**PAGE-01 [P0] Workspace and page lifecycle**

- Create exactly one personal workspace per verified user using an idempotent provisioning operation.
- Workspace owner has administrative authority over every page in that workspace, regardless of creator.
- Page kinds: `note`, `database`, and `database_row`.
- Every page has an ID, workspace, kind, title, optional icon, ordering key, creator, timestamps, metadata revision, and lifecycle state.
- Notes can contain child notes/databases. Database pages contain row pages. Row pages cannot contain child pages in V1.
- Support create, rename, icon change, duplicate note, reorder, move, trash, restore, and permanent deletion by the owner.
- Duplicate note copies only that page body and its page-owned assets, not descendants, grants, or linked databases. If asset copying fails, mark the copy incomplete and make retry idempotent.
- Database duplication and subtree duplication are P1.

**PAGE-02 [P0] Navigation**

- Lazy-load child lists; never download an entire workspace to render the sidebar.
- Favorites and recents are per user and always filtered by current permission.
- Shared with me lists accepted direct-grant roots and permits navigation to accessible descendants.
- Breadcrumbs omit inaccessible ancestors; they do not leak hidden ancestor titles.
- Reorder uses stable ordering keys with a deterministic tie-breaker and rebalance support.

**PAGE-03 [P0] Moves, deletion, and recovery**

- Only the workspace owner moves existing pages, changes hierarchy, manages grants, or deletes/restores page subtrees.
- An editor can create a child note/database beneath an editable note; the child inherits access and remains owned by that workspace's owner.
- Database editors can add/remove rows and configure properties/views as described below.
- Reject moves that create cycles, violate page-kind rules, exceed a 20-level hierarchy, or cross workspaces.
- An owner must see the access change before confirming a move into/out of a shared subtree. The server returns a preview token bound to source/destination ACL revisions and rejects a stale confirmation.
- Trashing an ancestor makes the entire subtree unavailable to guests, including pages with direct grants. Owner can inspect it only through trash-specific endpoints.
- Soft-deleted content remains recoverable for 30 days; then a scheduled purge removes content and associated assets subject to documented backup expiry.
- Restore uses the original parent when live; otherwise restore to the workspace root if valid, or ask the owner to choose a valid parent. Database rows require a live database parent.
- Restore preserves grants and explicitly warns that original sharing resumes.

**Acceptance:** Concurrent moves cannot create cycles. A deleted ancestor hides descendants from reads, search, attachments, and collaboration. Restored data retains body, rows, properties, and appropriate permissions.

### 7.3 Tiptap editor — EDIT

**EDIT-01 [P0] Supported content**

- Paragraphs; headings 1–3; bold, italic, underline, strike, inline code, and links.
- Bullet lists, ordered lists, task lists, blockquotes, code blocks, and horizontal rules.
- Image blocks with alt text/captions and file attachment blocks.
- Simple rich-text tables.
- Linked database-view blocks and internal page-link blocks.
- Slash-command insertion, selection toolbar, block menu, and block reorder controls.
- Markdown-style input shortcuts and safe rich-text/plain-text paste.

**EDIT-02 [P0] Editor behavior**

- Content is edited through Tiptap/ProseMirror; custom nodes have versioned schemas and stable block IDs where needed.
- Rich-text body collaboration uses Yjs; normal Tiptap undo/redo history is disabled when the Collaboration extension provides history.
- Undo affects the current user's local editing intent rather than arbitrarily undoing another user's work.
- Initialize a new document exactly once on the server. Never repeatedly populate an empty-looking client before synchronization completes.
- A reference block stores only a target ID/view ID. Resolve titles, table data, and download URLs through authorized APIs; do not copy private target content into the source document.
- Disallow arbitrary HTML/script embeds. Sanitize pasted content and rendered/exported HTML; validate link schemes.
- Unsupported schemas force read-only/upgrade handling before the client can strip unknown nodes and sync destructive changes.
- Define deterministic migrations for stored custom nodes and retain fixtures for older supported versions.

**EDIT-03 [P0] Save and recovery experience**

- States: `connecting`, `synced`, `saving`, `saved`, `offline-with-pending-changes`, `read-only`, and `error`.
- “Saved” means all local body changes have a durable server acknowledgement, not merely a WebSocket send or provider sync event.
- Title and metadata updates use separate revisioned API mutations and display their own pending state within the page save indicator.
- Preserve pending edits in memory during brief disconnects. Warn on navigation/close while changes are unsaved, where the browser permits.
- Offer local recovery export on persistent save failure or access loss. V1 does not promise recovery after browser/process termination before acknowledgement.

**Acceptance:** Formatting and custom nodes survive persistence/reload/export; paste cannot execute scripts; simultaneous editing converges; provider initialization never duplicates content; old clients cannot erase new node types.

### 7.4 Simple tables — STABLE

- **STABLE-01 [P0]:** Insert a table within any editable rich-text body.
- Add/remove rows and columns, toggle header row, resize columns, and navigate cells with the keyboard.
- Permit text formatting and lists inside cells; reject nested tables in V1.
- Maximum simple table size: 100 rows × 20 columns.
- Cell merge/split and spreadsheet formulas are deferred.
- Use Tiptap's table extensions; simple tables remain part of the document CRDT.

**Acceptance:** Table edits synchronize between editors and retain shape/content after reload. Viewer clients cannot persist cell changes.

### 7.5 Structured databases — DB

**DB-01 [P0] Database model and properties**

- A database is a page with a table view and zero or more row pages.
- Each row has one required title property backed by the row page's title; do not maintain a second editable title value.
- Additional property types: text, number, checkbox, date, select, multi-select, status, URL, and email.
- System properties: created time and last edited time; read-only and not deletable.
- Dates in V1 are date-only `YYYY-MM-DD` values; system timestamps are UTC instants. Time-of-day/ranges come later.
- Numbers are finite numeric values; blank and zero are distinct. Checkbox defaults to false. Unset optional values are null.
- Select/status options have stable IDs, labels, order, and colors. Status defaults to “Not started,” “In progress,” and “Done.”
- Rename/reorder properties and add/remove options. Existing nonempty property types cannot be changed in V1; offer a new property instead of silently converting data.
- Property deletion shows impact and supports a 30-day soft-delete/restore window. The title property cannot be removed.

**DB-02 [P0] Rows and row pages**

- Create, edit, reorder, soft-delete, restore, and open rows as pages.
- Database editors can perform row lifecycle actions and edit row bodies; permanent purge remains owner-only.
- Row properties appear above the Tiptap body in full-page and side-panel views.
- Rows inherit the database's permissions. Independent row grants are prohibited in V1.
- All authorized viewers can see all rows/properties. Filters and hidden columns are presentation controls, never security controls.
- Field updates are revisioned at cell level so concurrent edits to different cells do not conflict unnecessarily. Same-cell conflict returns a conflict result rather than silently losing an edit.
- Row titles use the row page metadata revision; schema and view changes use their own revisions.
- Database metadata/cell collaboration uses API mutations and short-interval refetch while visible; target propagation is within 5 seconds. It is not a Yjs database CRDT in V1.

**DB-03 [P0] Saved table views**

- Create, rename, duplicate, and delete named table views; retain at least one default view.
- Persist column order, width, visibility, filter expression, sort order, and manual row order when unsorted.
- Editors manage shared saved views. Viewers can apply temporary local filters/sorts without saving them for everyone.
- Support AND-combined filters, up to 10 clauses, with operators appropriate to each type: equals/not-equals, contains, empty/not-empty, numeric comparisons, date before/after, and option membership.
- Support up to 3 sort keys; use stable row ID as final tie-breaker and a documented null ordering.
- Apply filtering/sorting server-side across the full dataset, then paginate; never just filter the visible page.
- Virtualize visible rows; use an accessible grid interaction model and clear cell validation/errors.
- Linked views reference the original database and a saved view. Access to the embedding page never grants access to the database. An unavailable target displays a neutral placeholder.

**Acceptance:** A 10,000-row fixture can be filtered/sorted/paginated correctly. Independent cells update without lost writes. Database access, row page access, CSV export, and linked-view access have identical authorization semantics.

### 7.6 Sharing and permissions — SHARE

**SHARE-01 [P0] Invitation lifecycle**

- Owner enters an email and chooses viewer/editor on a note or database.
- Send an invitation through Resend, including inviter identity, resource name, role, and expiry. Owner UI makes clear that the recipient receives the resource name in email.
- Invitation states: pending, accepted, revoked, and expired. Default expiry: 7 days.
- Store a digest of the high-entropy invitation token; any recoverable token in an email outbox payload must be encrypted and short-lived.
- Only a signed-in, verified user whose normalized email matches can accept.
- Opening a link must not consume it; acceptance is an explicit authenticated mutation so email link scanners cannot accept invitations.
- Existing users and new users use the same acceptance flow.
- Acceptance atomically marks the invitation accepted and upserts the direct grant; retrying returns the same outcome.
- Resend rotates the token and invalidates the previous pending link. Revoke prevents future acceptance.
- Before acceptance, show only the minimal invitation information appropriate to its holder; do not expose page bodies or descendants.

**SHARE-02 [P0] Role capabilities**

- **Owner:** Read/edit all workspace content; manage hierarchy, grants, invitations, trash, permanent deletion, and workspace settings.
- **Editor:** Read/edit the shared page and descendants; upload page-owned assets; create allowed descendants; manage database rows/properties/views within the shared subtree; export accessible content.
- **Viewer:** Read accessible content and attachments, search accessible content, use temporary local table controls, and export accessible content.
- **No access:** Cannot fetch content, private metadata, attachments, collaboration state, or search snippets.
- Editors/viewers cannot invite others, change grants, transfer ownership, move existing pages, or delete note/database subtrees.

**SHARE-03 [P0] Inheritance and revocation**

- Direct grants apply to their resource and all descendants.
- Effective role is the highest of applicable direct/ancestor grants; owner always wins.
- There is no deny override. A direct viewer grant does not downgrade an inherited editor grant.
- A guest can hold multiple grants in the same workspace. Removing one grant may leave access through another path.
- Share UI shows direct grants, inherited grants, their source, and effective role. Owner must remove/downgrade the controlling source to reduce effective permission.
- A resource with any trashed ancestor is inaccessible to guests regardless of grant.
- Treat hidden/nonexistent/inaccessible resources uniformly with a non-revealing response.
- Do not rely on unguessable IDs, client checks, stale JWT roles, or eventually consistent KV as the authorization source.

**Acceptance:** Test owner/editor/viewer/outsider against every protected endpoint and WebSocket message path, including ancestors, row inheritance, moves, multiple grants, linked databases, and revoked sessions.

### 7.7 Uploads and attachments — FILE

- **FILE-01 [P0]:** Upload images and general files up to 20 MB each to a private R2 bucket.
- Every asset belongs to a workspace and an owning page. Page permissions govern asset access.
- Serve files through an authorized Worker route; R2 object keys and public bucket URLs are not access mechanisms.
- Inline-preview only verified raster image types (PNG, JPEG, WebP, GIF). Serve other files as downloads with safe Content-Disposition and `nosniff`; do not render user HTML/SVG as active content.
- Validate size, file signature where relevant, content type, quota, and filename before finalization. Randomize storage keys and normalize download filenames.
- Upload lifecycle: reserve asset ID → upload bounded bytes → verify/finalize → insert reference. Incomplete uploads expire after 24 hours.
- R2 and D1 are not one transaction: use explicit states and idempotent cleanup/reconciliation.
- Display progress, failure, retry, and removal states. Use image alt text and lazy loading.
- A pasted cross-page asset reference still requires permission to the owning page. Explicit copy/duplicate creates a new page-owned asset.
- Default workspace storage limit: 1 GB, configurable. Prevent quota races through reservations/finalization, not client-side totals.

**Acceptance:** A copied private attachment URL fails for outsiders and after revocation. Abandoned uploads are reclaimed; repeated finalize calls do not double-count quota.

### 7.8 Search, export, and transactional email — UTIL

**UTIL-01 [P0] Search**

- Search page titles and rich-text body text across owned and accepted shared content.
- Include database/row titles and row bodies; arbitrary property-value search is P1.
- Use D1 FTS5 for text indexing. Title updates should be searchable immediately; body indexing target is within 5 seconds during normal operation.
- Search responses include ID, safe title, kind, authorized breadcrumb, and escaped snippet.
- Apply current permissions and live-ancestor constraints before returning rows, counts, snippets, or pagination data.
- Never use search index ACL snapshots as the sole authority. Delayed indexing must not delay revocation.
- Index consumers reject stale source revisions. Support complete reindexing from canonical content.

**UTIL-02 [P0] Export**

- Export one accessible page body as Markdown or versioned Renote JSON; clearly describe Markdown limitations for custom blocks and attachments.
- Export a database view as CSV using the authorized server-side filter/sort across all matching rows, subject to export bounds.
- Escape CSV correctly and neutralize spreadsheet formula-injection prefixes.
- Exports are explicit user downloads. They do not provide later live access to the source, and revocation cannot retract copies already downloaded.

**UTIL-03 [P0] Emails**

- Templates: verification, password reset, page invitation, and password-changed notice.
- Each has subject, accessible HTML, plain-text content, application origin, and a verified sending domain.
- Queue delivery durably; retry transient failures with backoff; dead-letter persistent failures.
- Use a stable application email-event ID and Resend idempotency key. Resend's deduplication window is limited; maintain application delivery state and handle uncertain sends explicitly.
- Process verified Resend delivery/bounce/complaint webhooks idempotently. Provider acceptance is not inbox delivery.
- Keep email tokens/links out of logs and analytics; purge sensitive delivery payloads after completion/expiry.
- Surface recoverable resend/error states without leaking account existence.

## 8. Proposed technical architecture

### 8.1 Stack decisions

- **Language:** TypeScript with strict checking throughout.
- **Package management:** pnpm workspace with a committed lockfile.
- **Frontend:** React + Vite + Cloudflare Vite plugin; React Router for routes; TanStack Query for API state; Tailwind CSS and accessible component primitives.
- **Editor:** A pinned compatible Tiptap release line, its open-source extensions, Yjs, and a Cloudflare-compatible collaboration provider implementation.
- **Structured table UI:** TanStack Table and virtualization; custom typed-cell editors.
- **API:** Hono on Cloudflare Workers with runtime schemas using Zod.
- **Authentication:** Better Auth, gated on deployed Workers/D1 compatibility and hashing measurements.
- **Relational storage:** Cloudflare D1 with Drizzle schema/query tooling and Wrangler-applied migrations.
- **Document bodies:** One SQLite-backed Cloudflare Durable Object per document for authoritative Yjs state and update persistence.
- **Files and backups:** Private Cloudflare R2 buckets, separated by purpose/environment.
- **Async work:** Cloudflare Queues for email/index/cleanup work, with a dead-letter queue and scheduled outbox reconciliation.
- **Scheduled maintenance:** Workers Cron Triggers for cleanup, retry reconciliation, and backup orchestration.
- **Hosting:** Workers Static Assets serves the frontend; Worker-first routing for `/api/*`, `/collab/*`, and protected asset routes.
- **Email:** Resend API from a queue consumer Worker.
- **Testing:** Vitest, Cloudflare's Workers test tooling, React Testing Library where useful, and Playwright for browser flows.

Exact versions are selected and pinned in the foundation gate. Do not use unpinned `latest` versions in CI or independently choose incompatible Tiptap/Yjs versions in different packages.

### 8.2 Runtime topology

```text
Browser
  ├─ React app ← Cloudflare Workers Static Assets
  ├─ HTTPS API → App Worker
  │               ├─ Better Auth → D1
  │               ├─ authorization + page/database services → D1
  │               ├─ authenticated assets → private R2
  │               └─ transactional outbox → Queues
  └─ WebSocket → authenticated App Worker → Document Durable Object
                                             ├─ SQLite Yjs update log/checkpoints
                                             └─ durable projection/backup outbox

Queue consumer Worker
  ├─ Resend delivery + delivery-state recording
  ├─ revisioned text projections → D1 FTS5
  └─ document snapshots → R2

Scheduled Worker
  └─ outbox retry, retention cleanup, reconciliation, backup manifests
```

### 8.3 Source-of-truth boundaries

- **D1:** Users, sessions, workspace/page metadata, hierarchy, grants, invitations, database definitions/values/views, assets metadata, delivery state, and search projections.
- **Document Durable Object storage:** Canonical page-body Yjs state. A D1 JSON projection is not an independently editable copy.
- **R2:** File bytes and recoverable document snapshots/backups, not active ACL decisions.
- **Browser:** UI state and pending local changes; never canonical permissions.
- **Queues:** At-least-once job transport, not the only record that a critical task exists.
- **No distributed transaction is assumed** between D1, Durable Objects, R2, Queues, or Resend. Use outboxes, idempotency, explicit operation states, and repair jobs.

### 8.4 Cloudflare feasibility gates

**Gate G1 — authentication/runtime**

- Deploy registration, verification, login, password reset, and logout against a real staging D1 database.
- Measure hashing CPU/memory and verify the production Workers plan supports the selected parameters under load.
- Verify request-scoped bindings, auth adapter behavior, secure cookies, origin checks, email hooks, and password-reset failure behavior.
- D1 supports atomic batches but not arbitrary interactive transactions. Do not enable an ORM/auth interactive-transaction mode without actual support.
- Inspect the pinned library's token storage/replay behavior and adapt within supported APIs; do not claim hashing or single-use guarantees that the library does not provide.
- Record exact packages, compatibility flags/date, limitations, and measured results in an ADR.

**Gate G2 — collaboration/runtime**

- Deploy a two-browser Tiptap/Yjs prototype using a Durable Object.
- Prove read-only enforcement at protocol-message level, durable acknowledgement, reconnect/resync, hibernation/reinitialization, and deployment restart recovery.
- Prove initial synchronization from a viewer cannot submit a hidden content update. Yjs sync reply messages can contain mutations, not just explicit update messages.
- Prove session expiry/revocation and ACL changes invalidate live connections under the bound in section 9.
- Measure CPU, memory, message sizes, and storage costs at the reference load.
- Do not assume the standard Hocuspocus Node server runs unchanged on Workers. Use a validated Workers-native provider/server pairing or implement the documented Yjs protocol adapter behind a stable internal interface.
- If a compatible provider lacks durable acknowledgements, add an application protocol extension before using its state to display “Saved.”
- Record schema compatibility and server-side validation approach, including how malformed CRDT payloads are rejected without poisoning the canonical document.

**Gate G3 — data/query model**

- Validate D1 migrations, foreign keys, FTS5, atomic conditional writes, hierarchy authorization queries, and table filtering/sorting with realistic fixtures.
- Verify the proposed property-value model and indexes at 10,000 rows per database.
- Confirm authorization cannot become stale through replica reads. Start with primary-authoritative security reads; introduce replication only with explicit consistency rules.

**Gate rule:** G1–G3 must pass before the dependent production modules are finalized. If a gate fails, the lead records a revised design that still meets the product constraints, or asks the product owner for a scope decision. Do not silently introduce an external database or hosted collaboration service.

## 9. Collaboration, consistency, and authorization design

### 9.1 Document protocol

- Address each object with a server-derived stable document ID; client input never chooses an arbitrary internal object namespace.
- Validate session, Origin, live page state, schema version, and effective role before upgrading a connection.
- The object revalidates authoritative permission/session state before accepting content-changing messages and before sending newly protected state to a subscriber. A cached connection role alone is insufficient.
- Separate sync, document update, awareness, durable acknowledgement, and control/error messages in a versioned envelope.
- Assign a server sequence and client operation identity to accepted updates. Persist before acknowledgement and before broadcasting accepted content as durable.
- Duplicate/replayed operations are idempotent; acknowledgements identify which local updates are covered.
- Reject all mutation-bearing message paths from viewers; they may receive sync and send bounded awareness only.
- Validate allowed Yjs roots, body schema, asset/reference shape, size, and update structure before committing. Unknown/malformed updates do not mutate the canonical instance.
- Initial content is created through an idempotent authorized initialization operation, not a client-side empty check.

### 9.2 Storage and hibernation

- Persist a checkpoint plus incremental Yjs update log in object SQLite storage.
- Checkpoint after a configurable threshold, initially 100 updates or 1 MB of accumulated updates. Make checkpoint/log-truncation atomic within the object store.
- Serialize necessary connection attachments for hibernation recovery; reconstruct Yjs state from durable storage on wake.
- Awareness/cursors are ephemeral, bounded, and expire after disconnect/timeout. They are not stored as page content.
- Periodic maintenance must not accidentally keep idle objects awake indefinitely. Use hibernation-compatible events and alarms intentionally.
- Queue/projection/backup dispatch is recorded in a durable object outbox and retried after failure.

### 9.3 Revocation and hierarchy changes

- D1 is authoritative for grants, sessions, hierarchy, and trash state.
- Successful metadata/API mutations use current permissions within a conditional/atomic write path, not a check followed by an unrestricted later write.
- ACL/session mutations commit to D1, increment applicable authorization versions, and publish invalidations to affected active documents.
- **Bound:** Effective removal/downgrade or session revocation must stop live read/write access within 5 seconds of the successful mutation response. All new API requests/upgrades after that response use current authority.
- In-flight operations authorized before a revocation commit can complete within this explicitly bounded window; tests must exercise that race.
- Per-message/recipient revalidation prevents new data leakage while invalidation delivery is delayed. If the authority cannot be checked, fail closed rather than continue under an expired decision.
- Idle connections are closed/revalidated through a bounded lease/heartbeat strategy validated for hibernation and cost. Session expiry enforces the same bound.
- Owner hierarchy changes serialize per workspace through a validated coordinator or equivalent conditional-write design. A move is atomic for ancestry/ACL evaluation and cannot race into a cycle.
- Content references across pages do not change permissions; linked resources always reauthorize independently.
- Revocation cannot erase content already legitimately delivered to a device. Clear cached UI state on access loss and do not send further protected data.

### 9.4 Metadata and structured-table concurrency

- Use optimistic concurrency for page titles/metadata, cells, property schemas, and saved views.
- Mutation includes expected revision; server conditionally increments it and returns the new revision.
- A conflict returns the latest authorized value/revision and a `409 CONFLICT`; UI preserves the user's attempted value and lets them retry deliberately.
- Couple revision check, authorized state predicate, data mutation, and D1 outbox record in a supported atomic operation/batch. Do not assume `batch()` automatically aborts when a conditional update affects zero rows; dependent statements must be guarded by the successful operation marker.
- If multiple storage systems participate, acknowledge the completed authoritative portion and expose pending state for the rest; repair abandoned operations idempotently.

## 10. Logical data model

Final column names/types follow the chosen libraries; the following entities and invariants are mandatory. Use opaque IDs, UTC timestamps, foreign keys, and indexed tenant/resource lookups.

### 10.1 Identity and organization

- **Auth-managed user:** ID, canonical unique email, verified state, display name, timestamps.
- **Auth-managed credential account:** User reference, credential provider, password hash. Follow the library schema rather than placing passwords in application profile rows.
- **Auth-managed session:** User, revocable session secret/reference, expiry, timestamps; protect storage and never expose session credentials in logs.
- **Auth-managed verification/reset state:** Library-compatible expiry, consumption, and secret-storage semantics validated by G1.
- **Workspace:** ID, owner user ID, name, storage quota/usage, lifecycle state. Unique personal workspace per owner.
- **User preference:** Theme and display settings.

### 10.2 Pages and authorization

- **Page:** ID, workspace ID, parent page ID, kind, title, icon, position key, creator, timestamps, metadata revision, editor schema version, document generation, deletion state/batch ID.
- **Page ancestry:** Validated recursive adjacency queries or a closure table selected by G3. If a closure table is used: ancestor, descendant, depth, and workspace scope with atomic move maintenance.
- **Page grant:** Resource page, grantee user, viewer/editor role, grantor, timestamps, revision. Unique direct grant per page/user. No grants on row pages.
- **Invitation:** Page, inviter, normalized recipient email, role, token digest, expiry, state, accepted user, timestamps.
- **Favorite/recent:** User/page association plus sort or last-opened timestamp; current permissions checked on read.
- **Audit event:** Actor, action, resource ID, request ID, timestamp, minimal metadata for shares, moves, deletes, and account actions. No body/password/token payloads.

### 10.3 Databases

- **Database:** Page ID, schema revision, default view ID.
- **Property:** ID, database ID, type, name, position, configuration, revision, deletion metadata.
- **Property option:** Stable ID, property ID, label, color, order, deletion state.
- **Database row:** Row page ID, database ID, manual position, deletion metadata. Row page parent is its database page.
- **Property value:** Row ID, property ID, typed nullable scalar columns or bounded JSON as appropriate, cell revision, updated by/time. Unique row/property pair. No separate title-property value.
- **Multi-select membership:** Row/property/option associations or a validated indexed representation; enforce option ownership and uniqueness.
- **Database view:** ID, database ID, name, type=`table`, validated configuration JSON, revision, timestamps.

Use normalized typed values where required for indexes, sort, and filter. Avoid storing the entire database as a giant Tiptap node or one JSON blob. Validate that row, property, and option belong to the same database in every mutation.

### 10.4 Storage and operations

- **Asset:** ID, workspace/page owner, R2 key, original filename, media type, byte size, upload state, reservation expiry, creator, timestamps.
- **Search projection:** Page ID, source document generation/sequence, title revision, extracted plain text, indexed time, and FTS5 document reference.
- **Operation/idempotency record:** Actor, operation key, request digest, result reference, state, expiry. Same key with different payload is rejected.
- **D1 outbox:** Event ID, type, resource, source revision, protected payload/reference, attempts, available time, completion state.
- **Email delivery:** Event ID, recipient, template, provider ID, acceptance/delivery state, attempt metadata, expiry.
- **Backup manifest:** Scope, snapshot keys, document generation/sequence, checksums, D1 restore reference/export, creation time, retention class.
- **Document object storage:** Checkpoints, update sequence/log, schema version, document generation, deduplication state, and pending projection/backup events.

### 10.5 Integrity and indexing rules

- Index page children by workspace/parent/order; grants by grantee/page; invitations by digest/recipient/state; rows by database/order; typed cells by property/value/row.
- Include workspace/resource predicates in every tenant-scoped query. Multi-column constraints or explicit guards prevent cross-workspace parent/reference assignments.
- Uniqueness constraints enforce provisioning, grant upserts, property values, and idempotency.
- Keep large document bodies/attachments out of D1 rows; search text is a bounded derived projection.
- Use cursors with stable tie-breakers for lists and row queries; validate sort/filter cursors against the current query definition.
- Schema migrations are append-only after merge and must be tested on populated databases.

## 11. API and shared contracts

### 11.1 Cross-cutting conventions

- Auth endpoints live at `/api/auth/*` using the pinned library's documented contract.
- Application endpoints live at `/api/v1/*`; collaboration upgrade route is `/collab/pages/:pageId`.
- Shared Zod schemas/types define requests, responses, errors, roles, page kinds, property types, filters, and protocol messages.
- Application success envelope: `{ data, meta?: { nextCursor, requestId } }`.
- Error envelope: `{ error: { code, message, fieldErrors?, requestId } }`.
- Standard errors: `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR`, `CONFLICT`, `RATE_LIMITED`, `LIMIT_EXCEEDED`, `SCHEMA_UNSUPPORTED`, `DEPENDENCY_UNAVAILABLE`.
- Use 401 for missing/invalid session; 404 for an inaccessible resource; 403 for a prohibited action on a resource the user may already read; 409 for revisions; 422 for input validation; 429 with retry guidance for limits.
- Non-idempotent creates/acceptance/export-job requests accept `Idempotency-Key`; scope it to actor and operation. Retain deduplication results for at least 24 hours.
- Page/database writes include expected revision where applicable. Authorization is always server-side.
- Default list page size: 50; maximum: 100. Validate maximum lengths, recursion, filter complexity, and request sizes.
- Private authenticated JSON, files, and exports use `Cache-Control: private, no-store` initially. Static hashed assets may be publicly cached.

### 11.2 Endpoint inventory

The contracts owner freezes precise request/response schemas before parallel consumers integrate.

**Identity and navigation**

- `GET /me` — current user, own workspace summary, settings.
- `PATCH /me` — allowed profile/preference changes.
- `GET /workspaces/:workspaceId/tree?parentId=...` — authorized children only.
- `GET /shared`, `GET /recent`, `GET /favorites` — permission-filtered navigation.
- `PUT /favorites/:pageId`, `DELETE /favorites/:pageId`.

**Pages**

- `POST /pages` — create note/database/eligible child; provision body idempotently.
- `GET /pages/:pageId` — authorized metadata/capabilities; body synchronizes separately.
- `PATCH /pages/:pageId` — title/icon metadata with revision.
- `POST /pages/:pageId/move-preview`, `POST /pages/:pageId/move`.
- `POST /pages/:pageId/duplicate` — single-note duplication operation.
- `POST /pages/:pageId/trash`, `POST /pages/:pageId/restore`.
- `DELETE /pages/:pageId` — owner permanent purge, asynchronously tracked if necessary.
- `GET /trash`, `GET /operations/:operationId`.
- `GET /pages/:pageId/export?format=markdown|json` — coherent current authorized body snapshot.

**Sharing**

- `GET /pages/:pageId/access` — effective capabilities; detailed grant list only for owner.
- `POST /pages/:pageId/invitations`.
- `POST /invitations/:invitationId/resend`, `DELETE /invitations/:invitationId`.
- `GET /invitations/lookup?token=...` — minimal landing data; redact token from logs.
- `POST /invitations/accept` — token in body, verified account match.
- `PATCH /pages/:pageId/grants/:userId`, `DELETE /pages/:pageId/grants/:userId`.

**Databases**

- `GET /databases/:databaseId` — schema, options, and authorized view definitions.
- `POST /databases/:databaseId/properties`.
- `PATCH /databases/:databaseId/properties/:propertyId`.
- `DELETE /databases/:databaseId/properties/:propertyId`.
- `POST /databases/:databaseId/properties/:propertyId/restore`.
- Property-option add/update/delete routes nested under the property, with schema revisions.
- `POST /databases/:databaseId/query` — bounded filter/sort/cursor request.
- `POST /databases/:databaseId/rows`.
- `PATCH /databases/:databaseId/rows/:rowId/cells/:propertyId`.
- `POST /databases/:databaseId/rows/:rowId/trash`, `POST /databases/:databaseId/rows/:rowId/restore`.
- Row title updates use the page metadata endpoint; row body uses the document protocol.
- View create/update/delete routes under `/databases/:databaseId/views`.
- `POST /databases/:databaseId/export` — CSV query/export, with bounded synchronous output or tracked async operation.

**Files and utilities**

- `POST /pages/:pageId/assets` — reserve upload.
- `PUT /assets/:assetId/content` — bounded authenticated upload.
- `POST /assets/:assetId/finalize`, `DELETE /assets/:assetId`.
- `GET /assets/:assetId/content` — authenticated fetch/download.
- `GET /search?q=...&cursor=...`.
- `POST /webhooks/resend` — signed provider event verification, not cookie authentication.
- `GET /health` — minimal liveness; deeper readiness endpoints are protected.

### 11.3 Shared internal interfaces

- `authorize(actor, resource, action)` → effective capabilities and authorization revision/source information.
- `createPage(input, operationId)` → page metadata plus document initialization status.
- `DocumentProvider` → connect/disconnect, connection state, awareness, durable acknowledgement, and protocol errors.
- `getDocumentSnapshot(pageId, expectedGeneration?)` → coherent Yjs/JSON/plain-text snapshot with source sequence and schema version.
- `enqueueEmail(event)` → durable email-event identity, not a claim of delivery.
- `DatabaseQuery` → typed filters/sorts/cursor with deterministic semantics.
- `AssetReference` → asset ID and presentation attributes, never a permanent public storage URL.

## 12. Security, privacy, and operational requirements

### 12.1 Application controls

- Enforce tenant isolation on every read/write, search, attachment, export, and WebSocket path.
- Maintain a single permission service; domain modules must not implement incompatible local role checks.
- Use parameterized SQL and strict input schemas; do not interpolate filter expressions or property IDs as unchecked SQL.
- Apply CSP, safe URL handling, HTML sanitization, secure cookies, no-sniff headers, and frame restrictions appropriate to the app.
- Keep secrets in Cloudflare secrets, never frontend bundles or committed env files.
- Validate webhook signatures and replay handling. Rate-limit auth, invite, search, uploads, and WebSocket connection/message paths.
- Suggested initial auth limits: 5 failed logins per account/15 minutes plus IP-level controls; 3 verification/reset sends per account/hour and a 60-second resend cooldown. Avoid permanent account lockout and tune limits with observed legitimate use.
- Rate-limit invitations to 50 per owner/day initially; provide deployment-level configurable overrides.
- Do not fetch arbitrary external URLs server-side for previews/imports in V1.
- Treat editor content as user data; prevent client node attributes from becoming trusted permissions or SQL/API destinations.

### 12.2 Logging and analytics

- Structured logs include request ID, route/event name, status, duration, and nonsecret resource identifiers as needed.
- Never log passwords, auth/reset/invite tokens, session cookies, full document content, full email payloads, or file bytes.
- Metrics: API latency/error rate, auth failures, durable-save latency/failures, live sockets, queue age/retries, email outcomes, index lag, storage growth, and backup freshness.
- Product events: verification completed, first page created, first durable edit, database created, invite sent/accepted, export completed. Avoid titles/body text and recipient addresses in analytics.
- Use Cloudflare-native observability initially; log sampling and retention are configured by environment.

### 12.3 Data retention and recovery

- Trash retention: 30 days. Abandoned upload reservations: 24 hours.
- Purge expired invitation/reset-sensitive outbox payloads promptly; retain only minimal nonsecret delivery metadata as needed.
- Daily D1 export/backup plus available D1 Time Travel. Actual Time Travel retention depends on plan; verify before launch.
- Continuous local document durability in Durable Object storage plus versioned R2 document backups at least every 15 minutes while dirty.
- Keep daily backup manifests for 30 days initially; lifecycle-expire superseded objects according to that policy.
- **Recovery objectives:** RPO 0 for acknowledged edits during normal object restart/deployment; disaster-recovery RPO ≤15 minutes for document snapshots and ≤24 hours for independent D1 exports, with finer D1 recovery when Time Travel is available. RTO target ≤4 hours for the launch dataset.
- A recovery runbook reconciles D1 metadata/permissions with document snapshots and assets. Backups are not falsely described as one cross-service atomic snapshot.
- Restore defaults fail closed for grants/sessions; never resurrect revoked access blindly from an old backup. Invalidate sessions and reconcile newer security events before reopening service.
- Exercise recovery in staging, including a deliberately stale search index and orphan/missing asset references.
- User-visible version history is separate from operational backups and remains P1.

## 13. Performance, limits, and scale envelope

These are initial product limits and validation targets, not statements of Cloudflare's platform maximums.

- 100 simultaneously active users in the initial load test; 20 concurrent editors on one document.
- 5,000 pages per workspace, including row pages; 10,000 rows per database is a separate stress-test fixture and an upper database cap when workspace quota is configured higher.
- 20 hierarchy levels; 50 properties per database; 20 saved views per database.
- 1 MB maximum serialized rich-text JSON body, excluding binary assets; benchmark approximately 100,000 characters/500 blocks within this bound.
- 5 MB maximum compacted Yjs state at launch; bound protocol frames at 256 KB with chunked initial sync for larger documents. Test both encoded and decoded resource limits.
- 20 MB per uploaded file; 1 GB default workspace storage.
- 100 rows per API result page; 10 filter clauses; 3 sort keys; 10,000 rows per CSV export.
- p95 ordinary metadata API latency ≤400 ms under reference load, excluding file transfer and password hashing.
- p95 database query/search latency ≤800 ms at fixture scale, including authorization checks.
- Reference browser profile: current stable Chromium on a 4-core laptop, 20 Mbps connection, 50 ms network RTT; run additional mobile usability checks and Safari/Firefox smoke tests.
- Benchmark from at least two geographic regions and report latency separately; document placement means worldwide clients will not share identical latency.
- Record cost per 1,000 active-user hours and per 1,000 document-edit sessions using actual request, CPU, DO duration/storage, D1, R2, queue, and email usage. Establish deployment budget alerts after measurement; no unverified fixed monthly cost claim.
- If limits are exceeded, reject explicitly with actionable UI and preserve existing content. Never silently truncate a document or export.

## 14. Repository structure and ownership boundaries

```text
apps/
  web/                         React application and feature routes
    src/features/
      auth/
      workspace/
      editor/
      databases/
      sharing/
      files/
      search/
  api/                         HTTP entrypoint, composition, middleware
  collab/                      Document Durable Object and protocol handlers
  jobs/                        Queue consumers, cron, webhook processing
packages/
  contracts/                   Shared schemas, DTOs, error/protocol definitions
  db/                          Drizzle schemas, queries, migrations, fixtures
  auth/                        Auth configuration and integration boundary
  permissions/                 Central effective-access service
  domain/                      Page/database/asset services by subdirectory
  editor-schema/               Shared nodes, validation, migrations, extraction
  collaboration-client/        Provider adapter and acknowledgement state
  ui/                          Reusable accessible primitives and tokens
  email/                       Templates and delivery contracts
tests/
  integration/
  e2e/
  load/
docs/
  adr/
  contracts/
  runbooks/
plan.md
```

This is a logical package layout. The frontend and API can deploy as one Worker with static assets; the collaboration class and jobs may deploy separately with explicit bindings. Package boundaries do not require independent network services.

## 15. Multi-agent execution protocol

### 15.1 Coordination rules

1. Assign one integration lead who owns shared contracts, dependency decisions, root config, migration numbering, and final merges.
2. Each task has one responsible agent, its own branch/worktree, explicit owned paths, dependencies, and acceptance evidence.
3. Agents may read the entire repository but edit only assigned paths unless the lead coordinates a cross-boundary change.
4. Freeze shared contracts and create typed mocks before dependent frontend/backend agents diverge.
5. Only the data owner integrates migrations; domain agents propose schema patches through that owner. Never generate competing migrations against different schemas.
6. Root manifests, lockfile, Wrangler bindings, and CI workflow changes are lead-owned. Agents request dependency/config changes rather than independently rewriting them.
7. Small integration PRs should contain one coherent task or vertical slice. Each PR references requirement/task IDs and reports tests, migrations, assumptions, and remaining issues.
8. No agent may substitute a different auth system, editor, database, sharing model, or collaboration protocol without an ADR and lead review.
9. Integrate frequently into a working mainline. Use feature flags for incomplete UI routes and runtime capabilities; do not merge placeholders as completed P0 requirements.
10. Tests and security checks travel with the feature; the QA agent validates integration rather than inheriting all testing at the end.

### 15.2 Suggested agent lanes

- **Lead/integration:** Foundation, contracts, ADRs, dependency coordination, release integration.
- **Data/access:** D1 model/migrations, permission service, hierarchy invariants, search query authorization.
- **Identity/email:** Authentication, account UX, templates, delivery lifecycle.
- **Workspace:** Page services, hierarchy/navigation, lifecycle, favorites/recents.
- **Editor/realtime:** Editor schema, Tiptap UX, provider, document objects, durable saves.
- **Databases:** Structured model/services and grid/row-page UI; can split backend and frontend after contracts freeze.
- **Files/search:** Upload/storage workflow, search projections, exports.
- **Quality/platform:** CI, deployment, observability, load/recovery checks, cross-feature browser tests.

A single lane may execute sequential tasks. Parallelism is safe only after listed contract dependencies are merged. These are assignments for future implementation; this PRD does not assume those agents have already run.

## 16. Task backlog

Sizes are relative: **S** = narrow change, **M** = bounded subsystem, **L** = substantial feature, **XL** = split into smaller implementation PRs after the spike. They are not calendar estimates.

### T01 — Repository and deployment foundation

- **Owner:** Lead/integration. **Size:** M. **Depends on:** None.
- **Scope:** pnpm workspace, TypeScript/lint/format config, package layout, React shell, Worker API skeleton, Wrangler environments, binding types, local development scripts, CI skeleton.
- **Owns:** Root config, `apps/api` composition, infrastructure config, initial package manifests.
- **Deliverables:** Working local web/API, staging deploy, env example without secrets, contributor setup guide.
- **Done when:** Fresh checkout installs with frozen lockfile, typechecks/builds, applies an initial local migration, and deploys a health endpoint and SPA deep link to staging.

### T02 — Cloudflare compatibility spikes and ADRs

- **Owner:** Lead with identity, data, and realtime lane assignments. **Size:** L. **Depends on:** T01.
- **Scope:** G1 auth/hash/D1 behavior; G2 collaboration durable save/hibernation/protocol; G3 queries/transactions/hierarchy.
- **Owns:** Isolated spike code and `docs/adr`; each spike has one named implementer.
- **Deliverables:** Runnable deployed proofs, test results, selected package versions, protocol/storage decisions, cost observations.
- **Done when:** Every gate in section 8.4 has evidence or a documented owner-approved resolution. Production work cannot treat an unresolved gate as passed.

### T03 — Shared contracts and fixtures

- **Owner:** Lead/contracts. **Size:** M. **Depends on:** T01; final protocol/schema choices from T02.
- **Scope:** DTOs, schemas, capability definitions, errors, property/filter semantics, provider interface, event envelopes, test factories, and API examples.
- **Owns:** `packages/contracts`, `docs/contracts`.
- **Deliverables:** Validated contract package and typed mock handlers for parallel UI work.
- **Done when:** Frontend/server compile against the same contracts; invalid examples fail validation; response/error examples exist for each endpoint family.

### T04 — D1 schema, migrations, and repositories

- **Owner:** Data/access. **Size:** L. **Depends on:** T02, T03.
- **Scope:** Entities/indexes in section 10, library-generated auth schema, atomic operation patterns, outbox/idempotency storage, realistic fixtures.
- **Owns:** `packages/db`.
- **Deliverables:** Ordered migrations, typed repositories, fixture loaders, migration/recovery notes.
- **Done when:** Empty and populated staging DB migrations pass; constraints reject cross-workspace parents, duplicate workspaces, and invalid row/property relations; query benchmarks meet initial targets or have approved remediation.

### T05 — Central authorization service

- **Owner:** Data/access. **Size:** L. **Depends on:** T04.
- **Scope:** Owner/direct/inherited role resolution, trashed ancestors, row inheritance, action capabilities, primary-authoritative queries, authorization versioning/invalidation contract.
- **Owns:** `packages/permissions`.
- **Deliverables:** Shared service and role/ancestor test fixtures.
- **Done when:** Permission suite covers every role, multiple grants, moves, deleted ancestors, row rules, and hidden-resource behavior; domain agents use this service.

### T06 — Authentication backend and provisioning

- **Owner:** Identity/email. **Size:** L. **Depends on:** T02, T03, T04.
- **Scope:** Auth configuration, email/password lifecycle, sessions/origin protections, abuse limits, verified-account gating, idempotent workspace provisioning.
- **Owns:** `packages/auth`, auth route module.
- **Deliverables:** Auth API, durable email hook integration contract, provisioning service, failure/replay tests.
- **Done when:** J1 account portion and J5 work against staging; hashing/runtime budgets pass; session invalidation events are available to realtime; D1 partial failures have tested recovery.

### T07 — Email templates and durable delivery

- **Owner:** Identity/email or a separate email agent. **Size:** M. **Depends on:** T03, T04.
- **Scope:** Verification/reset/invitation/password-change templates, queue consumer, outbox reconciliation, idempotency, verified webhooks, dead-letter handling, payload expiry.
- **Owns:** `packages/email`, email-related `apps/jobs` modules.
- **Deliverables:** Previewable templates, provider adapter, delivery-state processing, configured staging sender.
- **Done when:** Resend test delivery/bounce cases work; duplicate jobs/webhooks are safe; retry exhaustion is visible; sensitive tokens are absent from logs.

### T08 — UI primitives and authentication screens

- **Owner:** Frontend identity/UI. **Size:** M. **Depends on:** T03; integrates T06/T07.
- **Scope:** Design tokens, accessible primitives, themes, auth/settings forms, verification/resend/reset states, route guards.
- **Owns:** `packages/ui`, `apps/web/src/features/auth`.
- **Deliverables:** Responsive auth flow and shared shell primitives.
- **Done when:** Real signup-to-login and reset flows pass keyboard and mobile smoke checks; generic responses and actionable validation are correct.

### T09 — Page and hierarchy services

- **Owner:** Workspace backend. **Size:** L. **Depends on:** T04, T05, T06.
- **Scope:** Page CRUD, metadata revisions, safe moves/preview, ordering, subtree lifecycle, favorites/recents, note duplication orchestration.
- **Owns:** `packages/domain/pages`, page API module.
- **Deliverables:** Page endpoints and collaboration initialization/snapshot integration boundary.
- **Done when:** J2 backend passes including concurrent moves, permissions changing on move, trash/restore, and idempotent create/duplicate. Asset-copy duplication finalizes with T17.

### T10 — Workspace shell and navigation

- **Owner:** Workspace frontend. **Size:** L. **Depends on:** T03, T08; integrates T09.
- **Scope:** Sidebar tree, safe breadcrumbs, page route, shared/recent/favorites, move UI, trash UI, title editing, responsive shell.
- **Owns:** `apps/web/src/features/workspace`.
- **Deliverables:** Navigable application using real API and capability-aware controls.
- **Done when:** J2 works end-to-end with no unauthorized tree prefetch; stale title updates preserve user intent; keyboard movement alternatives work.

### T11 — Shared editor schema and Tiptap UX

- **Owner:** Editor. **Size:** L. **Depends on:** T02, T03, T08.
- **Scope:** Supported nodes, schema validation/migrations, slash menu, toolbar, simple tables, links, blocks, safe paste, accessibility.
- **Owns:** `packages/editor-schema`, editor UI components.
- **Deliverables:** Versioned schema package, editor fixture harness, serialization/extraction utilities.
- **Done when:** EDIT and STABLE behaviors pass fixture/component tests; old-schema guard prevents destructive writes; custom nodes have export fallbacks.

### T12 — Durable Object collaboration backend

- **Owner:** Realtime backend. **Size:** XL. **Depends on:** T02, T03, T04, T05, T06, T11 schema.
- **Scope:** Protocol, sync, mutation validation, viewer restrictions, persistent update log, durable ACK, checkpoints, hibernation, revocation, presence, outbox.
- **Owns:** `apps/collab`.
- **Deliverables:** Production document object and server integration tests.
- **Done when:** Concurrent edits converge; acknowledged edits survive forced restarts; viewer sync-message attacks fail; invalidation/session expiry meet the 5-second bound; malformed updates leave canonical state intact.

### T13 — Collaboration provider and editor integration

- **Owner:** Editor/realtime frontend. **Size:** L. **Depends on:** T10, T11, T12.
- **Scope:** Provider adapter, one-time initialization, durable save indicator, cursor/presence UI, reconnect/backoff, local recovery export, metadata/body save aggregation.
- **Owns:** `packages/collaboration-client`, editor route integration.
- **Deliverables:** Working shared editor in the application.
- **Done when:** J1 editing, J4 co-editing, and J6 pass with two independent browser contexts and a real staging Worker.

### T14 — Sharing backend

- **Owner:** Sharing/backend. **Size:** L. **Depends on:** T04, T05, T06, T07, T09.
- **Scope:** Invitation lifecycle, email-match acceptance, direct grants, role changes, access summaries, outbox invalidation.
- **Owns:** `packages/domain/sharing`, sharing API module.
- **Deliverables:** Sharing endpoints with replay/race coverage.
- **Done when:** Invite acceptance/resend/revoke races are safe; grant changes obey inheritance; wrong-email acceptance fails; downgrade/revocation integrates with T12.

### T15 — Sharing UI and guest experience

- **Owner:** Sharing frontend. **Size:** M. **Depends on:** T08, T10, T14; integrates T13.
- **Scope:** Share dialog, inherited-source explanation, invitation landing, auth return path, viewer states, access-lost handling.
- **Owns:** `apps/web/src/features/sharing`.
- **Deliverables:** Complete owner/invitee flow.
- **Done when:** J4 passes for new and existing accounts; a remaining ancestor grant is explained accurately; guest navigation leaks no inaccessible metadata.

### T16 — Structured database backend

- **Owner:** Databases backend. **Size:** XL. **Depends on:** T03, T04, T05, T09.
- **Scope:** Property/options CRUD, row lifecycle, typed validation, per-cell revisions, saved views, full-dataset queries, row-page mapping, CSV export.
- **Owns:** `packages/domain/databases`, database API module.
- **Deliverables:** Database endpoints, fixture datasets, query/concurrency tests.
- **Done when:** DB requirements pass at fixture scale; filter/sort/cursor semantics are deterministic; same-cell conflicts are visible; all row/export access inherits correctly.

### T17 — Asset lifecycle and upload UI

- **Owner:** Files. **Size:** L. **Depends on:** T04, T05, T09, T11.
- **Scope:** R2 private access, quota reservations, upload/finalize/cleanup, file/image node integration, asset copy for note duplication.
- **Owns:** `packages/domain/assets`, files API/job modules, `apps/web/src/features/files`.
- **Deliverables:** End-to-end upload/download with authorized editor blocks.
- **Done when:** FILE requirements pass for quota races, invalid types, interrupted uploads, duplicate finalize, copying, and revoked downloads.

### T18 — Database grid, row pages, and linked views

- **Owner:** Databases frontend. **Size:** XL. **Depends on:** T08, T10, T11, T16; row bodies integrate T13.
- **Scope:** Typed cells, virtualized table, properties, saved views, filter/sort controls, conflicts, row detail panel, linked-view node.
- **Owns:** `apps/web/src/features/databases`; linked-node UI registered through editor extension interface.
- **Deliverables:** Complete J3 flow.
- **Done when:** Keyboard navigation and all property types work; row/property errors retain input; unauthorized linked targets show no title/data; refreshed cells converge within 5 seconds.

### T19 — Search indexing and search UI

- **Owner:** Search. **Size:** L. **Depends on:** T04, T05, T09, T11, T12; UI integrates T10.
- **Scope:** Document projection consumer, source revision ordering, FTS5 queries, live ACL filtering, search modal, reindex operation.
- **Owns:** Search domain/job modules and `apps/web/src/features/search`.
- **Deliverables:** Authorized title/body search and rebuild tooling.
- **Done when:** Shared/revoked/deleted cases pass with intentionally stale indexes; no private counts/snippets leak; normal index lag and query latency meet targets.

### T20 — Page export and lifecycle reconciliation

- **Owner:** Data utilities. **Size:** M. **Depends on:** T09, T11, T12, T17.
- **Scope:** Authorized coherent Markdown/JSON snapshots, custom-node fallbacks, orphan document/asset repair, page/document initialization retry.
- **Owns:** Export/repair domain and job modules.
- **Deliverables:** Page exports, safe repeatable reconciliation jobs.
- **Done when:** Mixed-content export is readable and versioned; no source asset URLs bypass authorization; injected partial failures converge without duplicate pages or orphaned permanent storage.

### T21 — Production operations, backups, and observability

- **Owner:** Quality/platform. **Size:** L. **Depends on:** T01, T04, T07, T12, T17.
- **Scope:** Environment isolation, secrets, deploy workflow, queue/DLQ configs, alarms/metrics, backup manifests, restore procedures, retention jobs.
- **Owns:** Lead-approved infrastructure paths, operations modules, `docs/runbooks`.
- **Deliverables:** Deploy/rollback/recovery runbooks and dashboard/alert configuration.
- **Done when:** Staging restore drill meets declared RPO/RTO; logs are redacted; old/new clients survive compatible deployments; incompatible schema clients are safely blocked.

### T22 — Cross-feature verification and launch

- **Owner:** Quality/platform with integration lead. **Size:** L. **Depends on:** T06–T21 completed for P0 scope.
- **Scope:** Critical browser flows, authorization matrix, failure injection, performance/load, accessibility checks, production smoke checklist.
- **Owns:** `tests/e2e`, `tests/load`, release evidence and focused integration fixes by feature owner.
- **Deliverables:** Launch candidate, measured results, resolved blockers, documented residual P1 issues.
- **Done when:** Every section 18 release criterion passes and all P0 requirements have linked acceptance evidence.

## 17. Milestones and safe parallel schedule

### M0 — Foundation and technical risk retired

- Execute T01, then parallel G1/G2/G3 spike work within T02.
- Draft T03 during spikes; freeze it when their decisions are recorded.
- Complete T04 and T05 before production domain authorization work.
- **Exit:** Deployable skeleton, passing feasibility gates, approved schema/protocol/contracts.

### M1 — Private notes vertical slice

- Parallel tracks: T06 + T07 + T08; T09 + T10; T11 + T12.
- Tasks may use contract mocks, but “done” requires real dependency integration.
- Integrate T13 after the editor, workspace, auth, and realtime pieces are ready.
- **Exit:** Verified user can create a private page, edit, reload, reconnect, organize, and recover it from trash.

### M2 — Sharing and structured data

- Parallel tracks: T14/T15 sharing; T16/T18 databases; T17 files; T19 search.
- Start T20 as snapshot/asset interfaces stabilize; T21 operations proceeds alongside feature integration.
- **Exit:** Two users can accept invitations, co-edit, use shared structured tables, upload assets, and search only their accessible content.

### M3 — Release hardening

- Finish T20/T21, execute T22, fix failures in their owning lanes.
- **Exit:** Production-capable release with recovery evidence and all launch criteria met.

**Critical path:** Foundation → feasibility/contracts → data/permissions → auth/pages/editor schema → persistent realtime → provider integration → cross-feature release verification. Structured databases are a second substantial path and should start as soon as their data/API contracts are stable.

## 18. Verification strategy and definition of done

### 18.1 Test layers

- **Unit:** Permission resolution, typed value validation, filter compilation, revision logic, token/email helpers, schema migrations, pure serializers.
- **Workers integration:** Realistic D1/DO/R2/Queue behavior using Cloudflare test tooling; validate actual deployed behavior where local emulation differs.
- **Browser E2E:** J1–J6 with independent browser contexts for owner/editor/viewer/outsider.
- **Protocol tests:** Read-only sync attacks, malformed payloads, stale schema, duplicate updates, reordered delivery, reconnect, checkpoint recovery, unauthorized awareness/presence spoofing.
- **Failure injection:** D1 conditional-write conflict, R2 upload without finalize, queue duplicate/out-of-order events, Resend timeout, DO restart before/after acknowledgement, revoke during edit/export, stale search projection.
- **Load:** Document collaboration, authorization checks at fan-out, large table queries, search, and signup/hash budgets.
- **Accessibility/manual:** Keyboard and screen-reader core flows, mobile editing, Safari/Firefox smoke tests.

### 18.2 Required permission cases

- Outsider guesses page, database, row, property, asset, view, operation, and export IDs.
- Viewer calls editor mutations directly and submits mutation-bearing WebSocket sync replies.
- Editor attempts to grant access, move existing pages, or delete a note subtree.
- Guest follows an internal link/embed to an unshared target.
- Owner moves a subtree across sharing boundaries while guests are connected.
- Direct grant removed while ancestor grant remains; ancestor editor downgraded while child editor remains.
- Parent trashed with a directly shared descendant.
- Session revoked/expired while an idle viewer is connected and another user later edits.
- Search index still contains content after revocation/deletion.
- Client submits a foreign database's property/option ID or changes immutable workspace/owner fields.

### 18.3 Per-task definition of done

- Acceptance criteria and mapped requirement IDs are satisfied.
- Types, lint, relevant unit/integration tests, and build pass.
- Sensitive server behavior has negative authorization tests.
- UI includes loading, empty, validation, conflict, denied, and failure states as applicable.
- Migrations/config changes are coordinated and documented.
- No secrets or private fixture data committed; logs follow redaction policy.
- Necessary API/schema changes are reflected in contracts and docs.
- Agent handoff includes changed paths, verification commands/results, integration notes, and known limitations.

### 18.4 V1 launch checklist

- [ ] G1, G2, and G3 evidence approved; dependency versions and runtime settings pinned.
- [ ] J1–J6 pass on staging with real Cloudflare resources.
- [ ] All P0 AUTH/PAGE/EDIT/STABLE/DB/SHARE/FILE/UTIL requirements have acceptance evidence.
- [ ] Authorization and revocation tests pass across HTTP, WebSockets, search, exports, and assets.
- [ ] Concurrent editing never loses acknowledged updates in restart/reconnect tests.
- [ ] Viewer/editor distinctions hold against direct API/protocol calls.
- [ ] Resend domain and SPF/DKIM configuration verified; sender/DMARC policy reviewed; delivery/retry/bounce flows tested.
- [ ] Production resource bindings and secrets are isolated from staging/local environments.
- [ ] Backup restore and failed-migration/deployment rollback drills completed.
- [ ] Performance and cost measurements recorded against section 13 targets.
- [ ] Critical keyboard, mobile, and accessibility journeys pass.
- [ ] No open release-blocking data-loss, account-access, or cross-tenant defects.
- [ ] Support contact, privacy/retention explanation, operational ownership, and incident procedures are available.

## 19. Risks and mitigation ownership

- **Cloudflare/runtime incompatibility:** G1/G2 before dependent code; lead owns ADR and resolution.
- **Authentication cost or D1 partial operations:** Measure deployed hashing and test reset/provisioning failure paths; identity/data owners.
- **CRDT state corruption or premature saved indicators:** Persist-before-ACK protocol, safe schema validation, restart tests; realtime owner.
- **Revocation leaks on long-lived sockets:** Per-message/subscriber revalidation, invalidation plus bounded leases, session-aware tests; access/realtime owners.
- **Confusing inherited permissions:** Simple strongest-grant semantics, no V1 deny rules, clear inherited-source UI; sharing owner.
- **Structured tables under-scoped as editor tables:** Distinct data model/UI and dedicated T16/T18 work; database owner.
- **D1 query growth:** Real fixture benchmarks, typed indexes, bounded query complexity, cursor pagination; data/database owners.
- **Cross-store inconsistency:** Operation states, outboxes, idempotency, reconciliation, and recovery manifests; platform/domain owners.
- **Agent merge conflicts or incompatible assumptions:** Contract freeze, path ownership, single migration/config owner, frequent integration; lead.
- **Scope expansion toward full Notion parity:** P0 acceptance gates and explicit P1/P2 backlog; product owner/lead.

## 20. Decisions to confirm before production launch

The defaults in this document remain the implementation baseline until changed.

1. Final product name, application domain, sender identity, and support address.
2. Acceptance of real-time co-editing as P0 and its associated implementation effort.
3. Acceptance of personal-workspace ownership with page-level guests for V1.
4. Acceptance of authenticated-only sharing and public publishing as P1.
5. Production Cloudflare plan, Resend plan, usage quotas, budget thresholds, and account access for deployment.
6. Whether 30-day trash/backup retention and the stated disaster-recovery objectives fit expected use.
7. Final design direction; default is a clean, restrained document-focused interface with light/dark support.

These decisions do not prevent foundation/spike work. Production credentials, domains, and paid infrastructure access are external prerequisites for launch.

## 21. Copy-ready agent assignment template

```text
Task: <Txx — title>
Read: plan.md, relevant ADRs, shared contracts, and repository instructions.
Goal: <user-visible outcome and mapped requirement IDs>
Dependencies: <merged tasks/contract versions>
Owned paths: <explicit files/directories>
Inputs: <APIs, mocks, schema package, environment bindings>
Required behavior: <requirements and edge cases from this PRD>
Acceptance: <specific automated/manual checks>
Coordination: Ask the lead for contract, migration, root dependency, or binding changes.
Deliver: Small implementation PR(s), test evidence, setup/migration notes, and handoff.
Do not mark done: Until the real dependency integration and acceptance checks pass.
```

## 22. Reference documentation

Official documentation reviewed while preparing this PRD. Revalidate exact package APIs, limits, licensing, and runtime support when pinning dependencies; documentation examples are not proof of deployed compatibility.

- Tiptap repository: https://github.com/ueberdosis/tiptap
- Tiptap Collaboration extension, history, and schema handling: https://tiptap.dev/docs/editor/extensions/functionality/collaboration
- Tiptap collaboration architecture overview: https://tiptap.dev/docs/collaboration/getting-started/overview
- Cloudflare Workers Static Assets: https://developers.cloudflare.com/workers/static-assets/
- Cloudflare Durable Objects WebSockets and hibernation: https://developers.cloudflare.com/durable-objects/best-practices/websockets/
- Cloudflare D1 SQL/FTS5 support: https://developers.cloudflare.com/d1/sql-api/sql-statements/
- Cloudflare D1 Time Travel and backups: https://developers.cloudflare.com/d1/reference/time-travel/
- Better Auth email/password, verification, and reset behavior: https://www.better-auth.com/docs/authentication/email-password
- Better Auth Drizzle adapter: https://www.better-auth.com/docs/adapters/drizzle
- Resend with Cloudflare Workers: https://resend.com/docs/send-with-cloudflare-workers

**Immediate next step:** Assign T01 to the integration lead. Once staging/local foundations are working, run the three T02 feasibility spikes in parallel, freeze T03 contracts, and begin the independent implementation lanes above.
