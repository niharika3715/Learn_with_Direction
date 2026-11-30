import {
  DIFFICULTIES,
  QUESTION_TYPES,
  type Concept,
  type Question,
  type RawEvaluation,
} from "../types/learning";

export const MAX_QUESTIONS = 5;
export const MAX_CONCEPTS = 6;

/** Thrown for malformed model output. `retryable` lets the engine retry once, like inference errors. */
export class ValidationError extends Error {
  readonly retryable = true;
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = "ValidationError";
    this.path = path;
  }
}

function fail(path: string, message: string): never {
  throw new ValidationError(path, message);
}

function obj(v: unknown, path: string): Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) fail(path, "expected an object");
  return v as Record<string, unknown>;
}

function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) fail(path, "expected an array");
  return v;
}

/** Non-empty string; over-long values are cut to `max` to keep later prompts inside the token budget. */
function str(v: unknown, path: string, max: number): string {
  if (typeof v !== "string") fail(path, "expected a string");
  const t = v.trim();
  if (!t) fail(path, "must not be empty");
  return t.length > max ? t.slice(0, max).trimEnd() : t;
}

function oneOf<T extends string>(v: unknown, path: string, allowed: readonly T[]): T {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (!(allowed as readonly string[]).includes(s)) fail(path, `expected one of ${allowed.join(", ")}`);
  return s as T;
}

/** Strict: numbers outside 0-100 are rejected, not rescaled (a 0-1 answer would silently read as ~0). */
function score(v: unknown, path: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100) fail(path, "expected a number from 0 to 100");
  return Math.round(v);
}

function stringList(v: unknown, path: string, max: number, maxItems: number): string[] {
  return arr(v, path)
    .slice(0, maxItems)
    .map((x, i) => str(x, `${path}[${i}]`, max));
}

export interface QuestionSet {
  concepts: Concept[];
  questions: Question[];
}

interface ConceptCaps {
  summary: number;
  /** Set for video lessons, where each concept must carry an explanation of at most this length. */
  explanation?: number;
}

function parseConcepts(rawConcepts: unknown[], caps: ConceptCaps): { concepts: Concept[]; ids: Set<string> } {
  if (!rawConcepts.length) fail("$.concepts", "at least one concept is required");
  const ids = new Set<string>();
  const concepts = rawConcepts.slice(0, MAX_CONCEPTS).map((c, i): Concept => {
    const p = `$.concepts[${i}]`;
    const o = obj(c, p);
    const id = str(o.id, `${p}.id`, 40);
    if (ids.has(id)) fail(`${p}.id`, `duplicate concept id "${id}"`);
    ids.add(id);
    return {
      id,
      name: str(o.name, `${p}.name`, 120),
      summary: str(o.summary, `${p}.summary`, caps.summary),
      ...(caps.explanation && { explanation: str(o.explanation, `${p}.explanation`, caps.explanation) }),
    };
  });
  return { concepts, ids };
}

function parseQuestions(rawQuestions: unknown[], ids: Set<string>, limit: number): Question[] {
  if (!rawQuestions.length) fail("$.questions", "at least one question is required");
  return rawQuestions.slice(0, limit).map((q, i): Question => {
    const p = `$.questions[${i}]`;
    const o = obj(q, p);
    const conceptIds = [...new Set(stringList(o.conceptIds, `${p}.conceptIds`, 40, MAX_CONCEPTS))].filter((id) =>
      ids.has(id),
    );
    if (!conceptIds.length) fail(`${p}.conceptIds`, "no known concept ids");
    const expectedPoints = stringList(o.expectedPoints, `${p}.expectedPoints`, 300, 4);
    if (!expectedPoints.length) fail(`${p}.expectedPoints`, "at least one expected point is required");
    return {
      id: `q${i + 1}`,
      type: oneOf(o.type, `${p}.type`, QUESTION_TYPES),
      difficulty: oneOf(o.difficulty, `${p}.difficulty`, DIFFICULTIES),
      conceptIds,
      prompt: str(o.prompt, `${p}.prompt`, 500),
      expectedPoints,
    };
  });
}

const questionLimit = (maxQuestions: number) => Math.min(Math.max(1, Math.floor(maxQuestions)), MAX_QUESTIONS);

/**
 * Validates the question-generation response.
 * - Extra questions beyond `maxQuestions` (<= 5) are dropped; zero valid questions is an error.
 * - Question ids are assigned here (q1..), never taken from the model.
 * - Unknown concept ids on a question are dropped; a question left with none is an error.
 */
export function validateQuestionSet(value: unknown, maxQuestions = MAX_QUESTIONS): QuestionSet {
  const root = obj(value, "$");
  const { concepts, ids } = parseConcepts(arr(root.concepts, "$.concepts"), { summary: 400 });
  const questions = parseQuestions(arr(root.questions, "$.questions"), ids, questionLimit(maxQuestions));
  return { concepts, questions };
}

export interface VideoLesson extends QuestionSet {
  title: string;
  details: string[];
}

/**
 * Validates the one-time video analysis: title, concepts (each with an explanation), important details and
 * questions. Same question rules as validateQuestionSet. Details are required (1-8, each cut to 200 characters)
 * because they are part of the grounding notes that later answers are graded against.
 */
export function validateVideoLesson(value: unknown, maxQuestions = MAX_QUESTIONS): VideoLesson {
  const root = obj(value, "$");
  const { concepts, ids } = parseConcepts(arr(root.concepts, "$.concepts"), { summary: 240, explanation: 400 });
  const details = stringList(root.details, "$.details", 200, 8);
  if (!details.length) fail("$.details", "at least one important detail is required");
  const questions = parseQuestions(arr(root.questions, "$.questions"), ids, questionLimit(maxQuestions));
  return { title: str(root.title, "$.title", 120), concepts, details, questions };
}

/**
 * Validates the answer-evaluation response. `overall` and `verdict` are not accepted from the model.
 * Unknown concept ids in `missingConcepts` are dropped.
 */
export function validateEvaluation(value: unknown, knownConceptIds: ReadonlySet<string>): RawEvaluation {
  const root = obj(value, "$");
  const scores = obj(root.scores, "$.scores");
  const feedback = stringList(root.feedback, "$.feedback", 400, 4);
  if (!feedback.length) fail("$.feedback", "at least one feedback item is required");
  return {
    scores: {
      correctness: score(scores.correctness, "$.scores.correctness"),
      completeness: score(scores.completeness, "$.scores.completeness"),
      reasoning: score(scores.reasoning, "$.scores.reasoning"),
    },
    missingConcepts: [...new Set(stringList(root.missingConcepts, "$.missingConcepts", 40, MAX_CONCEPTS))].filter((id) =>
      knownConceptIds.has(id),
    ),
    misconceptions: stringList(root.misconceptions, "$.misconceptions", 300, 5),
    feedback,
    improvedExplanation: str(root.improvedExplanation, "$.improvedExplanation", 1200),
  };
}
