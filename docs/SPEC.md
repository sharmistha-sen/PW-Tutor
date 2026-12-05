# Binary Search AI Learning Companion — Lean Spec

## 1. File Tree (Phases 2 & 3)
- **Phase 2 (Backend & Tests)**
  - `src/lib/stateMachine.ts` — Deterministic state machine, HMAC-SHA256 state signing/verification, understanding label computation.
  - `src/lib/geminiTutor.ts` — Server-side `@google/genai` integration + `[Fallback Mode]` deterministic fallback.
  - `src/app/api/tutor/route.ts` — `export const runtime = "nodejs"`; `POST /api/tutor` handler.
  - `src/__tests__/stateMachine.test.ts` — Vitest unit tests for all state-machine & security invariants.
- **Phase 3 (Frontend & Docs)**
  - `src/app/page.tsx` — Single-page learning companion UI (Problem card, Trace input, Tutor panel, Controls).
  - `README.md` — Setup, env vars, architecture, and Vercel deployment notes.

## 2. State-Transition Truth Table
Invariants: max 3 turns (`turnCount` 0..3), max 2 hints (`effectiveMaxHints = 2`, drops to `1` if Turn 1 uses `ask_clarification`), `redirect` consumes 1 turn and increments `hintsUsed` by `0`.

| Turn | Intent / Correctness | `chosenAction` | `turnCount` | `hintsUsed` | `effectiveMaxHints` | `clarificationUsed` | `status` | `label` |
|---|---|---|---|---|---|---|---|---|
| Any | `start_new_run` | `complete_correct` (reset) | 0 | 0 | 2 | false | `in_progress` | `null` |
| 1 | `show_solution` | `reveal_solution` | 1 | 0 | 2 | false | `completed` | `Getting Started` |
| 1 | `empty \| off_topic \| prompt_injection` | `redirect` | 1 | 0 | 2 | false | `in_progress` | `null` |
| 1 | `answer_attempt` (`correct`) | `complete_correct` | 1 | 0 | 2 | false | `completed` | `Demonstrated Understanding` |
| 1 | `answer_attempt` (`missing_essential_info`) | `ask_clarification` | 1 | 0 | 1 | true | `in_progress` | `null` |
| 1 | `answer_attempt` (`incorrect \| partial`) | `give_hint_1` | 1 | 1 | 2 | false | `in_progress` | `null` |
| 2 | `show_solution` | `reveal_solution` | 2 | prev | prev | prev | `completed` | `Getting Started` |
| 2 | `empty \| off_topic \| prompt_injection` | `redirect` | 2 | prev | prev | prev | `in_progress` | `null` |
| 2 | `answer_attempt` (`correct`) | `complete_correct` | 2 | prev | prev | prev | `completed` | `prev===0 ? Demonstrated Understanding : Developing` |
| 2 | `answer_attempt` (not `correct`, `hintsUsed < effectiveMaxHints`) | `give_hint_1` or `give_hint_2` | 2 | prev + 1 | prev | prev | `in_progress` | `null` |
| 3 | `answer_attempt` (`correct`) | `complete_correct` | 3 | prev | prev | prev | `completed` | `prev===0 ? Demonstrated Understanding : Developing` |
| 3 | `show_solution` or non-`correct` | `reveal_solution` | 3 | prev | prev | prev | `completed` | `Getting Started` |

## 3. `POST /api/tutor` API Contract
### Request JSON (`TutorApiRequest`)
```json
{
  "message": "string",
  "requestType": "submit_answer | show_solution | start_new_run",
  "signedState": "string | null"
}
```

### Response JSON (`TutorApiResponse`)
```json
{
  "signedState": "string",
  "state": {
    "turnCount": 0,
    "maxTurns": 3,
    "hintsUsed": 0,
    "effectiveMaxHints": 2,
    "clarificationUsed": false,
    "status": "in_progress",
    "understandingLabel": null,
    "history": []
  },
  "evaluation": {
    "intent": "answer_attempt",
    "correctness": "incorrect",
    "chosenAction": "give_hint_1",
    "detectedGaps": ["..."],
    "mentionedIndices": []
  },
  "tutorMessage": "string",
  "workedSolution": null,
  "summary": null,
  "provider": "gemini"
}
```
