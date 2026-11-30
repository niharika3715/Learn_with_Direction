import type {
  Concept,
  Evaluation,
  GenerateRequest,
  Lesson,
  Question,
  StructuredGenerator,
} from "../../src/types/learning";
import { createSession } from "../../src/learning/session";

export const CONTENT =
  "Photosynthesis converts light energy into chemical energy. Chloroplasts absorb light with chlorophyll, " +
  "and the light reactions split water, releasing oxygen. The Calvin cycle then uses ATP and NADPH to fix carbon dioxide into sugar.";

export const rawQuestionSet = () => ({
  concepts: [
    { id: "c1", name: "Light reactions", summary: "Light splits water and makes ATP and NADPH." },
    { id: "c2", name: "Calvin cycle", summary: "ATP and NADPH fix CO2 into sugar." },
  ],
  questions: [
    { type: "understanding", difficulty: "easy", conceptIds: ["c1"], prompt: "Why is oxygen released?", expectedPoints: ["water is split"] },
    { type: "application", difficulty: "medium", conceptIds: ["c2"], prompt: "What if CO2 were absent?", expectedPoints: ["no sugar", "ATP builds up"] },
    { type: "reasoning", difficulty: "hard", conceptIds: ["c1", "c2"], prompt: "Why can't the Calvin cycle run in the dark for long?", expectedPoints: ["needs ATP/NADPH from light"] },
  ],
});

export const rawEvaluation = (overrides: Record<string, unknown> = {}) => ({
  scores: { correctness: 90, completeness: 80, reasoning: 70 },
  missingConcepts: [],
  misconceptions: [],
  feedback: ["Explain where the oxygen comes from."],
  improvedExplanation: "Water is split in the light reactions, releasing oxygen.",
  ...overrides,
});

export const concepts: Concept[] = [
  { id: "c1", name: "Light reactions", summary: "s1" },
  { id: "c2", name: "Calvin cycle", summary: "s2" },
];

export const lesson: Lesson = { title: "Photosynthesis", content: CONTENT, originalLength: CONTENT.length, truncated: false, concepts };

export const q = (id: string, over: Partial<Question> = {}): Question => ({
  id,
  type: "understanding",
  difficulty: "medium",
  conceptIds: ["c1"],
  prompt: `Question ${id}`,
  expectedPoints: ["p"],
  ...over,
});

export const evaluation = (overall: number, over: Partial<Evaluation> = {}): Evaluation => ({
  scores: { correctness: overall, completeness: overall, reasoning: overall },
  overall,
  verdict: overall >= 80 ? "correct" : overall >= 40 ? "partially_correct" : "incorrect",
  missingConcepts: [],
  misconceptions: [],
  feedback: ["f"],
  improvedExplanation: "e",
  ...over,
});

export const sessionWith = (questions: Question[]) => createSession(lesson, questions);

/** Fake generator: runs the engine's validator over canned data, like the real adapter does. */
export function fakeGenerator(responses: unknown[], source: "on_device" | "in_cloud" = "on_device") {
  const requests: GenerateRequest<unknown>[] = [];
  let i = 0;
  const generate = (async (req: GenerateRequest<unknown>) => {
    requests.push(req);
    const next = responses[Math.min(i++, responses.length - 1)];
    if (next instanceof Error) throw next;
    return { data: req.validate(next), source };
  }) as StructuredGenerator;
  return { generate, requests };
}

export const VIDEO_URL = "https://www.youtube.com/watch?v=9hE5-98ZeCg";

/** Scripted reply for the one-time video analysis (test data, not model output). */
export const rawVideoLesson = () => ({
  title: "How the Calvin cycle works",
  concepts: [
    { id: "c1", name: "Light reactions", summary: "Light splits water.", explanation: "Chlorophyll absorbs light, water is split, and ATP and NADPH are made." },
    { id: "c2", name: "Calvin cycle", summary: "Sugar from CO2.", explanation: "ATP and NADPH power the fixing of carbon dioxide into sugar." },
  ],
  details: ["Oxygen is released when water is split.", "The Calvin cycle needs ATP and NADPH from the light reactions."],
  questions: rawQuestionSet().questions,
});
