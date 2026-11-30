import { ValidationError, validateEvaluation, validateQuestionSet } from "../../src/learning/validation";
import { rawEvaluation, rawQuestionSet } from "./fixtures";

const known = new Set(["c1", "c2"]);
const bad = (fn: () => unknown, re: RegExp) => {
  let err: unknown;
  try {
    fn();
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(ValidationError);
  expect((err as ValidationError).retryable).toBe(true);
  expect((err as Error).message).toMatch(re);
};

describe("validateQuestionSet", () => {
  it("accepts a valid set and assigns ids", () => {
    const { concepts, questions } = validateQuestionSet(rawQuestionSet());
    expect(concepts.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(questions.map((x) => x.id)).toEqual(["q1", "q2", "q3"]);
  });

  it("caps at 5 questions even if asked for more or the model returns more", () => {
    const set = rawQuestionSet();
    set.questions = Array.from({ length: 8 }, () => set.questions[0]);
    expect(validateQuestionSet(set, 99).questions).toHaveLength(5);
    expect(validateQuestionSet(set, 2).questions).toHaveLength(2);
  });

  it("normalises type and difficulty case, trims, and cuts over-long text", () => {
    const set = rawQuestionSet();
    set.questions[0] = { ...set.questions[0], type: " Reasoning ", difficulty: "HARD", prompt: `  ${"x".repeat(900)} ` };
    const [first] = validateQuestionSet(set).questions;
    expect(first).toMatchObject({ type: "reasoning", difficulty: "hard" });
    expect(first.prompt).toHaveLength(500);
  });

  it("drops unknown concept ids but rejects a question left with none", () => {
    const set = rawQuestionSet();
    set.questions[2].conceptIds = ["c1", "zzz"];
    expect(validateQuestionSet(set).questions[2].conceptIds).toEqual(["c1"]);
    set.questions[2].conceptIds = ["zzz"];
    bad(() => validateQuestionSet(set), /no known concept ids/);
  });

  it.each([
    ["not an object", "text", /expected an object/],
    ["no concepts", { ...rawQuestionSet(), concepts: [] }, /at least one concept/],
    ["no questions", { ...rawQuestionSet(), questions: [] }, /at least one question/],
    ["bad type", (() => { const s = rawQuestionSet(); s.questions[0].type = "trivia"; return s; })(), /expected one of understanding/],
    ["bad difficulty", (() => { const s = rawQuestionSet(); s.questions[0].difficulty = "extreme"; return s; })(), /difficulty/],
    ["empty prompt", (() => { const s = rawQuestionSet(); s.questions[0].prompt = "  "; return s; })(), /must not be empty/],
    ["no expected points", (() => { const s = rawQuestionSet(); s.questions[0].expectedPoints = []; return s; })(), /expected point/],
    ["duplicate concept ids", (() => { const s = rawQuestionSet(); s.concepts[1].id = "c1"; return s; })(), /duplicate concept id/],
    ["concepts not an array", { ...rawQuestionSet(), concepts: "x" }, /expected an array/],
  ])("rejects %s", (_name, value, re) => bad(() => validateQuestionSet(value), re));
});

describe("validateEvaluation", () => {
  it("accepts a valid evaluation", () => {
    const e = validateEvaluation(rawEvaluation({ missingConcepts: ["c2"], misconceptions: ["m"] }), known);
    expect(e.scores).toEqual({ correctness: 90, completeness: 80, reasoning: 70 });
    expect(e.missingConcepts).toEqual(["c2"]);
  });

  it("rounds scores, dedupes concepts, drops unknown ids", () => {
    const e = validateEvaluation(
      rawEvaluation({ scores: { correctness: 89.6, completeness: 0, reasoning: 100 }, missingConcepts: ["c1", "c1", "nope"] }),
      known,
    );
    expect(e.scores.correctness).toBe(90);
    expect(e.missingConcepts).toEqual(["c1"]);
  });

  it("does not accept overall or verdict from the model", () => {
    const e = validateEvaluation(rawEvaluation({ overall: 100, verdict: "correct" }), known);
    expect(e).not.toHaveProperty("overall");
    expect(e).not.toHaveProperty("verdict");
  });

  it.each([
    ["score above 100", { scores: { correctness: 101, completeness: 1, reasoning: 1 } }, /0 to 100/],
    ["negative score", { scores: { correctness: -1, completeness: 1, reasoning: 1 } }, /0 to 100/],
    ["string score", { scores: { correctness: "90", completeness: 1, reasoning: 1 } }, /0 to 100/],
    ["NaN score", { scores: { correctness: NaN, completeness: 1, reasoning: 1 } }, /0 to 100/],
    ["missing scores", { scores: undefined }, /expected an object/],
    ["empty feedback", { feedback: [] }, /at least one feedback/],
    ["blank explanation", { improvedExplanation: " " }, /must not be empty/],
    ["misconceptions not array", { misconceptions: "x" }, /expected an array/],
  ])("rejects %s", (_name, over, re) => bad(() => validateEvaluation(rawEvaluation(over), known), re));

  it("caps feedback at 4 and misconceptions at 5", () => {
    const many = Array.from({ length: 9 }, (_, i) => `item ${i}`);
    const e = validateEvaluation(rawEvaluation({ feedback: many, misconceptions: many }), known);
    expect(e.feedback).toHaveLength(4);
    expect(e.misconceptions).toHaveLength(5);
  });
});
