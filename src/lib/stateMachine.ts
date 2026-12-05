import crypto from "node:crypto";
import {
  CANONICAL_WORKED_SOLUTION,
  computeWorkedSolution,
} from "@/lib/conceptCard";
import type {
  BinarySearchProblem,
  GeminiStructuredOutput,
  RunState,
  TutorAction,
  TutorApiResponse,
  TutorProvider,
  UnderstandingLabel,
  UnderstandingSummary,
} from "@/types/tutor";

export class InvalidStateError extends Error {
  constructor(message = "Invalid or tampered session state.") {
    super(message);
    this.name = "InvalidStateError";
  }
}

const MAX_INPUT_LENGTH = 2000;

function getStateSecret(): string {
  return process.env.STATE_SECRET || "dev-secret-change-in-prod";
}

export function createInitialState(question?: BinarySearchProblem): RunState {
  return {
    turnCount: 0,
    maxTurns: 3,
    hintsUsed: 0,
    effectiveMaxHints: 2,
    clarificationUsed: false,
    status: "in_progress",
    understandingLabel: null,
    history: [],
    ...(question ? { question } : {}),
  };
}

export function sanitizeLearnerInput(raw: string): string {
  if (typeof raw !== "string") {
    return "";
  }
  return raw
    .trim()
    .slice(0, MAX_INPUT_LENGTH)
    .replace(/<\s*\/?\s*learner_message\s*>/gi, "[redacted_tag]")
    .trim();
}

export function signState(state: RunState): string {
  const payload = Buffer.from(JSON.stringify(state), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getStateSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

function isValidRunState(value: unknown): value is RunState {
  if (!value || typeof value !== "object") {
    return false;
  }
  const s = value as Record<string, unknown>;
  return (
    typeof s.turnCount === "number" &&
    s.maxTurns === 3 &&
    typeof s.hintsUsed === "number" &&
    (s.effectiveMaxHints === 1 || s.effectiveMaxHints === 2) &&
    typeof s.clarificationUsed === "boolean" &&
    (s.status === "in_progress" || s.status === "completed") &&
    Array.isArray(s.history)
  );
}

export function verifyState(
  token: string | null,
  question?: BinarySearchProblem
): RunState {
  if (token === null) {
    return createInitialState(question);
  }
  if (typeof token !== "string" || !token.includes(".")) {
    throw new InvalidStateError();
  }
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new InvalidStateError();
  }

  const [payload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getStateSecret())
    .update(payload)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new InvalidStateError();
  }

  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );
    if (!isValidRunState(parsed)) {
      throw new InvalidStateError();
    }
    return parsed;
  } catch (err) {
    if (err instanceof InvalidStateError) {
      throw err;
    }
    throw new InvalidStateError();
  }
}

export function computeAllowedActions(
  state: RunState,
  upcomingTurn: number
): TutorAction[] {
  if (upcomingTurn === 1) {
    return [
      "complete_correct",
      "ask_clarification",
      "give_hint_1",
      "redirect",
      "reveal_solution",
    ];
  }
  if (upcomingTurn === 2) {
    if (state.clarificationUsed) {
      return ["complete_correct", "give_hint_1", "redirect", "reveal_solution"];
    }
    if (state.hintsUsed === 0) {
      return ["complete_correct", "give_hint_1", "redirect", "reveal_solution"];
    }
    return ["complete_correct", "give_hint_2", "redirect", "reveal_solution"];
  }
  if (upcomingTurn === 3) {
    return ["complete_correct", "reveal_solution"];
  }
  return [];
}

function resolveChosenAction(
  upcomingTurn: number,
  allowedActions: TutorAction[],
  modelOutput: GeminiStructuredOutput
): TutorAction {
  const { intent, correctness, chosen_action } = modelOutput;

  if (
    intent === "prompt_injection" ||
    intent === "off_topic" ||
    intent === "empty"
  ) {
    return upcomingTurn >= 3 ? "reveal_solution" : "redirect";
  }

  if (intent === "show_solution") {
    return "reveal_solution";
  }

  if (correctness === "correct") {
    return "complete_correct";
  }

  if (upcomingTurn >= 3) {
    return "reveal_solution";
  }

  if (
    chosen_action !== "complete_correct" &&
    chosen_action !== "reveal_solution" &&
    chosen_action !== "redirect" &&
    allowedActions.includes(chosen_action)
  ) {
    return chosen_action;
  }

  if (
    correctness === "missing_essential_info" &&
    allowedActions.includes("ask_clarification")
  ) {
    return "ask_clarification";
  }

  if (allowedActions.includes("give_hint_1")) {
    return "give_hint_1";
  }
  if (allowedActions.includes("give_hint_2")) {
    return "give_hint_2";
  }

  return "reveal_solution";
}

