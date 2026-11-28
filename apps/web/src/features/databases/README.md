# Structured databases

Database pages render the shared `DatabaseTable`; linked editor nodes reuse it and independently
authorize their targets. `DatabaseCell` is shared by the grid and row property list. The API is typed
through `@renote/contracts`, and filters/sorts run on the server before pagination.

## Available

- Virtualized TanStack table with paginated rows and three-second foreground polling.
- Typed cell editing, validation, optimistic cache updates, and explicit same-cell conflict choices.
- Property creation/rename/type changes (when empty), deletion/restoration, and option labels/colors.
- Saved view creation/copy/rename/deletion, AND filters, sorts, and column order/width/visibility.
- Row creation/manual move-up/trash/recovery, full row pages and a preview dialog with document body.
- Authorized database/view picker and reference-only linked database blocks.
- Server-side CSV export using the effective query and visible column order.

## Remaining acceptance work

This is not yet the full FE-15–FE-18 acceptance scope:

- Spreadsheet-style arrow/Tab navigation and draft retention after a virtualized row unmounts
  or leaves a filtered result still need work. Drafts are retained during ordinary polling/rerenders.
- Row preview is a dialog, not a route-backed side panel with Back/Forward restoration.
- Internal page-link insertion/rendering, option reorder, and richer schema conflict choices remain.
- Mock-mode database routes and a real-browser 10,000-row performance/accessibility pass remain.

Tests cover value semantics, cell draft preservation/validation, same-cell conflicts, sequential view
saves, viewer restrictions, table creation, and unavailable linked targets. The table test mocks the
virtualizer; it is not a browser virtualization/performance test.

No remote migration is applied automatically. The backend expects migrations through
`packages/db/migrations/0005_database_indexes.sql`.
