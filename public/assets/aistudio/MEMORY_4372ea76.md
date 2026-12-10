# PromptWars 95%+ AI Evaluator Blueprint (MEMORY.md / CLAUDE.md)

You are upgrading an existing hackathon repository to maximize its automated AI assessment score across all **7 PromptWars evaluation parameters** without breaking existing UI animations or features.

## Hard Submission Invariants (Disqualification Guards)
1. **Single Branch Only:** Repository MUST have ONLY 1 branch (`main`). Delete any feature/dev branches locally and on remote (`git push origin --delete <branch>`).
2. **Under 10 MB:** `.gitignore` and `.dockerignore` MUST exclude `node_modules/`, `dist/`, `.env*` (except `.env.example`), `coverage/`, `*.mp4`, `*.sqlite`, and large binaries.
3. **Submission URL Format:** GitHub link submitted on dashboard MUST end in `.git`.
4. **Cloud Run Live:** Server MUST bind `0.0.0.0` on `Number(process.env.PORT || 8080)` and expose `GET /api/health` returning HTTP `200` JSON.

---

## The 7 AI Scoring Rubrics — Mandatory Engineering Checklist

### 1. Code Quality
- Enable `"strict": true`, `"noUnusedLocals": true`, `"noUnusedParameters": true` in `tsconfig.json`. Fix all `any` types and unused imports.
- Organize backend cleanly into domain folders: `agents/`, `schemas/`, `security/`, `services/`, `routes/` (separate `createApp()` in `app.ts` from `app.listen()` in `index.ts` so `supertest` can test the app without binding a port).
- Keep files modular (< 250 lines where practical), remove all dead code/console spam, and add concise JSDoc comments on core agent & scoring functions.

### 2. Security (Highest Point Swing)
- Install & wire **`helmet`** (HTTP security headers + CSP) and **`express-rate-limit`** on `/api/*`.
- Bound body parser (`express.json({ limit: '4mb' })`).
- Validate EVERY `POST`/`PUT`/query endpoint at runtime using **`zod`** schemas; return HTTP `400` with structured validation details on malformed input.
- Strip `<script>`/HTML tags and ASCII control characters via a `sanitizeText()` transform inside Zod schemas to prevent stored XSS.
- Add a **DTO Redactor (`security/redactor.ts`)** that strips sensitive/internal fields before sending JSON responses.
- **Zero hardcoded secrets:** Read `process.env.GEMINI_API_KEY` strictly on the server, commit `.env.example` (never `.env`), and run as non-root `USER node` in `Dockerfile`.

### 3. Efficiency
- Add a bounded SHA-256 **`LruCache<T>`** with TTL around Gemini LLM calls so repeated inputs return in `O(1)` without burning redundant API calls.
- Pre-filter candidates deterministically (e.g., Haversine distance, inventory thresholds, timestamp checks) *before* invoking the LLM.
- Configure Vite `build.rollupOptions.output.manualChunks` to split `vendor-react`, `vendor-motion` (`gsap`/`lenis`), and `vendor-icons` so zero bundles trigger the `> 500 kB` chunk warning.
- Serve compiled Vite `dist/client` and `/api/*` from one unified Express process on Cloud Run.

### 4. Testing (Biggest Leaderboard Differentiator)
- Add **`vitest`** + **`supertest`** (`"test": "vitest run"` in `package.json`).
- Write **Unit Tests (`tests/unit.test.ts`)**: test spatial/routing math, LRU cache eviction, XSS sanitization, Zod rejection of invalid payloads, and DTO redaction.
- Write **API Integration Tests (`tests/api.integration.test.ts`)**: test `GET /api/health` (`200` + `x-content-type-options: nosniff` header), `400` on invalid `POST`, and the full end-to-end multi-agent workflow.
- **CRITICAL:** When `process.env.VITEST` or `process.env.NODE_ENV === 'test'` is true, automatically use deterministic local fallback logic instead of live external network calls so `npm test` finishes in `< 2s` with `0` failures inside an isolated grader container without `.env`!

### 5. Accessibility (WCAG AA/AAA)
- Add a visible-on-focus skip link (`<a href="#main-content" class="sr-only focus:not-sr-only ...">Skip to main content</a>`).
- Use semantic landmarks (`<header>`, `<nav aria-label="...">`, `<main id="main-content">`, `<section aria-labelledby="...">`, `<footer>`).
- Ensure EVERY `<input>`, `<select>`, and `<textarea>` has a matching `<label htmlFor="...">` (or `aria-label`) and `alt` text on all `<img>` / `role="img"` + `aria-label` on `<canvas>`/`<svg>`.
- Add `aria-live="polite"` on live agent logs/alerts, `role="alert"` on form errors, Escape-close + `role="dialog"` + `aria-modal="true"` on modals, visible `:focus-visible` outlines, high text contrast (`>= 4.5:1` everywhere; avoid white text on yellow or dim gray on black), and `@media (prefers-reduced-motion: reduce)` guards in CSS + Lenis/GSAP.

### 6. Alignment
- Ensure every explicit capability mentioned in the chosen Problem Statement is implemented as a named, callable backend agent module (not just hardcoded frontend mock timers) and wired to real REST endpoints.
- Add a crisp **`README.md`** containing an Architecture Overview, an explicit **7-Parameter Engineering Matrix** table pointing to exact file paths, test commands, and Cloud Run deploy instructions.

### 7. Google Services
- Use the official **`@google/genai`** SDK (`GoogleGenAI`, `Type.OBJECT` structured `responseSchema`, `responseMimeType: 'application/json'`) with graceful deterministic fallback if quota spikes.
- Include a production multi-stage `Dockerfile` (`node:22-alpine`, `USER node`, `EXPOSE 8080`, `HEALTHCHECK` hitting `http://127.0.0.1:8080/api/health`) deployed on **Google Cloud Run**, plus Google Maps deep-links/routing where applicable.
