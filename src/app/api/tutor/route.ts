import { NextResponse } from "next/server";
import { BINARY_SEARCH_ARRAY, TARGET_VALUE } from "@/lib/conceptCard";
import { evaluateLearnerTurn } from "@/lib/geminiTutor";
import {
  applyTurnDecision,
  computeAllowedActions,
  createInitialState,
  InvalidStateError,
  sanitizeLearnerInput,
  signState,
  verifyState,
} from "@/lib/stateMachine";
import type {
  BinarySearchProblem,
  GeminiStructuredOutput,
  TutorApiRequest,
  TutorApiResponse,
} from "@/types/tutor";

export const runtime = "nodejs";

function parseQuestion(raw: unknown): BinarySearchProblem | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const q = raw as { array?: unknown; target?: unknown };
  if (
    !Array.isArray(q.array) ||
    q.array.length !== 9 ||
    !q.array.every((n) => typeof n === "number" && Number.isFinite(n)) ||
    typeof q.target !== "number" ||
    !Number.isFinite(q.target)
  ) {
    return undefined;
  }
  return { array: q.array, target: q.target };
}

export async function POST(req: Request) {
  let body: Partial<TutorApiRequest>;
  try {
    body = (await req.json()) as Partial<TutorApiRequest>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const requestType = body.requestType;
  if (
    requestType !== "submit_answer" &&
    requestType !== "show_solution" &&
    requestType !== "start_new_run"
  ) {
    return NextResponse.json(
      { error: "Invalid requestType." },
      { status: 400 }
    );
  }

  const requestedQuestion = parseQuestion(body.question);

  if (requestType === "start_new_run") {
    const initialState = createInitialState(requestedQuestion);
    const activeArray = initialState.question?.array ?? BINARY_SEARCH_ARRAY;
    const activeTarget = initialState.question?.target ?? TARGET_VALUE;
    const signedState = signState(initialState);
    const welcomeResponse: TutorApiResponse = {
      signedState,
      state: initialState,
      evaluation: {
        intent: "answer_attempt",
        correctness: "not_applicable",
        chosenAction: "ask_clarification",
        detectedGaps: [],
        mentionedIndices: [],
      },
      tutorMessage: `New run started! Trace Binary Search on [${activeArray.join(", ")}] to find target ${activeTarget}. Include low, high, mid, updates, final index, and elements inspected.`,
      workedSolution: null,
      summary: null,
      provider: "gemini",
    };
    return NextResponse.json(welcomeResponse, { status: 200 });
  }

  let currentState;
  try {
    currentState = verifyState(body.signedState ?? null, requestedQuestion);
  } catch (err) {
    if (err instanceof InvalidStateError) {
      return NextResponse.json(
        { error: "Invalid session state." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "Unable to verify session state." },
      { status: 400 }
    );
  }

  if (
    currentState.status === "completed" ||
    currentState.turnCount >= currentState.maxTurns
  ) {
    return NextResponse.json(
      { error: "Run already completed. Start a new run." },
      { status: 400 }
    );
  }

  const activeTarget = currentState.question?.target ?? TARGET_VALUE;
  const sanitizedMessage = sanitizeLearnerInput(
    typeof body.message === "string" ? body.message : ""
  );

  // Short-circuit explicit Show Solution without calling Gemini
  if (requestType === "show_solution") {
    const showSolutionOutput: GeminiStructuredOutput = {
      intent: "show_solution",
      correctness: "not_applicable",
      chosen_action: "reveal_solution",
      detected_gaps: ["Requested worked solution"],
      mentioned_indices: [],
      tutor_message: `Here is the complete worked solution for finding target ${activeTarget} using Binary Search.`,
      summary_evidence:
        "Learner selected Show Solution before completing the trace.",
      next_step_recommendation:
        "Try tracing Binary Search for an absent target in the same array to verify how low > high terminates.",
    };
    const { responseBody } = applyTurnDecision(
      currentState,
      sanitizedMessage || "Show Solution",
      showSolutionOutput,
      "gemini"
    );
    return NextResponse.json(responseBody, { status: 200 });
  }

  // Short-circuit empty input without calling Gemini
  if (!sanitizedMessage) {
    const upcomingTurn = currentState.turnCount + 1;
    const isFinalTurn = upcomingTurn >= currentState.maxTurns;
    const emptyOutput: GeminiStructuredOutput = {
      intent: "empty",
      correctness: "not_applicable",
      chosen_action: isFinalTurn ? "reveal_solution" : "redirect",
      detected_gaps: ["No trace provided"],
      mentioned_indices: [],
      tutor_message: isFinalTurn
        ? `No trace was provided on the final turn, so here is the canonical worked solution for target ${activeTarget}.`
        : `Please enter your Binary Search trace (starting with low, high, and mid) for finding ${activeTarget}.`,
      summary_evidence: isFinalTurn
        ? "No Binary Search trace was submitted during the run."
        : null,
      next_step_recommendation: isFinalTurn
        ? "Practice computing mid = floor((low + high) / 2) for the first iteration."
        : null,
    };
    const { responseBody } = applyTurnDecision(
      currentState,
      "",
      emptyOutput,
      "gemini"
    );
    return NextResponse.json(responseBody, { status: 200 });
  }

  const upcomingTurn = currentState.turnCount + 1;
  const allowedActions = computeAllowedActions(currentState, upcomingTurn);
  const { output, provider } = await evaluateLearnerTurn(
    sanitizedMessage,
    currentState,
    allowedActions
  );

  const { responseBody } = applyTurnDecision(
    currentState,
    sanitizedMessage,
    output,
    provider
  );

  return NextResponse.json(responseBody, { status: 200 });
}
