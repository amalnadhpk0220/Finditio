# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Dev Server File Exposure | `server.ts`, `vite.config.ts` | 150, 41 | Backend files (`/server/supabase.ts`) and config files could be fetched directly via Vite dev middleware. | High | Fixed | Added a strict path-blocking guard before Vite middleware and configured `server.fs.deny` to return `404` for `.env*`, `/server/*`, `/@fs/*` backend paths, and project manifests. |
| Browser Bundle Secrets | `src/services/supabase.ts`, `.env.example` | 4, 18 | Supabase URL and publishable key were embedded in client-side source and `VITE_SUPABASE_*` env variables, visible in DevTools Inspect. | High | Fixed | Deleted browser Supabase client, stripped all `VITE_SUPABASE_*` variables, and moved Sign In / Create Account / Session checks behind server-side `/api/auth/*` routes. |
| Hardcoded Database Credentials | `server/supabase.ts` | 7, 14 | Literal Supabase URL and publishable key strings existed as fallback defaults in source code. | Medium | Fixed | Removed all literal URL and key fallbacks; credentials are loaded strictly from server-side `process.env`. |
| Session Token Storage | `src/pages/AuthPage.tsx`, `server/cryptoVault.ts` | 20, 18 | Auth tokens were persisted in browser `localStorage` and passed through client JavaScript. | High | Fixed | Replaced browser token storage with AES-256-GCM encrypted `HttpOnly` session cookies (`lfd_session`) managed exclusively on the server. |
| Unauthenticated Actions & Metadata Leak | `server.ts`, `server/orchestrator.ts` | 94, 429 | Public `/health` returned the Supabase host URL; match scans and activity clears lacked sign-in/admin enforcement; claim emails/answers were loaded without viewer filtering. | Medium | Fixed | Removed internal URLs from `/health`, required authentication on match scans and admin role on activity clearing, and redacted claimant emails/answers/AI reviews for unauthorized viewers. |
| Production Source Maps & Unbounded Image Analysis | `vite.config.ts`, `server.ts` | 38, 250 | Production source maps were left at default and `/api/analyze` lacked rate limiting and strict MIME/size checks. | Medium | Fixed | Disabled `build.sourcemap`, added IP rate limiting, and restricted uploads to JPEG/PNG/WebP up to 5 MB. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & Environment Boundary | `.env`, `server/supabase.ts`, `server/agents/geminiClient.ts` | `.env` holds only server variables with `600` file permissions, zero `VITE_*` prefixes, and secret redaction on error logs. |
| Encrypted Session Cookies | `server/cryptoVault.ts`, `server.ts` | Sessions are sealed with AES-256-GCM in `HttpOnly` cookies (`SameSite=None; Secure; Partitioned` over HTTPS) and automatically refreshed server-side. |
| CSRF & Origin Validation | `server.ts` | State-changing `/api/*` requests verify same-origin `Origin` headers against `Host`/`X-Forwarded-Host` and receive `no-store` cache headers. |
| Confidential Verification Secrets | `server/orchestrator.ts` | Finder `report_secrets` remain server-side only and are disclosed solely to verified `admin` sessions in `/api/admin/overview`. |
| Dependency Security | `bun.lock`, `package.json` | Ran `bun audit` across 272 packages with zero known vulnerabilities found. |

## PoC Verification

### Unauthenticated Access to Backend Source & `.env` Files

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive File Exposure via Dev Middleware |
| Impact | High |
| Affected File | `server.ts:150` |
| Test Scenario | `GET /server/supabase.ts`, `GET /.env`, `GET /.env.example`, and `GET /@fs/app/applet/server/supabase.ts` |

#### How It Was Fixed
Added `isSensitivePath()` request filtering at the top of the Express middleware stack before Vite middlewares and configured `server.fs.deny` in `vite.config.ts`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request arrives for `/server/supabase.ts` or `/.env` | Enters root Express middleware (`server.ts:159`) |
| 2 | `isSensitivePath(req.path)` decodes and normalizes path and matches `/^\/server(\.ts\|\/\|$)/i` or `/\.(env\|...)/i` | Matched as restricted server path (`server.ts:172`) |
| 3 | Handler short-circuits before Vite or static middleware | Returns `404 Not Found` (`server.ts:173`) |

#### Conclusion
**Fix Verified** - Environment files, backend source modules, and project configuration files cannot be read from browser DevTools or HTTP requests.

### Cross-User Claim Detail Exposure & Unauthenticated Match Scan

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Viewer Filtering & Sign-In Check |
| Impact | Medium |
| Affected File | `server/orchestrator.ts:429` |
| Test Scenario | `GET /api/matches` without an admin or claimant session, and `POST /api/matches/scan` without sign-in |

#### How It Was Fixed
Added `redactClaimForViewer()` in `server/orchestrator.ts` to strip `claimant_email`, `answers`, and `ai_review` unless the authenticated viewer is an `admin` or the claimant, and enforced `requireAuth` on `POST /api/matches/scan`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET /api/matches` enters `server.ts` | `resolveSession()` returns `null` |
| 2 | `getEnrichedMatches(db, undefined)` passes each claim to `redactClaimForViewer` | Strips email, answers, and AI review (`server/orchestrator.ts:419`) |
| 3 | Unauthenticated `POST /api/matches/scan` hits `requireAuth` | Returns `401 auth_required` (`server.ts:124`) |

#### Conclusion
**Fix Verified** - Confidential claim responses stay private and unauthenticated callers cannot trigger server-side match scans.
