import { DIFFICULTIES, QUESTION_TYPES, type JsonSchemaLike, type PromptSpec } from "../types/learning";
import { fence, UNTRUSTED_NOTICE } from "./shared";

export interface QuestionPromptInput {
  title: string;
  content: string;
  maxQuestions: number;
}

const stringArray = (description: string): JsonSchemaLike => ({ type: "array", description, items: { type: "string" } });

/** The `questions` array schema, shared by text and video lessons. */
export const QUESTIONS_SCHEMA: JsonSchemaLike = {
  type: "array",
  items: {
    type: "object",
    properties: {
      type: { type: "string", enum: [...QUESTION_TYPES] },
      difficulty: { type: "string", enum: [...DIFFICULTIES] },
      conceptIds: stringArray("ids from concepts that this question tests"),
      prompt: { type: "string" },
      expectedPoints: stringArray("key ideas a good answer contains"),
    },
    required: ["type", "difficulty", "conceptIds", "prompt", "expectedPoints"],
  },
};

/** Plain schema in the SDK SchemaRequest shape (see HYBRID_INFERENCE.md). */
export const QUESTION_SET_SCHEMA: JsonSchemaLike = {
  type: "object",
  properties: {
    concepts: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, name: { type: "string" }, summary: { type: "string" } },
        required: ["id", "name", "summary"],
      },
    },
    questions: QUESTIONS_SCHEMA,
  },
  required: ["concepts", "questions"],
};

export function buildQuestionPrompt({ title, content, maxQuestions }: QuestionPromptInput): PromptSpec {
  return {
    system: [
      "You are a tutor who writes reasoning-focused questions from study material.",
      UNTRUSTED_NOTICE,
      "Reply with JSON only, matching the schema.",
    ].join(" "),
    prompt: [
      `Title: ${title}`,
      fence("material", content),
      "Tasks:",
      '1. List 2-6 key concepts: a short id ("c1", "c2", ...), a name, and a one-sentence summary.',
      `2. Write up to ${maxQuestions} questions that test understanding, not recall. Use a mix of types:`,
      "- understanding: explain why or how in your own words",
      "- application: apply the idea to a new situation",
      "- reasoning: compare, predict, justify, or find the flaw in a claim",
      "Spread difficulty from easy to hard. Each question lists the concept ids it tests and 2-4 expectedPoints, the key ideas a good answer contains.",
      "Do not ask for definitions or yes/no answers. Use only the material.",
    ].join("\n"),
    schema: QUESTION_SET_SCHEMA,
  };
}
