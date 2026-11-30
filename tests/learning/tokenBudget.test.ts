import {
  availableContentTokens,
  estimateTokens,
  fitText,
  ON_DEVICE_TOKEN_LIMIT,
  QUESTION_OUTPUT_RESERVE,
} from "../../src/learning/tokenBudget";
import { LearningError } from "../../src/learning/errors";
import { buildEvaluationPrompt, buildQuestionPrompt } from "../../src/prompts";
import { q } from "./fixtures";

describe("fitText", () => {
  it("returns short text unchanged", () => {
    expect(fitText("hello", 100)).toEqual({ text: "hello", truncated: false });
  });

  it("cuts at a paragraph boundary when one is in the back half", () => {
    const text = `${"a".repeat(60)}\n\n${"b".repeat(200)}`;
    const r = fitText(text, 30); // 90 chars
    expect(r.truncated).toBe(true);
    expect(r.text).toBe("a".repeat(60));
  });

  it("falls back to a sentence boundary, then a hard cut", () => {
    expect(fitText(`${"a".repeat(70)}. ${"b".repeat(200)}`, 30).text.endsWith(".")).toBe(true);
    expect(fitText("c".repeat(500), 30).text).toHaveLength(90);
  });

  it("never exceeds the budget", () => {
    const r = fitText("word ".repeat(5000), 500);
    expect(estimateTokens(r.text)).toBeLessThanOrEqual(500);
  });
});

describe("availableContentTokens", () => {
  it("subtracts fixed text and the reply reserve from 80% of the limit", () => {
    const fixed = "x".repeat(300); // 100 tokens
    expect(availableContentTokens([fixed], 2000)).toBe(Math.floor(ON_DEVICE_TOKEN_LIMIT * 0.8) - 100 - 2000);
  });

  it("throws content-budget when overhead leaves too little", () => {
    expect(() => availableContentTokens(["x".repeat(30000)], 2000)).toThrow(LearningError);
  });
});

describe("end-to-end prompt sizing", () => {
  it("a huge lesson fits the on-device limit once fitted", () => {
    const base = buildQuestionPrompt({ title: "T", content: "", maxQuestions: 5 });
    const room = availableContentTokens([base.system, base.prompt], QUESTION_OUTPUT_RESERVE);
    const { text } = fitText("lorem ipsum dolor. ".repeat(20000), room);
    const full = buildQuestionPrompt({ title: "T", content: text, maxQuestions: 5 });
    expect(estimateTokens(full.system + full.prompt) + QUESTION_OUTPUT_RESERVE).toBeLessThanOrEqual(ON_DEVICE_TOKEN_LIMIT);
  });

  it("the worst-case evaluation prompt (max answer, 6 concepts) still leaves content room", () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, name: "n".repeat(120), summary: "s".repeat(400) }));
    const question = q("q1", { prompt: "p".repeat(500), expectedPoints: Array(4).fill("e".repeat(300)) });
    const spec = buildEvaluationPrompt({ content: "", concepts: six, question, answer: "a".repeat(2000) });
    expect(() => availableContentTokens([spec.system, spec.prompt], 1500)).not.toThrow();
  });
});
