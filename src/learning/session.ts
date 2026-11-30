import type {
  ConceptProgress,
  Evaluation,
  Lesson,
  ProgressSummary,
  Question,
  Session,
  SourceValue,
  TrendValue,
} from "../types/learning";
import { adaptDifficulty, difficultyRank, INITIAL_ABILITY, targetDifficulty, updateAbility } from "./difficulty";
import { LearningError } from "./errors";

const MASTERY_SMOOTHING = 0.5;
/** A concept the answer missed is observed at no more than this, whatever the overall score. */
const MISSED_CONCEPT_CAP = 40;
export const WEAK_CONCEPT_BELOW = 60;
const TREND_DELTA = 10;

export function createSession(lesson: Lesson, questions: Question[]): Session {
  return {
    lesson,
    questions,
    records: [],
    ability: INITIAL_ABILITY,
    difficulty: targetDifficulty(INITIAL_ABILITY),
    mastery: {},
  };
}

export const remainingQuestions = (s: Session): Question[] => {
  const done = new Set(s.records.map((r) => r.questionId));
  return s.questions.filter((q) => !done.has(q.id));
};

export const isComplete = (s: Session): boolean => remainingQuestions(s).length === 0;

/** How much a question would help: average over its concepts of (100 - mastery); unassessed concepts count as 100. */
function conceptNeed(s: Session, q: Question): number {
  const needs = q.conceptIds.map((id) => 100 - (s.mastery[id]?.score ?? 0));
  return needs.reduce((a, b) => a + b, 0) / needs.length;
}

/**
 * Picks the next unanswered question: closest to the current target difficulty, then the one covering
 * the least-mastered concepts, then a different type from the previous question, then original order.
 */
export function nextQuestion(s: Session): Question | undefined {
  const lastId = s.records.at(-1)?.questionId;
  const lastType = s.questions.find((q) => q.id === lastId)?.type;
  const target = difficultyRank(s.difficulty);
  return remainingQuestions(s)
    .map((q, index) => ({
      q,
      key: [Math.abs(difficultyRank(q.difficulty) - target), -conceptNeed(s, q), q.type === lastType ? 1 : 0, index],
    }))
    .sort((a, b) => {
      for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return a.key[i] - b.key[i];
      return 0;
    })[0]?.q;
}

/** Returns a new session with the answer recorded, concept mastery updated, and difficulty adapted. */
export function recordAnswer(
  s: Session,
  question: Question,
  answer: string,
  evaluation: Evaluation,
  source: SourceValue,
  fallbackReason?: string,
): Session {
  if (s.records.some((r) => r.questionId === question.id)) {
    throw new LearningError("invalid-input", `Question ${question.id} was already answered.`);
  }

  const observations = new Map<string, number>();
  for (const id of question.conceptIds) observations.set(id, evaluation.overall);
  for (const id of evaluation.missingConcepts) {
    if (s.lesson.concepts.some((c) => c.id === id)) {
      observations.set(id, Math.min(observations.get(id) ?? evaluation.overall, MISSED_CONCEPT_CAP, evaluation.overall));
    }
  }

  const mastery = { ...s.mastery };
  for (const [id, value] of observations) {
    const prev = mastery[id];
    mastery[id] = prev
      ? { score: Math.round(prev.score * (1 - MASTERY_SMOOTHING) + value * MASTERY_SMOOTHING), attempts: prev.attempts + 1 }
      : { score: value, attempts: 1 };
  }

  const ability = updateAbility(s.ability, evaluation.overall);
  return {
    ...s,
    records: [...s.records, { questionId: question.id, answer, evaluation, source, ...(fallbackReason && { fallbackReason }) }],
    ability,
    difficulty: adaptDifficulty(s.difficulty, ability),
    mastery,
  };
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

function trendOf(scores: number[]): TrendValue {
  if (scores.length < 2) return "insufficient-data";
  const half = Math.floor(scores.length / 2);
  const delta = mean(scores.slice(scores.length - half)) - mean(scores.slice(0, half));
  return delta >= TREND_DELTA ? "improving" : delta <= -TREND_DELTA ? "declining" : "steady";
}

export function summarize(s: Session): ProgressSummary {
  const scores = s.records.map((r) => r.evaluation.overall);
  const concepts: ConceptProgress[] = s.lesson.concepts.map((c) => ({
    conceptId: c.id,
    name: c.name,
    score: s.mastery[c.id]?.score ?? null,
    attempts: s.mastery[c.id]?.attempts ?? 0,
  }));
  return {
    answered: s.records.length,
    total: s.questions.length,
    complete: isComplete(s),
    averageScore: scores.length ? Math.round(mean(scores)) : null,
    ability: s.ability,
    difficulty: s.difficulty,
    trend: trendOf(scores),
    concepts,
    weakConcepts: concepts
      .filter((c): c is ConceptProgress & { score: number } => c.score !== null && c.score < WEAK_CONCEPT_BELOW)
      .sort((a, b) => a.score - b.score),
    misconceptions: [...new Set(s.records.flatMap((r) => r.evaluation.misconceptions))],
  };
}
