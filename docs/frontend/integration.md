# Frontend integration notes

Status date: 2026-11-21. These answers are provisional frontend fixtures. They are not a frozen server contract. T03 owns the final schemas.

## Ready against mocks

| Capability | Frontend path | Backend owner | Status |
| --- | --- | --- | --- |
| Session bootstrap `GET /api/v1/me` | `apps/web/src/lib/session.tsx` | T06 | Provisional mock |
| Profile patch `PATCH /api/v1/me` | settings page | T06 | Provisional mock; theme still has a local boot fallback |
| Page tree, favorites, recent, shared | workspace shell | T09 | Provisional mock |
| Page create/update/move/duplicate/trash/restore/purge | page and trash screens | T09 | Provisional mock |
| Better Auth email/password methods | `apps/web/src/lib/api/auth.ts` | T06/T07 | Real client is wired; development uses the mock adapter |

Production mode calls `/api/auth/*` and `/api/v1/*` with cookies. If those services are absent, the UI shows an unavailable state. It does not fall back to mock success.

## Contract questions still open

1. Child reorder should confirm whether `beforePageId: null` means append. The mock treats it that way.
2. Restore should confirm whether an omitted `parentId` means “original parent if live, otherwise workspace root.” The mock uses that rule and the UI explains it.
3. Title conflicts should confirm the 409 body contains `latest` and `attempted`. The mock returns both beside the standard error envelope. T03 should decide whether conflict payloads live inside `error` or beside it.
4. Move preview tokens should confirm the binding format. The mock binds `preview_${revision}_${destination}` and rejects anything else with 409.
5. Duplicate operations should confirm the response shape `{ operation, page }` and the idempotency retention window. The mock deduplicates by `Idempotency-Key` for the lifetime of the page session only.
6. `GET /me` provisioning states `ready | pending | failed` are a frontend proposal. The browser never creates the workspace itself.
7. Full-width layout is sent as `fullWidth` on `PATCH /pages/:pageId`. T03 must confirm this is an allowed metadata field.
8. Workspace storage usage is read from `workspace.storageUsedBytes` and `storageQuotaBytes` on `GET /me`. Settings does not display quota management yet.
9. Sign-out-all uses Better Auth `POST /api/auth/revoke-sessions` through the client helper. The exact route must be confirmed against the pinned Better Auth version during T06.
10. Trash pagination, pending invitation lists, grant-source details, database revisions, and provider acknowledgements are not implemented in this slice. They remain open for their later tasks.

## Error handling

The application client maps the shared error envelope. Queries do not retry 401, 403, 404, 409, 422, or 429. Server `Retry-After` is preserved on `ApiError.retryAfterSeconds` for later UI. A 401 clears the protected view and returns to sign-in without a redirect loop.
