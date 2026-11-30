import { buildEvaluationPrompt, buildQuestionPrompt, buildVideoLessonPrompt } from "../prompts";
import { parseYouTubeUrl } from "../utils/youtube";
import type {
  Evaluation,
  LessonInput,
  VideoLessonInput,
  Session,
  SourceValue,
  StructuredGenerator,
} from "../types/learning";
import { LearningError } from "./errors";
import { buildVideoNotes } from "./notes";
import { finalizeEvaluation } from "./scoring";
import { createSession, nextQuestion, recordAnswer } from "./session";
import {
  availableContentTokens,
  EVALUATION_OUTPUT_RESERVE,
  fitText,
  QUESTION_OUTPUT_RESERVE,
} from "./tokenBudget";
import { MAX_QUESTIONS, validateEvaluation, validateQuestionSet, validateVideoLesson } from "./validation";

export const MIN_CONTENT_CHARS = 100;
export const MAX_ANSWER_CHARS = 2000;
const MAX_ATTEMPTS = 2;

export interface PrepareOptions {
  /** 1-5; defaults to 5. */
  maxQuestions?: number;
}

export interface PrepareResult {
  session: Session;
  source: SourceValue;
  fallbackReason?: string;
}

export interface EvaluateResult {
  session: Session;
  evaluation: Evaluation;
  source: SourceValue;
  fallbackReason?: string;
}

const isRetryable = (e: unknown): boolean =>
  typeof e === "object" && e !== null && (e as { retryable?: unknown }).retryable === true;

/** One retry for retryable failures (invalid model output, rate limits, network). Everything else propagates. */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (attempt >= MAX_ATTEMPTS || !isRetryable(e)) throw e;
    }
  }
}

/**
 * Learning engine over an injected structured-output generator. Each call is a single stateless
 * model request sized for the on-device token limit; all session state lives in the returned Session.
 */
export function createLearningEngine(generate: StructuredGenerator) {
  const clampQuestions = (n: number | undefined) => Math.min(Math.max(1, Math.floor(n ?? MAX_QUESTIONS)), MAX_QUESTIONS);

  /**
   * The ONE request that carries the video. It returns notes and questions; every later request is text-only
   * and is graded against those notes, so the video is analysed once per session (plus one retry only if that
   * request fails with a retryable error).
   */
  async function prepareVideoSession(input: VideoLessonInput, options: PrepareOptions): Promise<PrepareResult> {
    const parsed = parseYouTubeUrl(input.videoUrl);
    if (!parsed.ok) throw new LearningError("invalid-input", parsed.message);
    const maxQuestions = clampQuestions(options.maxQuestions);
    const spec = buildVideoLessonPrompt({ maxQuestions });

    const { data, source, fallbackReason } = await withRetry(() =>
      generate({
        ...spec,
        media: { type: "youtube", url: parsed.video.url },
        validate: (v) => validateVideoLesson(v, maxQuestions),
      }),
    );
    const title = input.title?.trim() || data.title;
    const content = buildVideoNotes(title, data.concepts, data.details);
    const lesson = {
      title,
      content,
      originalLength: content.length,
      truncated: false,
      concepts: data.concepts,
      details: data.details,
      video: parsed.video,
    };
    return { session: createSession(lesson, data.questions), source, fallbackReason };
  }

  async function prepareSession(input: LessonInput, options: PrepareOptions = {}): Promise<PrepareResult> {
    if ("videoUrl" in input) return prepareVideoSession(input, options);
    const content = input.content?.trim() ?? "";
    if (content.length < MIN_CONTENT_CHARS) {
      throw new LearningError("invalid-input", `Content must be at least ${MIN_CONTENT_CHARS} characters.`);
    }
    const title = input.title?.trim() || "Untitled lesson";
    const maxQuestions = clampQuestions(options.maxQuestions);

    const overhead = buildQuestionPrompt({ title, content: "", maxQuestions });
    // The schema is sent with every request, so it counts as fixed overhead.
    const fitted = fitText(
      content,
      availableContentTokens([overhead.system, overhead.prompt, JSON.stringify(overhead.schema)], QUESTION_OUTPUT_RESERVE),
    );
    const spec = buildQuestionPrompt({ title, content: fitted.text, maxQuestions });

    const { data, source, fallbackReason } = await withRetry(() =>
      generate({ ...spec, validate: (v) => validateQuestionSet(v, maxQuestions) }),
    );
    const lesson = {
      title,
      content: fitted.text,
      originalLength: content.length,
      truncated: fitted.truncated,
      concepts: data.concepts,
    };
    return { session: createSession(lesson, data.questions), source, fallbackReason };
  }

  async function evaluateAnswer(session: Session, questionId: string, answer: string): Promise<EvaluateResult> {
    const question = session.questions.find((q) => q.id === questionId);
    if (!question) throw new LearningError("invalid-input", `Unknown question ${questionId}.`);
    if (session.records.some((r) => r.questionId === questionId)) {
      throw new LearningError("invalid-input", `Question ${questionId} was already answered.`);
    }
    const trimmed = answer.trim();
    if (!trimmed) throw new LearningError("invalid-input", "Answer must not be empty.");
    if (trimmed.length > MAX_ANSWER_CHARS) {
      throw new LearningError("invalid-input", `Answer must be at most ${MAX_ANSWER_CHARS} characters.`);
    }

    const concepts = session.lesson.concepts;
    const overhead = buildEvaluationPrompt({ content: "", concepts, question, answer: trimmed });
    const fitted = fitText(
      session.lesson.content,
      availableContentTokens([overhead.system, overhead.prompt, JSON.stringify(overhead.schema)], EVALUATION_OUTPUT_RESERVE),
    );
    const spec = buildEvaluationPrompt({ content: fitted.text, concepts, question, answer: trimmed });
    const known = new Set(concepts.map((c) => c.id));

    const { data, source, fallbackReason } = await withRetry(() =>
      generate({ ...spec, validate: (v) => validateEvaluation(v, known) }),
    );
    const evaluation = finalizeEvaluation(data);
    return {
      session: recordAnswer(session, question, trimmed, evaluation, source, fallbackReason),
      evaluation,
      source,
      fallbackReason,
    };
  }

  return { prepareSession, evaluateAnswer, nextQuestion };
}

export type LearningEngine = ReturnType<typeof createLearningEngine>;
