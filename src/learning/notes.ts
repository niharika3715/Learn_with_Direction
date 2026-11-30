import type { Concept } from "../types/learning";

/**
 * Grounding text for grading a video lesson: built in code from the validated analysis, so what answers are graded
 * against is exactly what the learner sees on the overview. Field caps in validateVideoLesson keep it well inside
 * the on-device evaluation budget.
 */
export function buildVideoNotes(title: string, concepts: readonly Concept[], details: readonly string[]): string {
  return [
    `Video: ${title}`,
    "",
    "Concepts:",
    ...concepts.map((c) => `- ${c.name}: ${c.summary}${c.explanation ? ` ${c.explanation}` : ""}`),
    "",
    "Important details:",
    ...details.map((d) => `- ${d}`),
  ].join("\n");
}
