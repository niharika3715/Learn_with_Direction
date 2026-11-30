import { adaptDifficulty, INITIAL_ABILITY, targetDifficulty, updateAbility } from "../../src/learning/difficulty";
import { finalizeEvaluation, overallScore, verdictFor } from "../../src/learning/scoring";
import { rawEvaluation } from "./fixtures";
import { validateEvaluation } from "../../src/learning/validation";

describe("scoring", () => {
  it("weights correctness 50%, completeness 25%, reasoning 25%", () => {
    expect(overallScore({ correctness: 100, completeness: 0, reasoning: 0 })).toBe(50);
    expect(overallScore({ correctness: 0, completeness: 100, reasoning: 100 })).toBe(50);
    expect(overallScore({ correctness: 90, completeness: 80, reasoning: 70 })).toBe(83);
  });

  it.each([
    [100, "correct"],
    [80, "correct"],
    [79, "partially_correct"],
    [40, "partially_correct"],
    [39, "incorrect"],
    [0, "incorrect"],
  ])("verdict for correctness %i is %s", (c, v) => expect(verdictFor(c)).toBe(v));

  it("derives overall and verdict in code", () => {
    const e = finalizeEvaluation(validateEvaluation(rawEvaluation(), new Set()));
    expect(e).toMatchObject({ overall: 83, verdict: "correct" });
  });
});

describe("difficulty adaptation", () => {
  it("starts at medium", () => {
    expect(targetDifficulty(INITIAL_ABILITY)).toBe("medium");
  });

  it.each([
    [0, "easy"],
    [44, "easy"],
    [45, "medium"],
    [74, "medium"],
    [75, "hard"],
    [100, "hard"],
  ])("ability %i targets %s", (a, d) => expect(targetDifficulty(a)).toBe(d));

  it("moves ability halfway toward the latest score", () => {
    expect(updateAbility(60, 100)).toBe(80);
    expect(updateAbility(60, 0)).toBe(30);
  });

  it("moves at most one level per step", () => {
    expect(adaptDifficulty("easy", 100)).toBe("medium");
    expect(adaptDifficulty("medium", 100)).toBe("hard");
    expect(adaptDifficulty("hard", 0)).toBe("medium");
    expect(adaptDifficulty("medium", 0)).toBe("easy");
  });

  it("holds when already at target or at the ends", () => {
    expect(adaptDifficulty("medium", 60)).toBe("medium");
    expect(adaptDifficulty("hard", 100)).toBe("hard");
    expect(adaptDifficulty("easy", 0)).toBe("easy");
  });
});
