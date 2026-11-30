import { fireEvent, screen, within } from "@testing-library/react";
import { InferenceError } from "../../src/services/inference/errors";
import { SAMPLE_TITLE } from "../../src/utils/sampleContent";
import { rawEvaluation, rawQuestionSet } from "../learning/fixtures";
import { deferred, setup } from "./harness";

type User = ReturnType<typeof setup>["user"];

async function startWithSample(user: User) {
  await user.click(screen.getByRole("button", { name: "Pasted text" }));
  await user.click(screen.getByRole("button", { name: "Use sample text" }));
  await user.click(screen.getByRole("button", { name: "Start learning" }));
}

async function answer(user: User, text: string) {
  await user.type(screen.getByLabelText("Your answer"), text);
  await user.click(screen.getByRole("button", { name: /submit answer|retry evaluation/i }));
}

beforeEach(() => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("landing", () => {
  it("shows the value proposition and blocks empty or too-short input", async () => {
    const { user } = setup();
    expect(screen.getByRole("heading", { level: 1, name: "Learn with Direction" })).toBeInTheDocument();
    expect(screen.getByText(/up to five questions that test your reasoning/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pasted text" })); // YouTube is the default input
    const start = screen.getByRole("button", { name: "Start learning" });
    expect(start).toBeDisabled();
    expect(screen.getByText(/Paste at least 100 characters/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Study material"), "short");
    expect(start).toBeDisabled();
    expect(screen.getByText(/Add 95 more characters/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Pasted text" }));

    await user.click(screen.getByRole("button", { name: "Use sample text" }));
    expect(start).toBeEnabled();
    expect(screen.getByLabelText(/Topic/)).toHaveValue(SAMPLE_TITLE);
  });

  it("warns when Firebase config is missing", () => {
    setup({}, undefined, ["VITE_FIREBASE_API_KEY"]);
    expect(screen.getByRole("alert")).toHaveTextContent("VITE_FIREBASE_API_KEY");
  });
});

describe("complete learning journey", () => {
  it("prepare -> overview -> answer -> evaluate -> feedback -> next ... -> summary -> new session", async () => {
    const gate = deferred();
    let gated = false;
    const { user, calls } = setup({
      evaluation: (_a, i) =>
        rawEvaluation(i === 0 ? { scores: { correctness: 100, completeness: 90, reasoning: 80 }, missingConcepts: ["c2"], misconceptions: ["Thinks CO2 makes oxygen"], feedback: ["Name the source of oxygen."] } : {}),
      evaluationGate: () => (gated ? undefined : ((gated = true), gate.promise)),
    });

    await startWithSample(user);

    // Overview: concepts, questions, source badge
    expect(await screen.findByRole("heading", { name: SAMPLE_TITLE })).toBeInTheDocument();
    expect(screen.getByText("Prepared: On-device")).toBeInTheDocument();
    expect(screen.getByText(/2 key concepts and 3 questions ready/)).toBeInTheDocument();
    const questionList = screen.getByRole("heading", { name: "Your questions" }).closest("section")!;
    expect(within(questionList).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getAllByText("Light reactions").length).toBeGreaterThan(0);

    // Question 1 (medium first: adaptive start)
    await user.click(screen.getByRole("button", { name: "Start answering" }));
    expect(screen.getByRole("heading", { name: "Question 1 of 3" })).toBeInTheDocument();
    expect(screen.getByText("What if CO2 were absent?")).toBeInTheDocument();

    // Evaluating is distinct from moving on
    await answer(user, "No sugar would form.");
    expect(await screen.findByRole("status")).toHaveTextContent("Evaluating your answer");
    expect(screen.getByLabelText("Your answer")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /next question/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /submit answer/i })).not.toBeInTheDocument();
    gate.resolve();

    // Feedback
    expect(await screen.findByRole("heading", { name: "Feedback" })).toBeInTheDocument();
    expect(screen.getByText("Correct")).toBeInTheDocument();
    expect(screen.getByText("Evaluated: On-device")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Correctness" })).toHaveAttribute("aria-valuenow", "100");
    expect(screen.getByRole("progressbar", { name: "Completeness" })).toHaveAttribute("aria-valuenow", "90");
    expect(screen.getByRole("progressbar", { name: "Reasoning" })).toHaveAttribute("aria-valuenow", "80");
    expect(within(screen.getByRole("heading", { name: "Missing concepts" }).closest("section")!).getByText("Calvin cycle")).toBeInTheDocument();
    expect(screen.getByText("Thinks CO2 makes oxygen")).toBeInTheDocument();
    expect(screen.getByText("Name the source of oxygen.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Model answer" })).toBeInTheDocument();
    expect(screen.getByText(/Water is split in the light reactions/)).toBeInTheDocument();

    // Next -> adaptive: strong answer, so the hard question comes next
    await user.click(screen.getByRole("button", { name: "Next question" }));
    expect(screen.getByRole("heading", { name: "Question 2 of 3" })).toBeInTheDocument();
    expect(screen.getByText("Why can't the Calvin cycle run in the dark for long?")).toBeInTheDocument();
    await answer(user, "It needs ATP from light.");
    await user.click(await screen.findByRole("button", { name: "Next question" }));
    expect(screen.getByRole("heading", { name: "Question 3 of 3" })).toBeInTheDocument();
    await answer(user, "Water is split.");
    await user.click(await screen.findByRole("button", { name: "See summary" }));

    // Summary
    expect(screen.getByRole("heading", { name: "Session complete" })).toBeInTheDocument();
    expect(screen.getByText(/\/100 average/)).toBeInTheDocument();
    expect(screen.getByText(/3 of 3 answered/)).toBeInTheDocument();
    const mastery = screen.getByRole("heading", { name: "Concept mastery" }).closest("section")!;
    expect(within(mastery).getByRole("progressbar", { name: "Light reactions" })).toBeInTheDocument();
    expect(within(mastery).getByRole("progressbar", { name: "Calvin cycle" })).toBeInTheDocument();
    expect(screen.getByText("Misconceptions to fix")).toBeInTheDocument();
    expect(screen.getByText(/Evaluated:/)).toHaveTextContent("×3");
    expect(calls).toMatchObject({ questions: 1, evaluation: 3, video: 0 });

    // Another session starts clean
    await user.click(screen.getByRole("button", { name: "Start a new session" }));
    expect(screen.getByRole("heading", { level: 1, name: "Learn with Direction" })).toBeInTheDocument();
    // A new session starts on the primary input (YouTube) with an empty form, and the text form is empty too.
    expect(screen.getByLabelText("YouTube link")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Pasted text" }));
    expect(screen.getByLabelText("Study material")).toHaveValue("");
  });

  it("never shows more than five questions", async () => {
    const set = rawQuestionSet();
    set.questions = Array.from({ length: 8 }, (_, i) => ({ ...set.questions[0], prompt: `Question number ${i + 1}?` }));
    const { user } = setup({ questions: () => set });
    await startWithSample(user);
    const list = (await screen.findByRole("heading", { name: "Your questions" })).closest("section")!;
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
    expect(screen.queryByText("Question number 6?")).not.toBeInTheDocument();
    expect(screen.getByText(/5 questions ready/)).toBeInTheDocument();
  });

  it("notes when long content was truncated", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Pasted text" }));
    fireEvent.change(screen.getByLabelText("Study material"), { target: { value: "Mitosis divides a cell. ".repeat(3000) } });
    await user.click(screen.getByRole("button", { name: "Start learning" }));
    expect(await screen.findByRole("note")).toHaveTextContent(/only the first/);
  });

  it("shows the preparing state while the lesson is generated", async () => {
    const gate = deferred();
    const { user } = setup({ questionsGate: () => gate.promise });
    await startWithSample(user);
    expect(screen.getByRole("heading", { name: "Preparing your lesson" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Finding key concepts/);
    expect(screen.queryByRole("button", { name: "Start learning" })).not.toBeInTheDocument();
    gate.resolve();
    expect(await screen.findByRole("heading", { name: SAMPLE_TITLE })).toBeInTheDocument();
  });
});

describe("inference source indicator", () => {
  it.each([
    ["in_cloud", "Cloud"],
    ["unknown", "Unknown"],
    ["on_device", "On-device"],
  ] as const)("reports %s as %s everywhere", async (source, label) => {
    const { user } = setup({ source });
    await startWithSample(user);
    expect(await screen.findByText(`Prepared: ${label}`)).toHaveAttribute("data-source", source);
    await user.click(screen.getByRole("button", { name: "Start answering" }));
    await answer(user, "an answer");
    expect(await screen.findByText(`Evaluated: ${label}`)).toHaveAttribute("data-source", source);
  });
});

describe("errors", () => {
  it("shows a preparation error, keeps the text, and recovers on retry", async () => {
    let attempt = 0;
    const { user } = setup({
      questions: () => {
        if (attempt++ === 0) throw new InferenceError("app-check", "403 App Check token invalid");
        return rawQuestionSet();
      },
    });
    await startWithSample(user);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("App Check blocked the request");
    expect(alert).toHaveTextContent(/debug token/i);
    expect(screen.getByLabelText("Study material")).not.toHaveValue("");

    await user.click(screen.getByRole("button", { name: "Start learning" }));
    expect(await screen.findByRole("heading", { name: SAMPLE_TITLE })).toBeInTheDocument();
  });

  it("explains unusable model output (after the engine's retry)", async () => {
    const { user, calls } = setup({ questions: () => ({ concepts: [], questions: [] }) });
    await startWithSample(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("The model returned unusable output");
    expect(calls.questions).toBe(2);
  });

  it("keeps the draft after an evaluation failure and allows retry", async () => {
    let failures = 2; // engine retries a retryable error once
    const { user } = setup({
      evaluation: () => {
        if (failures-- > 0) throw new InferenceError("network", "Failed to fetch");
        return rawEvaluation();
      },
    });
    await startWithSample(user);
    await user.click(await screen.findByRole("button", { name: "Start answering" }));
    await answer(user, "My careful answer");

    expect(await screen.findByRole("alert")).toHaveTextContent("Network problem");
    expect(screen.getByLabelText("Your answer")).toHaveValue("My careful answer");
    expect(screen.getByLabelText("Your answer")).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Retry evaluation" }));
    expect(await screen.findByRole("heading", { name: "Feedback" })).toBeInTheDocument();
  });
});

describe("keeping the session while navigating", () => {
  it("lets you review an earlier answer and return with your draft intact", async () => {
    const { user } = setup({ evaluation: (a) => rawEvaluation({ improvedExplanation: `Model answer for: ${a}` }) });
    await startWithSample(user);
    await user.click(await screen.findByRole("button", { name: "Start answering" }));
    await answer(user, "first answer");
    await user.click(await screen.findByRole("button", { name: "Next question" }));

    await user.type(screen.getByLabelText("Your answer"), "half written");
    await user.click(screen.getByRole("button", { name: "Review feedback for question 1" }));
    expect(screen.getByRole("heading", { name: "Feedback" })).toBeInTheDocument();
    expect(screen.getByText("Model answer for: first answer")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Back to current question" }));
    expect(screen.getByRole("heading", { name: "Question 2 of 3" })).toBeInTheDocument();
    expect(screen.getByLabelText("Your answer")).toHaveValue("half written");
  });

  it("asks before abandoning a session and starts over when confirmed", async () => {
    const { user } = setup();
    await startWithSample(user);
    await screen.findByRole("heading", { name: SAMPLE_TITLE });
    await user.click(screen.getByRole("button", { name: "New session" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Learn with Direction" })).toBeInTheDocument();
  });
});

describe("fallback to cloud is explained, never silent", () => {
  it("shows why on the overview, feedback and summary, alongside the real Cloud source", async () => {
    const { user } = setup({ source: "in_cloud", fallbackReason: "the request was too large for the on-device model" });
    await startWithSample(user);
    expect(await screen.findByText("Prepared: Cloud")).toBeInTheDocument();
    expect(screen.getByTestId("fallback-note")).toHaveTextContent("Switched from on-device to the cloud because the request was too large");

    await user.click(screen.getByRole("button", { name: "Start answering" }));
    await answer(user, "an answer");
    expect(await screen.findByText("Evaluated: Cloud")).toBeInTheDocument();
    expect(screen.getByTestId("fallback-note")).toHaveTextContent("too large for the on-device model");
  });

  it("shows no fallback note when the inference layer reported none", async () => {
    const { user } = setup({ source: "in_cloud" });
    await startWithSample(user);
    await screen.findByText("Prepared: Cloud");
    expect(screen.queryByTestId("fallback-note")).not.toBeInTheDocument();
  });
});
