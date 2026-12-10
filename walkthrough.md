# Security Summary

A full security, persistence, and reliability audit of the Graphics Punching web application identified and resolved multiple critical vulnerabilities across authentication, authorization, origin controls, database fail-open behavior, cross-browser chat isolation, and email/AI integrations:

1. **Eliminated Authentication & Session Bypasses**
   - Removed the hardcoded client-side password hash (`DEFAULT_AUTH_HASH`), hardcoded `'admin-authenticated'` acceptance, arbitrary 64-character token bypass, insecure `X-Admin-Portal: true` header bypass, and cookie checks against static truthy strings.
   - Implemented server-side password hashing using per-user cryptographic salts (`scrypt`) and HMAC-SHA256 signed, expiring session tokens delivered via `HttpOnly` cookies (`SameSite=None; Secure; Partitioned` in HTTPS/production) and bearer tokens stored only in React memory.
   - Added first-run administrator account setup (`POST /api/admin/auth/setup`), constant-time environment password verification (`ADMIN_PASSWORD`), IP-based login rate limiting, and explicit session revocation on logout or password rotation.

2. **Enforced Authorization & Data Separation Across All Protected Endpoints**
   - Protected all administrative, CMS mutation, reset, publish, lead management, email dispatch, and conversation inbox endpoints (`/api/admin/*`, `/api/reset`, `/api/publish`, `/api/site/publish`, `/api/site/data` POST, `/api/email/*`, `/api/gemini/email-assistant`, `/api/leads/update`, `DELETE /api/leads/:id`, `/api/events` POST, `/api/site/events?role=admin`, and `/api/chatbot/*` admin routes).
   - Converted `/api/reset` to POST-only behind admin authentication so unauthenticated GET requests cannot wipe published content.
   - Stripped internal `adminAuthHash`, customer `leads`, and `emailLogs` from public `GET /api/site/data` and public live-update broadcasts.
   - Enforced visitor ownership verification on `/api/chatbot/conversation` and `/api/chatbot/message`, blocking unauthenticated `admin` / `assistant` role spoofing and cross-visitor thread injection.

3. **Restricted Cross-Origin Access**
   - Replaced unrestricted production CORS wildcard reflection with a strict origin allowlist covering `https://www.graphicspunching.com`, `https://graphicspunching.com`, configured `ALLOWED_ORIGINS` / `VITE_SITE_URL`, `*.vercel.app` previews, and local development origins, returning HTTP `403` for untrusted origins.

4. **Removed Silent In-Memory Production Fallback & Hardened Supabase Schema**
   - Added idempotent Supabase SQL migration (`/supabase/migrations/001_initial_schema.sql`) with Row Level Security enabled and table grants revoked from `anon` and `authenticated` roles so all persistence flows strictly through the server using the service role.
   - Eliminated silent in-memory fallback when PostgreSQL is missing or failing in production deployments, propagating `DatabaseUnavailableError` as HTTP `503` across health, CMS, auth, leads, email, and chatbot routes.

5. **Upgraded Vulnerable Dependencies & Verified AI/Email Pipelines**
   - Upgraded `@google/genai`, `express`, `vite`, and `ws` and updated transitive runtime dependencies (`proxy-addr`, `body-parser`), leaving zero high or critical runtime advisories.
   - Updated both AI endpoints (`/api/gemini/chat` and `/api/gemini/email-assistant`) to invoke `gemini-4-hydrogen` cleanly and surface honest `503` / `502` responses rather than returning fabricated answers when unconfigured or offline.
   - Added real base64 data-URL-to-Buffer attachment conversion for email dispatches, removed duplicate client log creation, ensured customer quote/chat submissions report confirmation only after backend persistence succeeds, and resolved serverless SSE reconnect loops with automatic hybrid polling fallback.

---

## PoC Verification

All checks below were executed cleanly against the updated codebase and Express application (`npm test` via Vitest + Supertest, TypeScript compiler check, and production Vite bundle + server compilation):

1. **First-Run Setup, Login, Password Rotation & Token Revocation**
   - `GET /api/admin/auth/status` returned `requiresSetup: true`, weak passwords under 8 characters were rejected (`400`), valid setup succeeded (`200`) with `gp_admin_session` `HttpOnly` cookie + signed bearer token, duplicate setup was blocked (`409`), wrong passwords returned `401`, rotated password invalidated the prior password (`401`), and `POST /api/admin/auth/logout` immediately revoked the active token (`401` on subsequent `/api/admin/data` requests).

2. **Unauthorized Access & Forged Header/Cookie Bypass Prevention**
   - Automated requests testing missing credentials, `Authorization: Bearer admin-authenticated`, `X-Admin-Auth: <64-hex>`, `X-Admin-Portal: true`, and `Cookie: gp_admin_auth=true` all returned HTTP `401` across `/api/admin/data`, `/api/chatbot/conversations`, `/api/site/events?role=admin`, `/api/admin/reset`, `/api/reset` (POST, plus `404` on GET), `/api/publish`, `/api/site/publish`, `/api/admin/publish`, `/api/site/data` (POST), `/api/email/send`, `/api/gemini/email-assistant`, `/api/chatbot/reply`, `/api/leads/update`, and `/api/events`.
   - Public `GET /api/site/data` confirmed `adminAuthHash`, `leads`, and `emailLogs` are omitted (`undefined`).

3. **CORS Origin Enforcement**
   - `GET /api/site/data` with `Origin: https://evil-attacker.example` returned HTTP `403`, while `Origin: https://www.graphicspunching.com` succeeded (`200`) with matching `Access-Control-Allow-Origin`.

4. **Database Failure & Production Unconfigured Propagation**
   - Under `VERCEL=1` with Supabase credentials omitted, `GET /api/health`, `GET /api/site/data`, and `POST /api/chatbot/message` all returned HTTP `503` (`dbConnected: false`).
   - Under a simulated Supabase HTTP `500` error response, `GET /api/site/data` propagated HTTP `503` instead of falling back to temporary memory.

5. **Cross-Browser Visitor Chat Persistence & Ownership Isolation**
   - `POST /api/chatbot/message` persisted visitor messages (`status: 'open'`, `unreadForAdmin: 1`); unauthenticated calls with `role: 'admin'` returned `403`; a mismatched `visitorId` attempting to read or inject into an existing conversation returned `403`; an authenticated admin fetched the inbox (`200`), posted a reply (`unreadForVisitor: 1`, `unreadForAdmin: 0`), and the original visitor retrieved the reply (`role: 'admin'`).

6. **Gemini 4 Hydrogen & Email Attachment Dispatch**
   - `POST /api/gemini/chat` without an API key returned HTTP `503`; with a test client, it called `model: 'gemini-4-hydrogen'` without a `temperature` override and saved the `assistant` message; upstream errors returned HTTP `502`.
   - `normalizeEmailAttachment` converted base64 data URLs into binary `Buffer` objects, `POST /api/email/send` transmitted real attachments via the mail transporter mock and logged `'sent'` status in the admin ledger, and `POST /api/leads/submit` persisted leads and recorded dispatch delivery status.

7. **Full Suite, Build & Type Verification**
   - `npm test`: **14 passed / 14 total** (`tests/api.test.ts`, exit code `0`).
   - `npm audit --omit=dev --audit-level=high`: **0 critical/high** runtime vulnerabilities (exit code `0`).
   - Type checking and full Vite + server production build verified cleanly.
