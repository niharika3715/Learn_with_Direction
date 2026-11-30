import { LearningError } from "../../src/learning/errors";
import { isComplete, nextQuestion, recordAnswer, remainingQuestions, summarize } from "../../src/learning/session";
import type { Session } from "../../src/types/learning";
import { evaluation, q, sessionWith } from "./fixtures";

const answer = (s: Session, id: string, overall: number, over = {}) =>
  recordAnswer(s, s.questions.find((x) => x.id === id)!, "an answer", evaluation(overall, over), "on_device");

describe("nextQuestion", () => {
  it("starts with the question closest to medium, in original order on ties", () => {
    const s = sessionWith([q("q1", { difficulty: "hard" }), q("q2", { difficulty: "medium" }), q("q3", { difficulty: "easy" })]);
    expect(nextQuestion(s)?.id).toBe("q2");
  });

  it("moves to harder questions after strong answers", () => {
    const s0 = sessionWith([q("q1"), q("q2", { difficulty: "easy" }), q("q3", { difficulty: "hard" })]);
    const s1 = answer(s0, "q1", 100);
    expect(s1.difficulty).toBe("hard");
    expect(nextQuestion(s1)?.id).toBe("q3");
  });

  it("moves to easier questions after weak answers", () => {
    const s0 = sessionWith([q("q1"), q("q2", { difficulty: "easy" }), q("q3", { difficulty: "hard" })]);
    const s1 = answer(s0, "q1", 10);
    expect(s1.difficulty).toBe("easy");
    expect(nextQuestion(s1)?.id).toBe("q2");
  });

  it("prefers weak or unassessed concepts at equal difficulty", () => {
    const s0 = sessionWith([q("q1", { conceptIds: ["c1"] }), q("q2", { conceptIds: ["c1"] }), q("q3", { conceptIds: ["c2"] })]);
    const s1 = answer(s0, "q1", 60); // c1 assessed, c2 not
    expect(nextQuestion(s1)?.id).toBe("q3");
  });

  it("prefers a different question type than the last one on a full tie", () => {
    const s0 = sessionWith([
      q("q1", { type: "reasoning", conceptIds: ["c1"] }),
      q("q2", { type: "reasoning", conceptIds: ["c1"] }),
      q("q3", { type: "application", conceptIds: ["c1"] }),
    ]);
    const s1 = answer(s0, "q1", 60);
    expect(nextQuestion(s1)?.id).toBe("q3");
  });

  it("returns undefined when everything is answered", () => {
    const s = answer(sessionWith([q("q1")]), "q1", 70);
    expect(nextQuestion(s)).toBeUndefined();
    expect(isComplete(s)).toBe(true);
    expect(remainingQuestions(s)).toHaveLength(0);
  });
});

describe("recordAnswer", () => {
  it("is immutable and appends a record with source", () => {
    const s0 = sessionWith([q("q1")]);
    const s1 = recordAnswer(s0, s0.questions[0], "a", evaluation(70), "in_cloud");
    expect(s0.records).toHaveLength(0);
    expect(s1.records[0]).toMatchObject({ questionId: "q1", answer: "a", source: "in_cloud" });
  });

  it("rejects answering the same question twice", () => {
    const s = answer(sessionWith([q("q1")]), "q1", 70);
    expect(() => answer(s, "q1", 70)).toThrow(LearningError);
  });

  it("updates mastery with a moving average", () => {
    const s0 = sessionWith([q("q1"), q("q2")]);
    const s2 = answer(answer(s0, "q1", 100), "q2", 50);
    expect(s2.mastery.c1).toEqual({ score: 75, attempts: 2 });
  });

  it("caps mastery observations for missed concepts and ignores unknown ids", () => {
    const s = answer(sessionWith([q("q1", { conceptIds: ["c1"] })]), "q1", 90, { missingConcepts: ["c2", "ghost"] });
    expect(s.mastery.c1.score).toBe(90);
    expect(s.mastery.c2.score).toBe(40);
    expect(s.mastery).not.toHaveProperty("ghost");
  });

  it("a missed concept that the question tests is pulled down", () => {
    const s = answer(sessionWith([q("q1", { conceptIds: ["c1"] })]), "q1", 90, { missingConcepts: ["c1"] });
    expect(s.mastery.c1.score).toBe(40);
  });
});

describe("summarize", () => {
  it("reports an empty session", () => {
    const sum = summarize(sessionWith([q("q1"), q("q2")]));
    expect(sum).toMatchObject({ answered: 0, total: 2, complete: false, averageScore: null, trend: "insufficient-data" });
    expect(sum.concepts.every((c) => c.score === null)).toBe(true);
  });

  it("computes average, weak concepts (weakest first) and unique misconceptions", () => {
    let s = sessionWith([
      q("q1", { conceptIds: ["c1"] }),
      q("q2", { conceptIds: ["c2"] }),
      q("q3", { conceptIds: ["c1"] }),
    ]);
    s = answer(s, "q1", 50, { misconceptions: ["m1"] });
    s = answer(s, "q2", 20, { misconceptions: ["m1", "m2"] });
    const sum = summarize(s);
    expect(sum.averageScore).toBe(35);
    expect(sum.weakConcepts.map((c) => c.conceptId)).toEqual(["c2", "c1"]);
    expect(sum.misconceptions).toEqual(["m1", "m2"]);
    expect(sum.answered).toBe(2);
    expect(sum.complete).toBe(false);
  });

  it.each([
    [[40, 90], "improving"],
    [[90, 40], "declining"],
    [[70, 72], "steady"],
    [[30, 40, 90, 95], "improving"],
  ])("trend for %j is %s", (scores, trend) => {
    let s = sessionWith(scores.map((_, i) => q(`q${i + 1}`)));
    scores.forEach((sc, i) => (s = answer(s, `q${i + 1}`, sc)));
    expect(summarize(s).trend).toBe(trend);
  });
});
