"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BINARY_SEARCH_ARRAY,
  computeWorkedSolution,
  CONCEPT_CARD_SUMMARY,
  generateBinarySearchQuestion,
  TARGET_VALUE,
} from "@/lib/conceptCard";
import type {
  BinarySearchProblem,
  RunState,
  TutorApiRequest,
  TutorApiResponse,
  TutorEvaluation,
  TutorProvider,
  UnderstandingLabel,
  UnderstandingSummary,
  WorkedSolution,
} from "@/types/tutor";

interface ChatMessage {
  id: string;
  role: "learner" | "tutor";
  content: string;
  isEmptySubmission?: boolean;
  action?: string;
}

function buildWelcomeMessage(problem: BinarySearchProblem): ChatMessage {
  return {
    id: "welcome",
    role: "tutor",
    content: `Welcome! Trace Binary Search on [${problem.array.join(", ")}] to find target ${problem.target}. Share your initial low/high, each mid and Array[mid], low/high updates, final index, and total middle elements inspected.`,
  };
}

const DEFAULT_PROBLEM: BinarySearchProblem = {
  array: BINARY_SEARCH_ARRAY,
  target: TARGET_VALUE,
};

const INITIAL_RUN_STATE: RunState = {
  turnCount: 0,
  maxTurns: 3,
  hintsUsed: 0,
  effectiveMaxHints: 2,
  clarificationUsed: false,
  status: "in_progress",
  understandingLabel: null,
  history: [],
};

const LABEL_BADGE_CLASSES: Record<UnderstandingLabel, string> = {
  "Demonstrated Understanding":
    "bg-emerald-100 text-emerald-900 border-emerald-300",
  Developing: "bg-sky-100 text-sky-900 border-sky-300",
  "Getting Started": "bg-amber-100 text-amber-900 border-amber-300",
};

