import { CHARS_PER_TOKEN, estimateTokens, onDeviceBudget } from "../utils/tokens";
import { LearningError } from "./errors";

export { ON_DEVICE_TOKEN_LIMIT, estimateTokens } from "../utils/tokens";

const MIN_CONTENT_TOKENS = 300;

/** Tokens reserved for the model's reply (input and output are assumed to share the window; unverified). */
export const QUESTION_OUTPUT_RESERVE = 2000;
export const EVALUATION_OUTPUT_RESERVE = 1500;

/** Tokens left for variable content after the fixed prompt text and the reply reserve. */
export function availableContentTokens(fixedTexts: readonly string[], outputReserve: number): number {
  const used = fixedTexts.reduce((sum, t) => sum + estimateTokens(t), 0);
  const available = onDeviceBudget() - used - outputReserve;
  if (available < MIN_CONTENT_TOKENS) {
    throw new LearningError("content-budget", "Prompt overhead leaves too little room for lesson content.");
  }
  return available;
}

/** Cuts `text` to roughly `maxTokens`, preferring paragraph then sentence boundaries. */
export function fitText(text: string, maxTokens: number): { text: string; truncated: boolean } {
  const maxChars = maxTokens * CHARS_PER_TOKEN;
  if (text.length <= maxChars) return { text, truncated: false };
  const head = text.slice(0, maxChars);
  const floor = maxChars * 0.5;
  const para = head.lastIndexOf("\n\n");
  const sentence = Math.max(head.lastIndexOf(". "), head.lastIndexOf(".\n"));
  const cut = para > floor ? para : sentence > floor ? sentence + 1 : maxChars;
  return { text: head.slice(0, cut).trimEnd(), truncated: true };
}
