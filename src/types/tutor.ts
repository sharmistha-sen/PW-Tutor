export type TutorIntent =
  | "answer_attempt"
  | "show_solution"
  | "empty"
  | "off_topic"
  | "prompt_injection";

export type Correctness =
  | "correct"
  | "partial"
  | "incorrect"
  | "missing_essential_info"
  | "not_applicable";

export type TutorAction =
  | "complete_correct"
  | "ask_clarification"
  | "give_hint_1"
  | "give_hint_2"
  | "reveal_solution"
  | "redirect";

export type UnderstandingLabel =
  | "Demonstrated Understanding"
  | "Developing"
  | "Getting Started";

export type RunStatus = "in_progress" | "completed";

export type TutorRequestType = "submit_answer" | "show_solution" | "start_new_run";

export type TutorProvider = "gemini" | "fallback";

export interface BinarySearchProblem {
  array: readonly number[];
  target: number;
}

export interface HistoryEntry {
  turn: number;
  role: "learner" | "tutor";
  content: string;
  action?: TutorAction;
}

export interface RunState {
  turnCount: number;
  maxTurns: 3;
  hintsUsed: number;
  effectiveMaxHints: 1 | 2;
  clarificationUsed: boolean;
  status: RunStatus;
  understandingLabel: UnderstandingLabel | null;
  history: HistoryEntry[];
  question?: BinarySearchProblem;
}

export interface WorkedSolutionIteration {
  iteration: number;
  low: number;
  high: number;
  mid: number;
  valueAtMid: number;
  comparison: string;
  update: string;
}

export interface WorkedSolution {
  target: number;
  iterations: readonly WorkedSolutionIteration[];
  finalIndex: number;
  elementsInspected: number;
  searchSuccessful: boolean;
  explanation: string;
}

export interface UnderstandingSummary {
  label: UnderstandingLabel;
  evidence: string;
  gaps: string[];
  nextStep: string;
}

export interface TutorEvaluation {
  intent: TutorIntent;
  correctness: Correctness;
  chosenAction: TutorAction;
  detectedGaps: string[];
  mentionedIndices: number[];
}

export interface TutorApiRequest {
  message: string;
  requestType: TutorRequestType;
  signedState: string | null;
  question?: BinarySearchProblem;
}

export interface TutorApiResponse {
  signedState: string;
  state: RunState;
  evaluation: TutorEvaluation;
  tutorMessage: string;
  workedSolution: WorkedSolution | null;
  summary: UnderstandingSummary | null;
  provider: TutorProvider;
}

export interface GeminiStructuredOutput {
  intent: TutorIntent;
  correctness: Correctness;
  chosen_action: TutorAction;
  detected_gaps: string[];
  mentioned_indices: number[];
  tutor_message: string;
  summary_evidence: string | null;
  next_step_recommendation: string | null;
}
