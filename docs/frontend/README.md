# Renote frontend

The web app lives in `apps/web`. Shared runtime schemas live in `packages/contracts`. Accessible primitives live in `packages/ui`.

## Requirements

- Node.js 22 or newer
- pnpm 10

## Setup

```sh
pnpm install
cp .env.example .env.local
```

`.env.local` is optional. Production builds ignore mock activation.

Set `VITE_USE_MOCKS=true` only for local development. The flag is ignored in production builds. Mocks are an in-memory development adapter behind the same API client used for the real backend. They do not claim that email was delivered or that a production session exists.

## Commands

Run these from the repository root:

| Task | Command |
| --- | --- |
| Install | `pnpm install` |
| Development server | `pnpm dev` |
| Production build | `pnpm build` |
| Preview the production build | `pnpm preview` |
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Unit tests | `pnpm test` |
| Browser tests | `pnpm test:e2e` |

`pnpm dev` starts the Vite app with the Cloudflare plugin on `http://localhost:5173`. Direct client routes are handled as a single-page app. `/api/*` and `/collab/*` reach the local worker first.

## Local accounts when mocks are enabled

- Email: `ada@example.com`
- Password: `correct horse battery`

The default mock scenario is a populated personal workspace. Development builds expose `window.__RENOTE_MOCKS__.reset(scenario)` for `owner`, `editor`, `viewer`, `outsider`, `unverified`, `empty`, `populated`, `provisioning-pending`, and `provisioning-failed`.

## Email

Signup verification and the sign-in notice are sent by the local Worker through Resend. Put `RESEND_API_KEY` in the root `.env` (not committed). The sender is `Renote <noreply@nomelo.io>` unless `RESEND_FROM` overrides it. `nomelo.io` is verified in Resend, so messages can go to any recipient. Leave `VITE_USE_MOCKS` unset or `false`; mocks skip real delivery. Restart `pnpm dev` after changing the key.

## Current limits

Authentication, page metadata, navigation, and trash use the development mock until T06, T07, and T09 are available. The editor, sharing dialog, uploads, databases, and search are later frontend tasks and are not represented as finished here.
