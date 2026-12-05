# AI Learning Companion — Binary Search Tutor

**Live Demo:** `<add-vercel-url-after-deploy>`

## Purpose
**"Teach, Don't Tell" Socratic Binary Search Tutor** — guides learners through tracing Binary Search on `[3, 8, 12, 17, 23, 31, 38, 42, 56]` for target `31` using progressive hints and neutral clarification rather than giving away the answer prematurely.

## Tech Stack
- **Framework:** Next.js (App Router, TypeScript, `src/` directory)
- **Styling:** Tailwind CSS
- **AI SDK:** `@google/genai` (server-side only in `src/lib/geminiTutor.ts`)
- **Testing:** Vitest (Node environment)
- **Deployment Target:** Vercel Hobby Plan (stateless, zero database, zero paid services)

## Setup Instructions
1. Install dependencies:
   ```bash
   npm install
   ```
2. Create `.env.local` from `.env.example`:
   ```env
   GEMINI_API_KEY=your_gemini_api_key
   GEMINI_MODEL=gemini-3.8-flash
   STATE_SECRET=your_random_hmac_secret
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Run the automated test suite:
   ```bash
   npm test
   ```

## AI & Prompt Architecture
- **Server-Side Proxy:** `POST /api/tutor` (`runtime = "nodejs"`) keeps `GEMINI_API_KEY` strictly on the server.
- **Structured JSON Schema:** `@google/genai` is configured with `responseMimeType: "application/json"` and a strict `responseSchema` returning `intent`, `correctness`, `chosen_action`, `detected_gaps`, `mentioned_indices`, `tutor_message`, `summary_evidence`, and `next_step_recommendation`.
- **Concept Card Grounding:** `systemInstruction` is grounded exclusively in `src/lib/conceptCard.ts` (the 9-element array, target `31`, 5 evaluation checkpoints, and canonical 3-iteration trace).
- **Prompt-Injection Defense:** Learner input is trimmed, capped at 2000 characters, stripped of `<learner_message>` / `</learner_message>` breakout tags, and wrapped inside `<learner_message>...</learner_message>` as untrusted data.
- **Deterministic Fallback:** On Gemini API errors, timeouts (12s), invalid JSON, or missing API key, `evaluateWithFallback` provides rule-based evaluation clearly badged `[Fallback Mode]`.

## Deterministic Tutoring Flow
- **3-Turn Cap:** Each run allows at most 3 learner turns; no input is accepted after Turn 3 or completion.
- **2-Hint Cap:** At most 2 progressive hints (`give_hint_1`, `give_hint_2`) are allowed per run.
- **Turn-1 Neutral Clarification:** At most 1 neutral clarifying question (`ask_clarification`) may be used on Turn 1 when essential trace info is missing; doing so drops `effectiveMaxHints` from `2` to `1` (blocking `give_hint_2`).
- **Turn-3 Auto-Reveal & Understanding Labels:** Turn 3 non-correct outcomes or explicit `Show Solution` requests reveal the canonical worked solution (`Getting Started`). Correctness with 0 hints earns `Demonstrated Understanding` (even after Turn-1 clarification); correctness after 1+ hints earns `Developing`.
- **Stateless HMAC-SHA256 State:** Run state is signed and verified server-side with `crypto.createHmac("sha256", ...)` and `crypto.timingSafeEqual`.

## Automated Test Coverage
`src/__tests__/stateMachine.test.ts` covers all 7 core scenarios (plus HMAC tampering):
1. Correct trace on Turn 1 → `Demonstrated Understanding`, `hintsUsed = 0`, `workedSolution = null`.
2. Partial/incorrect on Turn 1 → Hint 1 → Correct on Turn 2 → `Developing`, `hintsUsed = 1`.
3. Incorrect through Turn 3 → Hint 1, Hint 2, Turn 3 auto-reveals `CANONICAL_WORKED_SOLUTION` → `Getting Started`.
4. Turn 1 neutral clarification (`effectiveMaxHints = 1`, `hintsUsed = 0`) → Turn 2 wrong gives Hint 1 only (blocks Hint 2) → Turn 3 wrong auto-reveals; plus Turn 1 clarification → Turn 2 correct → `Demonstrated Understanding`.
5. Explicit `Show Solution` request → immediately ends run, reveals worked solution, assigns `Getting Started`.
6. Empty, off-topic, and prompt-injection inputs → redirected on Turns 1–2, consumes 1 turn, `hintsUsed` stays `0`, never reveals solution.
7. Simulated Gemini API 429 failure via `customInvoker` → falls back cleanly to `evaluateWithFallback` with `provider = "fallback"` and injection precedence preserved.

## Known Limitations
- **Free-Tier Rate Limits:** Heavy traffic on a single Gemini API key may trigger 429 quota errors, activating `[Fallback Mode]`.
- **Single Concept Card Scope:** Intentionally restricted to Binary Search on `[3, 8, 12, 17, 23, 31, 38, 42, 56]` for target `31`.
- **Stateless Client-Held Token:** Session state is carried in the signed `signedState` token rather than persisted in a database.
