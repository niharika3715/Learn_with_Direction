import { createLearningEngine } from "../../src/learning/engine";
import { LearningError } from "../../src/learning/errors";
import { buildVideoNotes } from "../../src/learning/notes";
import { ValidationError, validateVideoLesson } from "../../src/learning/validation";
import { buildVideoLessonPrompt, VIDEO_LESSON_SCHEMA } from "../../src/prompts";
import { fakeGenerator, rawEvaluation, rawVideoLesson, VIDEO_URL } from "./fixtures";

const bad = (fn: () => unknown, re: RegExp) => {
  let err: unknown;
  try {
    fn();
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(ValidationError);
  expect((err as Error).message).toMatch(re);
};

describe("validateVideoLesson (structured learning notes)", () => {
  it("accepts a valid analysis: title, concepts with explanations, details, questions with ids", () => {
    const v = validateVideoLesson(rawVideoLesson());
    expect(v.title).toBe("How the Calvin cycle works");
    expect(v.concepts[0]).toMatchObject({ id: "c1", name: "Light reactions", explanation: expect.stringContaining("water is split") });
    expect(v.details).toHaveLength(2);
    expect(v.questions.map((q) => q.id)).toEqual(["q1", "q2", "q3"]);
  });

  it("caps questions at 5 and details at 8, and cuts over-long fields", () => {
    const raw = rawVideoLesson();
    raw.questions = Array.from({ length: 9 }, () => raw.questions[0]);
    raw.details = Array.from({ length: 12 }, (_, i) => `detail ${i} ${"x".repeat(400)}`);
    raw.concepts[0].explanation = "e".repeat(900);
    const v = validateVideoLesson(raw, 99);
    expect(v.questions).toHaveLength(5);
    expect(v.details).toHaveLength(8);
    expect(v.details[0].length).toBe(200);
    expect(v.concepts[0].explanation).toHaveLength(400);
  });

  it.each([
    ["no title", (r: any) => delete r.title, /\$\.title/],
    ["blank title", (r: any) => (r.title = "  "), /must not be empty/],
    ["no details", (r: any) => delete r.details, /\$\.details/],
    ["empty details", (r: any) => (r.details = []), /at least one important detail/],
    ["concept without explanation", (r: any) => delete r.concepts[0].explanation, /explanation/],
    ["no concepts", (r: any) => (r.concepts = []), /at least one concept/],
    ["no questions", (r: any) => (r.questions = []), /at least one question/],
    ["question with unknown concepts only", (r: any) => (r.questions[0].conceptIds = ["zzz"]), /no known concept ids/],
    ["bad question type", (r: any) => (r.questions[0].type = "trivia"), /expected one of understanding/],
    ["not an object", (_r: any) => undefined, /\$/],
  ])("rejects %s with a retryable ValidationError", (name, mutate, re) => {
    const raw: any = rawVideoLesson();
    const value = name === "not an object" ? "nope" : (mutate(raw), raw);
    bad(() => validateVideoLesson(value), re);
    try {
      validateVideoLesson(value);
    } catch (e) {
      expect((e as ValidationError).retryable).toBe(true);
    }
  });
});

describe("video analysis request", () => {
  const spec = buildVideoLessonPrompt({ maxQuestions: 4 });

  it("asks for notes (concepts, explanations, details) and up to the requested number of reasoning questions", () => {
    expect(spec.prompt).toContain("up to 4 questions");
    for (const word of ["concepts", "explanation", "details", "understanding", "application", "reasoning"]) expect(spec.prompt).toContain(word);
    expect(spec.system).toMatch(/audio and its visuals/);
    expect(spec.system).toMatch(/Use only what the video actually says or shows/);
  });

  it("uses a schema with the notes fields as required", () => {
    expect(spec.schema).toBe(VIDEO_LESSON_SCHEMA);
    expect(VIDEO_LESSON_SCHEMA).toMatchObject({ required: ["title", "concepts", "details", "questions"] });
    expect(JSON.stringify(VIDEO_LESSON_SCHEMA)).toContain('"explanation"');
  });

  it("never puts the URL or a transcript in the text prompt; the video travels as media", () => {
    expect(spec.prompt + spec.system).not.toMatch(/youtube|youtu\.be|http/i);
  });
});

describe("engine: video session", () => {
  const prepare = async (responses: unknown[] = [rawVideoLesson()], input: any = { videoUrl: VIDEO_URL }) => {
    const gen = fakeGenerator(responses, "in_cloud");
    const result = await createLearningEngine(gen.generate).prepareSession(input);
    return { gen, ...result };
  };

  it("sends the canonical URL as media on exactly one request and builds notes from the analysis", async () => {
    const { gen, session, source } = await prepare(undefined, { videoUrl: "https://youtu.be/9hE5-98ZeCg?t=30&si=abc" });
    expect(gen.requests).toHaveLength(1);
    expect(gen.requests[0].media).toEqual({ type: "youtube", url: VIDEO_URL });
    expect(source).toBe("in_cloud");
    expect(session.lesson.video).toEqual({ url: VIDEO_URL, videoId: "9hE5-98ZeCg" });
    expect(session.lesson.title).toBe("How the Calvin cycle works");
    expect(session.lesson.details).toHaveLength(2);
    expect(session.lesson.content).toBe(buildVideoNotes(session.lesson.title, session.lesson.concepts, session.lesson.details!));
    expect(session.lesson.content).toContain("Calvin cycle: Sugar from CO2. ATP and NADPH power");
    expect(session.lesson.truncated).toBe(false);
    expect(session.questions).toHaveLength(3);
  });

  it("prefers the learner's title over the model's", async () => {
    const { session } = await prepare(undefined, { videoUrl: VIDEO_URL, title: "  My title  " });
    expect(session.lesson.title).toBe("My title");
  });

  it.each([
    ["empty", ""],
    ["not a URL", "how vaccines work"],
    ["other site", "https://vimeo.com/123456"],
    ["playlist", "https://www.youtube.com/playlist?list=PLabcdefghijk"],
    ["javascript URL", "javascript:alert(1)"],
  ])("rejects %s before any model call", async (_n, videoUrl) => {
    const gen = fakeGenerator([rawVideoLesson()]);
    const err = await createLearningEngine(gen.generate).prepareSession({ videoUrl }).catch((e) => e);
    expect(err).toBeInstanceOf(LearningError);
    expect(err.kind).toBe("invalid-input");
    expect(gen.requests).toHaveLength(0);
  });

  it("retries once if the analysis comes back malformed, then surfaces the failure (video analysed at most twice)", async () => {
    const ok = await prepare([{ title: "x" }, rawVideoLesson()]);
    expect(ok.gen.requests).toHaveLength(2);
    expect(ok.session.questions).toHaveLength(3);

    const gen = fakeGenerator([{ title: "x" }]);
    const err = await createLearningEngine(gen.generate).prepareSession({ videoUrl: VIDEO_URL }).catch((e) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(gen.requests).toHaveLength(2);
  });

  it("does not retry non-retryable errors (e.g. an inaccessible video)", async () => {
    const gen = fakeGenerator([Object.assign(new Error("video unavailable"), { retryable: false })]);
    await expect(createLearningEngine(gen.generate).prepareSession({ videoUrl: VIDEO_URL })).rejects.toThrow("video unavailable");
    expect(gen.requests).toHaveLength(1);
  });

  it("carries the source and any fallback reason from the inference layer", async () => {
    const generate = (async (req: any) => ({ data: req.validate(rawVideoLesson()), source: "unknown", fallbackReason: "because" })) as never;
    const r = await createLearningEngine(generate).prepareSession({ videoUrl: VIDEO_URL });
    expect(r.source).toBe("unknown");
    expect(r.fallbackReason).toBe("because");
  });
});

describe("engine: the video is analysed once per learning session", () => {
  it("full session: 1 media request, then text-only grading against the notes, with adaptive ordering and a summary", async () => {
    const requests: any[] = [];
    const generate = (async (req: any) => {
      requests.push(req);
      const data = req.media ? rawVideoLesson() : rawEvaluation({ scores: { correctness: 100, completeness: 100, reasoning: 100 } });
      return { data: req.validate(data), source: req.media ? "in_cloud" : "on_device" };
    }) as never;
    const engine = createLearningEngine(generate);

    let { session } = await engine.prepareSession({ videoUrl: VIDEO_URL });
    const difficulties: string[] = [];
    for (let q = engine.nextQuestion(session); q; q = engine.nextQuestion(session)) {
      difficulties.push(q.difficulty);
      session = (await engine.evaluateAnswer(session, q.id, "a thoughtful answer")).session;
    }

    expect(requests.filter((r) => r.media)).toHaveLength(1); // the video is sent once
    expect(requests).toHaveLength(1 + 3);
    expect(requests.slice(1).every((r) => r.media === undefined)).toBe(true);
    // grading is against the notes generated from the analysis
    const evalPrompt = requests[1].prompt as string;
    expect(evalPrompt).toContain("Video: How the Calvin cycle works");
    expect(evalPrompt).toContain("Important details:");
    expect(evalPrompt).toContain("Oxygen is released when water is split.");
    expect(evalPrompt + requests[1].system).not.toMatch(/youtube|http/i);
    // adaptive: strong answers move difficulty up
    expect(difficulties[0]).toBe("medium");
    expect(difficulties[1]).toBe("hard");
    expect(session.records.map((r) => r.source)).toEqual(["on_device", "on_device", "on_device"]);
  });

  it("answer grading rejects empty answers without any request", async () => {
    const gen = fakeGenerator([rawVideoLesson()], "in_cloud");
    const engine = createLearningEngine(gen.generate);
    const { session } = await engine.prepareSession({ videoUrl: VIDEO_URL });
    await expect(engine.evaluateAnswer(session, "q1", "   ")).rejects.toMatchObject({ kind: "invalid-input" });
    expect(gen.requests).toHaveLength(1);
  });

  it("a failing evaluation never re-sends the video", async () => {
    const requests: any[] = [];
    let n = 0;
    const generate = (async (req: any) => {
      requests.push(req);
      if (!req.media && n++ < 2) throw Object.assign(new Error("boom"), { retryable: true });
      return { data: req.validate(req.media ? rawVideoLesson() : rawEvaluation()), source: "on_device" };
    }) as never;
    const engine = createLearningEngine(generate);
    const { session } = await engine.prepareSession({ videoUrl: VIDEO_URL });
    await expect(engine.evaluateAnswer(session, "q1", "answer")).rejects.toThrow("boom");
    await engine.evaluateAnswer(session, "q1", "answer");
    expect(requests.filter((r) => r.media)).toHaveLength(1);
  });
});
