import type { JsonSchemaLike, PromptSpec } from "../types/learning";
import { QUESTIONS_SCHEMA } from "./questions";

export interface VideoLessonPromptInput {
  maxQuestions: number;
}

const stringArray: JsonSchemaLike = { type: "array", items: { type: "string" } };

/** One-time video analysis: notes (concepts, explanations, details) plus questions. SDK SchemaRequest shape. */
export const VIDEO_LESSON_SCHEMA: JsonSchemaLike = {
  type: "object",
  properties: {
    title: { type: "string" },
    concepts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          summary: { type: "string" },
          explanation: { type: "string" },
        },
        required: ["id", "name", "summary", "explanation"],
      },
    },
    details: stringArray,
    questions: QUESTIONS_SCHEMA,
  },
  required: ["title", "concepts", "details", "questions"],
};

/**
 * The video itself travels as a separate media part, not in this text, so the prompt never contains the URL
 * or any transcript. Everything must come from the video: later answers are graded against these notes only.
 */
export function buildVideoLessonPrompt({ maxQuestions }: VideoLessonPromptInput): PromptSpec {
  return {
    system: [
      "You are a tutor who turns a video into study notes and reasoning-focused questions.",
      "Watch the whole video attached to the request, using both its audio and its visuals.",
      "Use only what the video actually says or shows. Do not add outside knowledge, and do not guess from the title: if something is not in the video, leave it out.",
      "Reply with JSON only, matching the schema.",
    ].join(" "),
    prompt: [
      "Study notes and questions for the attached video.",
      "Tasks:",
      "1. title: the video's topic in at most 12 words.",
      '2. concepts: the 2-6 main concepts the video teaches. Each has a short id ("c1", "c2", ...), a name, a one-sentence summary, and an explanation of 2-3 sentences in your own words, as taught in the video.',
      "3. details: up to 8 important details a learner should remember (facts, numbers, examples, steps), one sentence each.",
      `4. questions: up to ${maxQuestions} questions that test understanding, not recall. Use a mix of types:`,
      "- understanding: explain why or how in your own words",
      "- application: apply the idea to a new situation",
      "- reasoning: compare, predict, justify, or find the flaw in a claim",
      "Spread difficulty from easy to hard. Each question lists the concept ids it tests and 2-4 expectedPoints, the key ideas a good answer contains (taken from the video).",
      "Do not ask for definitions, yes/no answers, or details about the video itself (speaker, timestamps).",
    ].join("\n"),
    schema: VIDEO_LESSON_SCHEMA,
  };
}
