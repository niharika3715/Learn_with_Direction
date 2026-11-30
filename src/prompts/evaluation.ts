import type { Concept, JsonSchemaLike, PromptSpec, Question } from "../types/learning";
import { fence, UNTRUSTED_NOTICE } from "./shared";

export interface EvaluationPromptInput {
  content: string;
  concepts: Concept[];
  question: Question;
  answer: string;
}

const stringArray: JsonSchemaLike = { type: "array", items: { type: "string" } };

export const EVALUATION_SCHEMA: JsonSchemaLike = {
  type: "object",
  properties: {
    scores: {
      type: "object",
      properties: {
        correctness: { type: "integer" },
        completeness: { type: "integer" },
        reasoning: { type: "integer" },
      },
      required: ["correctness", "completeness", "reasoning"],
    },
    missingConcepts: stringArray,
    misconceptions: stringArray,
    feedback: stringArray,
    improvedExplanation: { type: "string" },
  },
  required: ["scores", "missingConcepts", "misconceptions", "feedback", "improvedExplanation"],
};

export function buildEvaluationPrompt({ content, concepts, question, answer }: EvaluationPromptInput): PromptSpec {
  return {
    system: [
      "You are a fair, precise tutor grading a student's answer using only the study material.",
      UNTRUSTED_NOTICE,
      "Reply with JSON only, matching the schema.",
    ].join(" "),
    prompt: [
      "Concepts:",
      ...concepts.map((c) => `- ${c.id}: ${c.name}: ${c.summary}`),
      fence("material", content),
      `Question (${question.type}, ${question.difficulty}): ${question.prompt}`,
      "Key points a good answer contains:",
      ...question.expectedPoints.map((p) => `- ${p}`),
      fence("answer", answer),
      "Grade the answer:",
      "- scores: integers 0-100. correctness = is it right; completeness = how many key points it covers; reasoning = does it explain or justify, not just state a result (a correct but unexplained answer scores low here).",
      "- missingConcepts: ids of concepts the answer did not demonstrate (empty if none).",
      "- misconceptions: specific wrong beliefs the answer shows (empty if none).",
      "- feedback: 1-4 actionable steps, each starting with a verb.",
      "- improvedExplanation: a model answer in 2-5 sentences, based on the material.",
    ].join("\n"),
    schema: EVALUATION_SCHEMA,
  };
}
