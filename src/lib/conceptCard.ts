import type {
  BinarySearchProblem,
  WorkedSolution,
  WorkedSolutionIteration,
} from "@/types/tutor";

export const BINARY_SEARCH_ARRAY = [3, 8, 12, 17, 23, 31, 38, 42, 56] as const;

export const TARGET_VALUE = 31 as const;

export const EVALUATION_CHECKPOINTS = [
  "Why Binary Search requires sorted input",
  "How the middle index is calculated",
  "Why one half of the search range can be discarded",
  "How low and high are updated",
  "Why the algorithm terminates when target is found or search range becomes invalid",
] as const;

export function computeWorkedSolution(
  array: readonly number[],
  target: number
): WorkedSolution {
  const iterations: WorkedSolutionIteration[] = [];
  let low = 0;
  let high = array.length - 1;
  let finalIndex = -1;
  let step = 0;

  while (low <= high) {
    step += 1;
    const mid = Math.floor((low + high) / 2);
    const val = array[mid];
    if (val === target) {
      iterations.push({
        iteration: step,
        low,
        high,
        mid,
        valueAtMid: val,
        comparison: `Array[${mid}] = ${val} == ${target} (target found)`,
        update: `Terminate and return index ${mid}`,
      });
      finalIndex = mid;
      break;
    } else if (val < target) {
      const nextLow = mid + 1;
      iterations.push({
        iteration: step,
        low,
        high,
        mid,
        valueAtMid: val,
        comparison: `Array[${mid}] = ${val} < ${target} (target is greater)`,
        update: `Set low = mid + 1 = ${nextLow}`,
      });
      low = nextLow;
    } else {
      const nextHigh = mid - 1;
      iterations.push({
        iteration: step,
        low,
        high,
        mid,
        valueAtMid: val,
        comparison: `Array[${mid}] = ${val} > ${target} (target is smaller)`,
        update: `Set high = mid - 1 = ${nextHigh}`,
      });
      high = nextHigh;
    }
  }

  return {
    target,
    iterations,
    finalIndex,
    elementsInspected: iterations.length,
    searchSuccessful: finalIndex !== -1,
    explanation:
      finalIndex !== -1
        ? `Binary Search requires an ascending sorted array and 0-based indexing. Starting with low=0 and high=${array.length - 1}, each step computes mid = floor((low + high) / 2), compares Array[mid] to ${target}, and discards half the search range until Array[${finalIndex}] = ${target} is found after ${iterations.length} inspection${iterations.length === 1 ? "" : "s"}.`
        : `Target ${target} is not in the array; low exceeded high after ${iterations.length} inspections.`,
  };
}

export function generateBinarySearchQuestion(
  excludeTarget?: number
): BinarySearchProblem {
  const values = new Set<number>();
  while (values.size < 9) {
    values.add(Math.floor(Math.random() * 95) + 3);
  }
  const array = Array.from(values).sort((a, b) => a - b);
  const candidates = array.filter((v) => v !== excludeTarget);
  const target =
    candidates[Math.floor(Math.random() * candidates.length)] ?? array[5];
  return { array, target };
}

export const CANONICAL_WORKED_SOLUTION: WorkedSolution = {
  target: TARGET_VALUE,
  iterations: [
    {
      iteration: 1,
      low: 0,
      high: 8,
      mid: 4,
      valueAtMid: 23,
      comparison: "Array[4] = 23 < 31 (target is greater)",
      update: "Set low = mid + 1 = 5",
    },
    {
      iteration: 2,
      low: 5,
      high: 8,
      mid: 6,
      valueAtMid: 38,
      comparison: "Array[6] = 38 > 31 (target is smaller)",
      update: "Set high = mid - 1 = 5",
    },
    {
      iteration: 3,
      low: 5,
      high: 5,
      mid: 5,
      valueAtMid: 31,
      comparison: "Array[5] = 31 == 31 (target found)",
      update: "Terminate and return index 5",
    },
  ],
  finalIndex: 5,
  elementsInspected: 3,
  searchSuccessful: true,
  explanation:
    "Binary Search requires an ascending sorted array and 0-based indexing. Starting with low=0 and high=8, each step computes mid = floor((low + high) / 2), compares Array[mid] to 31, and discards half the search range until Array[5] = 31 is found after 3 inspections.",
} as const;

export const CONCEPT_CARD_SUMMARY = {
  topic: "Binary Search",
  array: BINARY_SEARCH_ARRAY,
  target: TARGET_VALUE,
  algorithm:
    "low = 0, high = 8; mid = floor((low + high) / 2); if Array[mid] == target found; if Array[mid] < target set low = mid + 1; if Array[mid] > target set high = mid - 1; repeat while low <= high; if low > high target absent.",
  keyPoints: [
    "Ascending sorted input required",
    "Zero-based indexing",
    "Halves search range each step",
    "O(log n) time complexity",
    "O(1) iterative auxiliary space",
  ],
  checkpoints: EVALUATION_CHECKPOINTS,
} as const;