export default function HomePage() {
  const [question, setQuestion] =
    useState<BinarySearchProblem>(DEFAULT_PROBLEM);
  const [signedState, setSignedState] = useState<string | null>(null);
  const [runState, setRunState] = useState<RunState>(INITIAL_RUN_STATE);
  const [provider, setProvider] = useState<TutorProvider>("gemini");
  const [lastEvaluation, setLastEvaluation] = useState<TutorEvaluation | null>(
    null
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    buildWelcomeMessage(DEFAULT_PROBLEM),
  ]);
  const [input, setInput] = useState("");
  const [mentionedIndices, setMentionedIndices] = useState<number[]>([]);
  const [workedSolution, setWorkedSolution] = useState<WorkedSolution | null>(
    null
  );
  const [summary, setSummary] = useState<UnderstandingSummary | null>(null);
  const [activeIteration, setActiveIteration] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const submitLockRef = useRef(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, workedSolution, summary]);

  function handleStartNewRun() {
    if (submitLockRef.current) return;
    const nextQuestion = generateBinarySearchQuestion(question.target);
    setQuestion(nextQuestion);
    setSignedState(null);
    setRunState(INITIAL_RUN_STATE);
    setProvider("gemini");
    setLastEvaluation(null);
    setMessages([buildWelcomeMessage(nextQuestion)]);
    setInput("");
    setMentionedIndices([]);
    setWorkedSolution(null);
    setSummary(null);
    setActiveIteration(1);
    setError(null);
  }

  async function sendTutorRequest(
    requestType: "submit_answer" | "show_solution",
    rawMessage: string
  ) {
    if (submitLockRef.current || runState.status === "completed") return;
    submitLockRef.current = true;
    setIsSubmitting(true);
    setError(null);

    const trimmed = rawMessage.trim();
    const learnerBubble: ChatMessage = {
      id: `learner-${Date.now()}`,
      role: "learner",
      content:
        requestType === "show_solution"
          ? "Show Solution"
          : trimmed || "(Empty message submitted)",
      isEmptySubmission: requestType === "submit_answer" && trimmed.length === 0,
    };
    setMessages((prev) => [...prev, learnerBubble]);
    if (requestType === "submit_answer") {
      setInput("");
    }

    try {
      const payload: TutorApiRequest = {
        message: rawMessage,
        requestType,
        signedState,
        question,
      };
      const res = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Request failed. Please try again.");
        return;
      }

      const apiRes = data as TutorApiResponse;
      setSignedState(apiRes.signedState);
      setRunState(apiRes.state);
      setProvider(apiRes.provider);
      setLastEvaluation(apiRes.evaluation);
      setWorkedSolution(apiRes.workedSolution);
      setSummary(apiRes.summary);

      if (apiRes.evaluation.mentionedIndices.length > 0) {
        setMentionedIndices((prev) =>
          Array.from(new Set([...prev, ...apiRes.evaluation.mentionedIndices]))
        );
      }

      if (apiRes.state.status === "completed") {
        setActiveIteration(1);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `tutor-${Date.now()}`,
          role: "tutor",
          content: apiRes.tutorMessage,
          action: apiRes.evaluation.chosenAction,
        },
      ]);
    } catch {
      setError("Network error communicating with the tutor. Please retry.");
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void sendTutorRequest("submit_answer", input);
    }
  }

  const activeWorkedSolution = useMemo(
    () => computeWorkedSolution(question.array, question.target),
    [question]
  );

  const completedIteration =
    runState.status === "completed"
      ? activeWorkedSolution.iterations.find(
          (it) => it.iteration === activeIteration
        ) ?? activeWorkedSolution.iterations[0]
      : null;

  const isCompleted = runState.status === "completed";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              AI Learning Companion — Teach, Don&apos;t Tell
            </h1>
            <p className="text-xs text-slate-600">
              Socratic Binary Search Tutor (Strict Concept Card Scope)
            </p>
          </div>
          <button
            type="button"
            onClick={handleStartNewRun}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Start New Run
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-4 p-4 lg:grid-cols-12 lg:p-6">
        {/* LEFT PANE: Pinned Concept Card & Array Visualizer */}
        <section
          aria-label="Practice Problem and Array Visualizer"
          className="space-y-4 lg:col-span-5"
        >
          <div className="sticky top-3 z-10 rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:static">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Practice Problem — Binary Search
              </h2>
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-900">
                Target: {question.target}
              </span>
            </div>

            <p className="mt-2 text-xs font-medium text-slate-600">
              Sorted 0-indexed array:{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-900">
                [{question.array.join(", ")}]
              </code>
            </p>

            {/* Interactive 9-tile Array Visualizer */}
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Array Visualizer
                </span>
                {isCompleted ? (
                  <div
                    className="flex items-center gap-1"
                    role="group"
                    aria-label="Completed trace iterations"
                  >
                    {activeWorkedSolution.iterations.map((it) => (
                      <button
                        key={it.iteration}
                        type="button"
                        onClick={() => setActiveIteration(it.iteration)}
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold transition ${
                          activeIteration === it.iteration
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        Iter {it.iteration}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    {mentionedIndices.length > 0
                      ? `Mentioned indices: ${mentionedIndices.join(", ")}`
                      : "Mention indices in your trace to highlight"}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-9 gap-1.5">
                {question.array.map((val, idx) => {
                  const isMentioned =
                    !isCompleted && mentionedIndices.includes(idx);
                  const isMid = completedIteration?.mid === idx;
                  const isLow = completedIteration?.low === idx;
                  const isHigh = completedIteration?.high === idx;
                  const inRange =
                    completedIteration !== null &&
                    idx >= completedIteration.low &&
                    idx <= completedIteration.high;

                  let tileStyle =
                    "border-slate-200 bg-slate-50 text-slate-800";
                  if (isCompleted) {
                    if (isMid) {
                      tileStyle =
                        "border-indigo-600 bg-indigo-100 text-indigo-950 ring-2 ring-indigo-500/30";
                    } else if (inRange) {
                      tileStyle =
                        "border-sky-300 bg-sky-50 text-sky-950";
                    } else {
                      tileStyle =
                        "border-slate-200 bg-slate-100 text-slate-400";
                    }
                  } else if (isMentioned) {
                    tileStyle =
                      "border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-400/40";
                  }

                  const markers: string[] = [];
                  if (isLow) markers.push("L");
                  if (isMid) markers.push("M");
                  if (isHigh) markers.push("H");

                  return (
                    <div key={idx} className="flex flex-col items-center">
                      <div
                        className={`flex h-11 w-full flex-col items-center justify-center rounded-lg border text-sm font-bold transition ${tileStyle}`}
                      >
                        <span>{val}</span>
                        {markers.length > 0 && (
                          <span className="text-[9px] font-extrabold leading-none text-indigo-700">
                            {markers.join("/")}
                          </span>
                        )}
                      </div>
                      <span className="mt-1 font-mono text-[11px] text-slate-500">
                        {idx}
                      </span>
                    </div>
                  );
                })}
              </div>

              {completedIteration && (
                <p className="mt-2 rounded-md bg-slate-100 px-2.5 py-1.5 text-xs text-slate-700">
                  <strong>Iter {completedIteration.iteration}:</strong> low=
                  {completedIteration.low}, high={completedIteration.high}, mid=
                  {completedIteration.mid} → {completedIteration.comparison} (
                  {completedIteration.update})
                </p>
              )}
            </div>

            {/* Compact 5-point task checklist */}
            <div className="mt-4 border-t border-slate-100 pt-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Include in Your Trace
              </h3>
              <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                <li>1. Initial low and high indices</li>
                <li>2. Each mid index and Array[mid] value inspected</li>
                <li>3. How low or high updates after each comparison</li>
                <li>4. Final index where target {question.target} is found</li>
                <li>5. Total number of middle elements inspected</li>
              </ul>
            </div>
          </div>

          {/* Collapsible Learning Notes (collapsed by default) */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <button
              type="button"
              onClick={() => setNotesOpen((v) => !v)}
              aria-expanded={notesOpen}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <span>Binary Search Learning Notes</span>
              <span className="text-xs text-slate-500">
                {notesOpen ? "Hide" : "Show"}
              </span>
            </button>
            {notesOpen && (
              <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-700 space-y-2">
                <p>
                  <strong>Algorithm:</strong>{" "}
                  <span className="font-mono">
                    {CONCEPT_CARD_SUMMARY.algorithm}
                  </span>
                </p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {CONCEPT_CARD_SUMMARY.keyPoints.map((pt) => (
                    <li key={pt}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT PANE: Socratic Tutor Workspace */}
        <section
          aria-label="Socratic Tutor Workspace"
          className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-7"
        >
          {/* Top Status Bar */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
            <span className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-800">
              Turn {runState.turnCount} / {runState.maxTurns}
            </span>
            <span className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-800">
              Hints {runState.hintsUsed} / {runState.effectiveMaxHints}
            </span>
            <span className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-800">
              Clarification {runState.clarificationUsed ? "1 / 1" : "0 / 1"}
            </span>
            {provider === "fallback" && (
              <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                [Fallback Mode]
              </span>
            )}
          </div>

          {/* Scrollable Chat Transcript */}
          <div className="h-[340px] flex-1 space-y-3 overflow-y-auto p-4 lg:h-[380px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${
                  msg.role === "learner" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    msg.role === "learner"
                      ? "bg-slate-900 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-900"
                  }`}
                >
                  <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide opacity-75">
                    <span>{msg.role === "learner" ? "You" : "Tutor"}</span>
                    {msg.action && (
                      <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] text-slate-800">
                        {msg.action}
                      </span>
                    )}
                  </div>
                  {msg.isEmptySubmission ? (
                    <p className="italic opacity-90">{msg.content}</p>
                  ) : (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  )}
                </div>
              </div>
            ))}

            {/* Worked Solution Card */}
            {workedSolution && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
                <h3 className="text-sm font-bold text-indigo-950">
                  Worked Solution (Target {workedSolution.target})
                </h3>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-indigo-200 text-indigo-900">
                        <th className="py-1 pr-2">Iteration</th>
                        <th className="py-1 pr-2">Low</th>
                        <th className="py-1 pr-2">High</th>
                        <th className="py-1 pr-2">Mid</th>
                        <th className="py-1 pr-2">Array[Mid]</th>
                        <th className="py-1">Decision</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workedSolution.iterations.map((it) => (
                        <tr
                          key={it.iteration}
                          className="border-b border-indigo-100 text-slate-800"
                        >
                          <td className="py-1.5 pr-2 font-semibold">
                            {it.iteration}
                          </td>
                          <td className="py-1.5 pr-2 font-mono">{it.low}</td>
                          <td className="py-1.5 pr-2 font-mono">{it.high}</td>
                          <td className="py-1.5 pr-2 font-mono">{it.mid}</td>
                          <td className="py-1.5 pr-2 font-mono">
                            {it.valueAtMid}
                          </td>
                          <td className="py-1.5">
                            {it.comparison}; {it.update}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs font-semibold text-indigo-950">
                  Final Result: Found at index {workedSolution.finalIndex},{" "}
                  {workedSolution.elementsInspected} middle elements inspected.
                </p>
              </div>
            )}

            {/* Understanding Summary Card */}
            {summary && (
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Understanding Summary
                  </h3>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${LABEL_BADGE_CLASSES[summary.label]}`}
                  >
                    {summary.label}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-700">{summary.evidence}</p>
                {summary.gaps.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {summary.gaps.map((gap) => (
                      <span
                        key={gap}
                        className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800 border border-rose-200"
                      >
                        Gap: {gap}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950">
                  <strong>Recommended Next Step:</strong> {summary.nextStep}
                </div>
              </div>
            )}

            <div ref={transcriptEndRef} />
          </div>

          {/* Inline Error Banner */}
          {error && (
            <div
              role="alert"
              className="mx-4 mb-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
            >
              {error}
            </div>
          )}

          {/* Input & Controls Bar */}
          <div className="border-t border-slate-200 p-4">
            <label
              htmlFor="learner-trace-input"
              className="block text-xs font-semibold text-slate-700"
            >
              Your Binary Search Trace (Ctrl/Cmd + Enter to submit)
            </label>
            <textarea
              id="learner-trace-input"
              rows={3}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isSubmitting || isCompleted}
              placeholder={
                isCompleted
                  ? "Run completed. Click Start New Run to practice again."
                  : "Example: Start low=0, high=8 -> mid=4, Array[4]=23 < 31, so set low=5..."
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-100"
            />
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void sendTutorRequest("submit_answer", input)}
                  disabled={isSubmitting || isCompleted}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? "Evaluating..." : "Submit"}
                </button>
                <button
                  type="button"
                  onClick={() => void sendTutorRequest("show_solution", "")}
                  disabled={isSubmitting || isCompleted}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Show Solution
                </button>
              </div>
              <button
                type="button"
                onClick={handleStartNewRun}
                disabled={isSubmitting}
                className="rounded-lg border border-slate-300 bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Start New Run
              </button>
            </div>
          </div>

          {/* Collapsible Judge / State Inspector Footer Drawer */}
          <div className="border-t border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              aria-expanded={inspectorOpen}
              className="flex w-full items-center justify-between px-4 py-2 text-left text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              <span>Judge / State Inspector</span>
              <span>{inspectorOpen ? "Hide" : "Show"}</span>
            </button>
            {inspectorOpen && (
              <pre className="max-h-52 overflow-auto border-t border-slate-200 bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                {JSON.stringify(
                  {
                    state: {
                      turnCount: runState.turnCount,
                      hintsUsed: runState.hintsUsed,
                      effectiveMaxHints: runState.effectiveMaxHints,
                      clarificationUsed: runState.clarificationUsed,
                      status: runState.status,
                      provider,
                    },
                    lastEvaluation,
                  },
                  null,
                  2
                )}
              </pre>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