function buildDefaultSummaryEvidence(
  label: UnderstandingLabel,
  hintsUsed: number,
  turnCount: number
): string {
  if (label === "Demonstrated Understanding") {
    return `Solved the Binary Search trace accurately on turn ${turnCount} with zero hints.`;
  }
  if (label === "Developing") {
    return `Completed the Binary Search trace on turn ${turnCount} after ${hintsUsed} progressive hint${hintsUsed === 1 ? "" : "s"}.`;
  }
  return "Reviewed the canonical Binary Search worked solution after reaching the end of the run.";
}

function buildDefaultNextStep(
  label: UnderstandingLabel,
  gaps: string[]
): string {
  if (label === "Demonstrated Understanding" || gaps.length === 0) {
    return "Try tracing Binary Search on the same array for an absent target (such as 25) to verify the termination condition when low > high.";
  }
  return `Practice the checkpoint "${gaps[0]}" by tracing each low, high, and mid update step-by-step.`;
}

export function applyTurnDecision(
  state: RunState,
  learnerMessage: string,
  modelOutput: GeminiStructuredOutput,
  provider: TutorProvider
): { nextState: RunState; responseBody: TutorApiResponse } {
  if (state.status === "completed" || state.turnCount >= state.maxTurns) {
    throw new Error("Run already completed. Start a new run.");
  }

  const upcomingTurn = state.turnCount + 1;
  const allowedActions = computeAllowedActions(state, upcomingTurn);
  const chosenAction = resolveChosenAction(
    upcomingTurn,
    allowedActions,
    modelOutput
  );

  let hintsUsed = state.hintsUsed;
  let effectiveMaxHints = state.effectiveMaxHints;
  let clarificationUsed = state.clarificationUsed;

  if (chosenAction === "ask_clarification" && upcomingTurn === 1) {
    clarificationUsed = true;
    effectiveMaxHints = 1;
  } else if (chosenAction === "give_hint_1" || chosenAction === "give_hint_2") {
    hintsUsed = Math.min(effectiveMaxHints, state.hintsUsed + 1);
  }

  let status: RunState["status"] = "in_progress";
  let understandingLabel: UnderstandingLabel | null = null;
  let workedSolution: TutorApiResponse["workedSolution"] = null;

  if (chosenAction === "complete_correct") {
    status = "completed";
    understandingLabel =
      hintsUsed === 0 ? "Demonstrated Understanding" : "Developing";
  } else if (chosenAction === "reveal_solution") {
    status = "completed";
    understandingLabel = "Getting Started";
    workedSolution = state.question
      ? computeWorkedSolution(state.question.array, state.question.target)
      : CANONICAL_WORKED_SOLUTION;
  }

  const rawTutorMessage = modelOutput.tutor_message.trim();
  const tutorMessage =
    provider === "fallback" && !rawTutorMessage.startsWith("[Fallback Mode]")
      ? `[Fallback Mode] ${rawTutorMessage}`
      : rawTutorMessage;

  const summary: UnderstandingSummary | null =
    status === "completed" && understandingLabel
      ? {
          label: understandingLabel,
          evidence:
            modelOutput.summary_evidence?.trim() ||
            buildDefaultSummaryEvidence(
              understandingLabel,
              hintsUsed,
              upcomingTurn
            ),
          gaps: modelOutput.detected_gaps,
          nextStep:
            modelOutput.next_step_recommendation?.trim() ||
            buildDefaultNextStep(understandingLabel, modelOutput.detected_gaps),
        }
      : null;

  const nextState: RunState = {
    turnCount: upcomingTurn,
    maxTurns: 3,
    hintsUsed,
    effectiveMaxHints,
    clarificationUsed,
    status,
    understandingLabel,
    history: [
      ...state.history,
      {
        turn: upcomingTurn,
        role: "learner",
        content: learnerMessage,
      },
      {
        turn: upcomingTurn,
        role: "tutor",
        content: tutorMessage,
        action: chosenAction,
      },
    ],
    ...(state.question ? { question: state.question } : {}),
  };

  const signedState = signState(nextState);

  const responseBody: TutorApiResponse = {
    signedState,
    state: nextState,
    evaluation: {
      intent: modelOutput.intent,
      correctness: modelOutput.correctness,
      chosenAction,
      detectedGaps: modelOutput.detected_gaps,
      mentionedIndices: modelOutput.mentioned_indices,
    },
    tutorMessage,
    workedSolution,
    summary,
    provider,
  };

  return { nextState, responseBody };
}
