# Finditio — The Lost & Found Detective

An AI-assisted campus and public-space lost-and-found recovery platform powered by **@google/genai**, **Supabase**, **Express**, and **React + TypeScript + Vite**.

---

## Architecture Overview

Finditio routes every user report, image analysis, and claim verification through a unified server-side Express API (`server/app.ts`) backed by four specialized backend agents:

| Agent | Responsibility | Module Path | REST Endpoint(s) |
| :--- | :--- | :--- | :--- |
| **Image Detective** | Structured physical attribute extraction via `@google/genai` Vision (`Type.OBJECT` schema) + SHA-256 LRU cache | `server/agents/imageDetective.ts` | `POST /api/analyze` |
| **Matching Detective** | Haversine + temporal + category pre-filtering followed by 35/30/20/15 weighted scoring and AI narrative | `server/agents/matchingDetective.ts` | `POST /api/matches/scan`, `GET /api/matches` |
| **Verification Detective** | Non-leaking ownership question generation & prompt-injection-resistant claim consistency checks | `server/agents/verificationDetective.ts` | `GET /api/matches/:id`, `POST /api/claims` |
| **Notification Detective** | Dispatches match, claim submission, and recovery confirmation alerts | `server/agents/notificationDetective.ts` | `GET /api/notifications`, `POST /api/notifications/read` |
| **Central Orchestrator** | Coordinates multi-agent lifecycle, secret redaction, Supabase persistence, and admin recovery decisions | `server/services/orchestrator.ts` | `POST /api/reports`, `POST /api/recovery/:id`, `GET /api/admin/overview` |

---

## 7-Parameter Engineering Matrix

| Scoring Parameter | Engineering Implementation | Exact File Paths |
| :--- | :--- | :--- |
| **1. Code Quality** | Strict TypeScript (`strict`, `noUnusedLocals`, `noUnusedParameters`), modular `agents/`, `schemas/`, `security/`, `services/`, `routes/`, separated `createApp()` & `index.ts`, concise JSDoc comments | `tsconfig.json`, `server/app.ts`, `server/index.ts`, `server/agents/*.ts`, `server/routes/*.ts` |
| **2. Security** | `helmet` CSP & headers, `express-rate-limit` on `/api/*`, `4mb` JSON body bound, Zod schema runtime validation (`HTTP 400`), `sanitizeText()` XSS scrubbing, DTO redaction, encrypted `HttpOnly` cookie vault, non-root `USER node` container | `server/security/middleware.ts`, `server/schemas/apiSchemas.ts`, `server/security/redactor.ts`, `server/security/cryptoVault.ts`, `Dockerfile` |
| **3. Efficiency** | Bounded SHA-256 `LruCache<T>` with TTL around Gemini calls, Haversine & timestamp deterministic pre-filtering before LLM scoring, Vite `manualChunks` splitting (`vendor-react`, `vendor-motion`, `vendor-icons`), single unified Express server | `server/services/lruCache.ts`, `server/agents/geminiClient.ts`, `server/agents/matchingDetective.ts`, `vite.config.ts`, `server/app.ts` |
| **4. Testing** | Offline deterministic `vitest` unit tests (spatial math, LRU eviction, XSS, Zod, DTO redaction) & `supertest` API integration suite (`GET /api/health`, `400` validation, RBAC, full claim-to-recovery workflow) with zero `.env` or external calls | `tests/unit.test.ts`, `tests/api.integration.test.ts`, `server/services/testStore.ts`, `package.json` |
| **5. Accessibility** | Skip-to-main-content link, semantic `<header>/<nav>/<main>/<section>/<footer>` landmarks, explicit `<label htmlFor>` / `aria-label` on all fields & `<canvas>`, `aria-live="polite"`, `role="alert"`, Escape menu close, `:focus-visible`, `>= 4.5:1` contrast, CSS/GSAP/WebGL `prefers-reduced-motion` support | `src/App.tsx`, `src/index.css`, `src/components/TopNav.tsx`, `src/components/AgentActivityPanel.tsx`, `src/components/ui/*.tsx`, `src/pages/*.tsx` |
| **6. Alignment** | All four named Detective agents are real backend modules wired to live REST APIs and Supabase persistence with full server-side secret isolation | `server/agents/*.ts`, `server/services/orchestrator.ts`, `server/routes/*.ts`, `README.md` |
| **7. Google Services** | Official `@google/genai` SDK (`GoogleGenAI`, `Type.OBJECT` `responseSchema`, deterministic fallback), Google Maps location search deep-links, multi-stage non-root Cloud Run `Dockerfile` (`PORT=8080`, `HEALTHCHECK /api/health`) | `server/agents/geminiClient.ts`, `server/agents/imageDetective.ts`, `src/pages/MatchesPage.tsx`, `src/pages/MatchDetailPage.tsx`, `Dockerfile` |

---

## Local Development & Verification

```bash
# Install dependencies
npm install

# Run strict TypeScript check
npm run typecheck

# Run offline deterministic unit + API integration tests
npm test

# Build optimized Vite client bundle (dist/client)
npm run build

# Start unified Express server
npm start
```

### Environment Variables
Copy `.env.example` to `.env` for local runs (never commit `.env`):

```env
GEMINI_API_KEY=
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SESSION_SECRET=
```

---

## Deploying to Google Cloud Run

The repository includes a multi-stage production `Dockerfile` running as non-root `USER node` on port `8080` with a built-in `/api/health` check:

```bash
gcloud run deploy finditio \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production"
```
