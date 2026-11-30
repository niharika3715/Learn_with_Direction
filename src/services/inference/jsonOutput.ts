import type { InferenceSourceValue } from "../../types/inference";
import { InferenceError } from "./errors";

const FENCE = /^```(?:json)?\s*([\s\S]*?)\s*```$/i;

function parseJson(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch (first) {
    const fenced = FENCE.exec(trimmed);
    if (!fenced) throw first;
    return JSON.parse(fenced[1]);
  }
}

/**
 * Parses model output as JSON and runs the caller's validator. Any failure becomes an
 * InferenceError("invalid-json") that keeps the raw model output.
 */
export function parseModelJson<T>(raw: string, validate: (value: unknown) => T, source: InferenceSourceValue): T {
  let value: unknown;
  try {
    value = parseJson(raw);
  } catch (cause) {
    throw new InferenceError("invalid-json", "Model output is not valid JSON.", { cause, raw, source });
  }
  try {
    return validate(value);
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new InferenceError("invalid-json", `Model output failed validation: ${reason}`, { cause, raw, source });
  }
}
