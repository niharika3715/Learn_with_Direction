import type { Evaluation, RawEvaluation, Scores, Verdict } from "../types/learning";

const WEIGHTS = { correctness: 0.5, completeness: 0.25, reasoning: 0.25 } as const;

export const CORRECT_THRESHOLD = 80;
export const PARTIAL_THRESHOLD = 40;

export function overallScore(s: Scores): number {
  return Math.round(
    s.correctness * WEIGHTS.correctness + s.completeness * WEIGHTS.completeness + s.reasoning * WEIGHTS.reasoning,
  );
}

/** Verdict is derived from the correctness score only. */
export function verdictFor(correctness: number): Verdict {
  if (correctness >= CORRECT_THRESHOLD) return "correct";
  if (correctness >= PARTIAL_THRESHOLD) return "partially_correct";
  return "incorrect";
}

export function finalizeEvaluation(raw: RawEvaluation): Evaluation {
  return { ...raw, overall: overallScore(raw.scores), verdict: verdictFor(raw.scores.correctness) };
}
