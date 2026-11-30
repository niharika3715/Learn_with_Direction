/** Chrome on-device limit documented by Firebase AI Logic hybrid inference (get-started, "Image in text out"). */
export const ON_DEVICE_TOKEN_LIMIT = 9216;
/** Share of the limit we plan to use; the token estimate below is only a heuristic. */
export const ON_DEVICE_SAFETY_FACTOR = 0.8;
/** Conservative: English averages ~4 chars/token, so 3 over-estimates. Not a real tokenizer; other languages vary. */
export const CHARS_PER_TOKEN = 3;

export const estimateTokens = (text: string): number => Math.ceil(text.length / CHARS_PER_TOKEN);

/** Tokens we are willing to spend on an on-device request (prompt + reply). */
export const onDeviceBudget = (): number => Math.floor(ON_DEVICE_TOKEN_LIMIT * ON_DEVICE_SAFETY_FACTOR);

/** Estimated prompt tokens plus the reply reserve, and whether that exceeds the on-device budget. */
export function onDeviceFit(texts: readonly string[], replyReserve: number): { estimated: number; fits: boolean } {
  const estimated = texts.reduce((sum, t) => sum + estimateTokens(t), 0) + replyReserve;
  return { estimated, fits: estimated <= onDeviceBudget() };
}
