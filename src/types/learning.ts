// Shared learning types. Pure TypeScript: no Firebase or React imports.

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const QUESTION_TYPES = ["understanding", "application", "reasoning"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export type Verdict = "correct" | "partially_correct" | "incorrect";
export type TrendValue = "improving" | "steady" | "declining" | "insufficient-data";

export interface TextLessonInput {
  title?: string;
  content: string;
}

/** A single YouTube video, analysed once by the cloud model. Any accepted YouTube URL form is fine. */
export interface VideoLessonInput {
  title?: string;
  videoUrl: string;
}

export type LessonInput = TextLessonInput | VideoLessonInput;

export interface Concept {
  id: string;
  name: string;
  summary: string;
  /** Video lessons only: a short explanation as taught in the video. */
  explanation?: string;
}

export interface LessonVideo {
  /** Canonical https://www.youtube.com/watch?v=<id>. */
  url: string;
  videoId: string;
}

export interface Lesson {
  title: string;
  /**
   * Grounding text for grading. Text lessons: the pasted material (or the excerpt that fit the token budget).
   * Video lessons: notes built from the one-time video analysis; the video is never sent again.
   */
  content: string;
  originalLength: number;
  truncated: boolean;
  concepts: Concept[];
  /** Video lessons only: important details from the video. */
  details?: string[];
  /** Present for video lessons. */
  video?: LessonVideo;
}

export interface Question {
  id: string;
  type: QuestionType;
  difficulty: Difficulty;
  conceptIds: string[];
  prompt: string;
  /** Key ideas a good answer contains (grading rubric). */
  expectedPoints: string[];
}

export interface Scores {
  /** All 0-100 integers. */
  correctness: number;
  completeness: number;
  reasoning: number;
}

/** What the model returns for an answer (validated). */
export interface RawEvaluation {
  scores: Scores;
  /** Concept ids the answer failed to demonstrate (unknown ids are dropped during validation). */
  missingConcepts: string[];
  misconceptions: string[];
  /** 1-4 actionable steps. */
  feedback: string[];
  improvedExplanation: string;
}

export interface Evaluation extends RawEvaluation {
  /** Weighted score, derived in code (not by the model). */
  overall: number;
  verdict: Verdict;
}

/** Where the answer was produced; "unknown" when the inference layer reported nothing. */
export type SourceValue = "on_device" | "in_cloud" | "unknown";

export interface AnswerRecord {
  questionId: string;
  answer: string;
  evaluation: Evaluation;
  source: SourceValue;
  /** Why an on-device request was answered in the cloud instead, when the inference layer moved it. */
  fallbackReason?: string;
}

export interface ConceptMastery {
  /** 0-100, exponential moving average of observations. */
  score: number;
  attempts: number;
}

export interface Session {
  lesson: Lesson;
  questions: Question[];
  records: AnswerRecord[];
  /** 0-100 moving estimate of the learner's level; drives difficulty. */
  ability: number;
  difficulty: Difficulty;
  mastery: Record<string, ConceptMastery>;
}

export interface ConceptProgress {
  conceptId: string;
  name: string;
  score: number | null; // null = not yet assessed
  attempts: number;
}

export interface ProgressSummary {
  answered: number;
  total: number;
  complete: boolean;
  averageScore: number | null;
  ability: number;
  difficulty: Difficulty;
  trend: TrendValue;
  concepts: ConceptProgress[];
  /** Assessed concepts below the weak threshold, weakest first. */
  weakConcepts: ConceptProgress[];
  /** Unique misconceptions reported across answers. */
  misconceptions: string[];
}

/** Plain JSON-schema-like object; the service layer adapts it to the SDK's schema type. */
export type JsonSchemaLike = Record<string, unknown>;

export interface PromptSpec {
  system: string;
  prompt: string;
  schema: JsonSchemaLike;
}

/** Provider-neutral media attached to a request. Only the video-analysis step sets it; answer grading never does. */
export interface MediaInput {
  type: "youtube";
  url: string;
}

export interface GenerateRequest<T> extends PromptSpec {
  /** Requests with media can only run in the cloud. The generator maps this to the provider's format. */
  media?: MediaInput;
  /** Must throw on invalid data. The generator is responsible for calling it. */
  validate: (value: unknown) => T;
}

export interface GenerateResult<T> {
  data: T;
  source: SourceValue;
  fallbackReason?: string;
}

/** The only AI dependency of the learning engine. Implemented over Firebase in src/services. */
export type StructuredGenerator = <T>(request: GenerateRequest<T>) => Promise<GenerateResult<T>>;
