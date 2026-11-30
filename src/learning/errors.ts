export type LearningErrorKind = "invalid-input" | "content-budget";

/** Caller mistakes and budget problems. AI/inference failures propagate unchanged. */
export class LearningError extends Error {
  readonly kind: LearningErrorKind;

  constructor(kind: LearningErrorKind, message: string) {
    super(message);
    this.name = "LearningError";
    this.kind = kind;
  }
}
