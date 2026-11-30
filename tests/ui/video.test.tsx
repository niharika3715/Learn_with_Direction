import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../src/App";
import { createLearningEngine } from "../../src/learning";
import { QUESTION_SET_SCHEMA } from "../../src/prompts";
import { InferenceError } from "../../src/services/inference/errors";
import type { InferenceModeValue } from "../../src/types/inference";
import type { GenerateRequest, StructuredGenerator } from "../../src/types/learning";
import { createInferenceModeStore } from "../../src/utils/inferenceModeStore";
import { rawEvaluation, rawQuestionSet, rawVideoLesson, VIDEO_URL } from "../learning/fixtures";
import { deferred, deviceModelMock, setup } from "./harness";

type User = ReturnType<typeof setup>["user"];

const urlField = () => screen.getByLabelText("YouTube link");
const analyse = () => screen.getByRole("button", { name: "Analyse video" });
const pasteUrl = async (user: User, url = "https://youtu.be/9hE5-98ZeCg?si=tracking&t=30") => {
  await user.click(urlField());
  await user.paste(url);
};
const answer = async (user: User, text: string) => {
  await user.type(screen.getByLabelText("Your answer"), text);
  await user.click(screen.getByRole("button", { name: /submit answer|retry evaluation/i }));
};

beforeEach(() => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("landing: YouTube is the primary input", () => {
  it("shows the YouTube link field by default, with the text inputs tucked away", () => {
    setup();
    expect(screen.getByText(/Paste a YouTube link/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "YouTube video" })).toHaveAttribute("aria-pressed", "true");
    expect(urlField()).toBeInTheDocument();
    expect(analyse()).toBeDisabled();
    expect(screen.queryByLabelText("Study material")).not.toBeInTheDocument();
  });

  it("validates the link as you type: friendly message for bad links, confirmation for good ones", async () => {
    const { user } = setup();
    await user.type(urlField(), "how vaccines work");
    expect(screen.getByRole("alert")).toHaveTextContent(/doesn't look like a link/);
    expect(analyse()).toBeDisabled();

    await user.clear(urlField());
    await user.paste("https://www.youtube.com/playlist?list=PLabcdefghijk");
    expect(screen.getByRole("alert")).toHaveTextContent(/Playlists, channels and search pages aren't supported/);

    await user.clear(urlField());
    await user.paste("https://vimeo.com/123456789");
    expect(screen.getByRole("alert")).toHaveTextContent(/isn't a YouTube link/);
    expect(urlField()).toHaveAttribute("aria-invalid", "true");

    await user.clear(urlField());
    await pasteUrl(user);
    expect(screen.getByText("Link recognised.")).toBeInTheDocument();
    expect(analyse()).toBeEnabled();
  });

  it("keeps pasted text as a secondary option and remembers both fields when switching", async () => {
    const { user } = setup();
    await pasteUrl(user, "https://youtu.be/9hE5-98ZeCg");
    await user.click(screen.getByRole("button", { name: "Pasted text" }));
    expect(screen.getByLabelText("Study material")).toBeInTheDocument();
    expect(screen.queryByLabelText("YouTube link")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "YouTube video" }));
    expect(urlField()).toHaveValue("https://youtu.be/9hE5-98ZeCg");
  });
});

describe("inference modes on the landing screen", () => {
  it("Prefer on-device (default): discloses, next to the button and in the notice, that the video goes to the cloud", async () => {
    setup();
    expect(screen.getByTestId("video-disclosure")).toHaveTextContent(/analysed in the cloud/);
    expect(screen.getByTestId("video-disclosure")).toHaveTextContent(/Google's Gemini through Firebase AI Logic/);
    expect(screen.getByTestId("privacy-notice")).toHaveTextContent(/analysed in the cloud: the on-device model can't process video/);
    expect(screen.getByRole("radio", { name: /Prefer on-device/ })).toBeChecked();
  });

  it("Prefer on-device with a ready model: answers can stay on this device; without one, answers go to the cloud too", async () => {
    setup({}, deviceModelMock({ availability: vi.fn().mockResolvedValue("available") }));
    expect(await screen.findByTestId("privacy-notice")).toHaveTextContent(/answers are then evaluated with this mode, so they can stay on this device/);
  });

  it("Prefer on-device with no ready model says the answers will also go to the cloud", async () => {
    setup({}, deviceModelMock({ availability: vi.fn().mockResolvedValue("downloadable") }));
    await screen.findByText(/not downloaded yet/);
    expect(screen.getByTestId("privacy-notice")).toHaveTextContent(/your answers will also be sent to the cloud/);
  });

  it("Cloud only: says the link and answers go to the cloud", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("radio", { name: /Cloud only/ }));
    expect(screen.getByTestId("privacy-notice")).toHaveTextContent(/video link and your answers will be sent to the cloud model/);
    await pasteUrl(user);
    expect(analyse()).toBeEnabled();
  });

  it("On-device only: blocks video analysis, explains why, sends nothing, and never switches modes by itself", async () => {
    const { user, calls } = setup();
    await pasteUrl(user);
    await user.click(screen.getByRole("radio", { name: /On-device only/ }));

    const box = screen.getByText("Video analysis needs the cloud").closest("div")!;
    expect(box).toHaveTextContent(/never uses the cloud model/);
    expect(box).toHaveTextContent(/Nothing has been sent/);
    expect(analyse()).toBeDisabled();
    expect(screen.queryByTestId("video-disclosure")).not.toBeInTheDocument();
    expect(screen.getByTestId("privacy-notice")).toHaveTextContent(/Switch to Prefer on-device or Cloud only/);
    // still on-device only: the app did not change it
    expect(screen.getByRole("radio", { name: /On-device only/ })).toBeChecked();
    expect(calls.video).toBe(0);
  });

  it("On-device only: only an explicit click on a switch button changes the mode and unblocks the video", async () => {
    const { user } = setup();
    await pasteUrl(user);
    await user.click(screen.getByRole("radio", { name: /On-device only/ }));
    await user.click(within(screen.getByRole("alert")).getByRole("button", { name: "Switch to Prefer on-device" }));
    expect(screen.getByRole("radio", { name: /Prefer on-device/ })).toBeChecked();
    expect(analyse()).toBeEnabled();

    await user.click(screen.getByRole("radio", { name: /On-device only/ }));
    await user.click(within(screen.getByRole("alert")).getByRole("button", { name: "Switch to Cloud only" }));
    expect(screen.getByRole("radio", { name: /Cloud only/ })).toBeChecked();
  });

  it("On-device only does not block pasted text", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("radio", { name: /On-device only/ }));
    await user.click(screen.getByRole("button", { name: "Pasted text" }));
    await user.click(screen.getByRole("button", { name: "Use sample text" }));
    expect(screen.getByRole("button", { name: "Start learning" })).toBeEnabled();
  });
});

describe("video journey", () => {
  it("analyse -> preparing -> notes + questions -> answer -> feedback -> ... -> summary -> new session; video analysed once", async () => {
    const gate = deferred();
    const { user, calls } = setup({ source: "in_cloud", evaluationSource: "on_device", videoGate: () => gate.promise });

    await pasteUrl(user);
    await user.click(analyse());
    expect(screen.getByRole("heading", { name: "Preparing your lesson" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Analysing the video in the cloud/);
    expect(screen.queryByRole("button", { name: "Analyse video" })).not.toBeInTheDocument();
    gate.resolve();

    // Overview: structured notes, honest source, cloud explanation, safe link, no embedded player
    expect(await screen.findByRole("heading", { name: "How the Calvin cycle works" })).toBeInTheDocument();
    expect(screen.getByText("Prepared: Cloud")).toHaveAttribute("data-source", "in_cloud");
    expect(screen.getByTestId("video-note")).toHaveTextContent(/Video analysis always runs in the cloud/);
    expect(screen.getByTestId("video-note")).toHaveTextContent(/graded against the notes below, not against the video/);
    const link = screen.getByRole("link", { name: "Watch on YouTube" });
    expect(link).toHaveAttribute("href", VIDEO_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toMatch(/noopener/);
    expect(document.querySelector("iframe, img, video")).toBeNull(); // nothing is requested from YouTube by the app
    expect(screen.getByText(/water is split, and ATP and NADPH are made/)).toBeInTheDocument(); // concept explanation
    expect(screen.getByRole("heading", { name: "Important details" })).toBeInTheDocument();
    expect(screen.getByText("Oxygen is released when water is split.")).toBeInTheDocument();
    const list = screen.getByRole("heading", { name: "Your questions" }).closest("section")!;
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText(/2 key concepts and 3 questions ready/)).toBeInTheDocument();

    // Questions one at a time, graded without the video
    await user.click(screen.getByRole("button", { name: "Start answering" }));
    expect(screen.getByRole("heading", { name: "Question 1 of 3" })).toBeInTheDocument();
    expect(screen.getByTestId("session-mode")).toHaveTextContent("Mode: Prefer on-device");
    await answer(user, "Water is split.");
    expect(await screen.findByRole("heading", { name: "Feedback" })).toBeInTheDocument();
    expect(screen.getByText("Evaluated: On-device")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Correctness" })).toHaveAttribute("aria-valuenow", "90");
    await user.click(screen.getByRole("button", { name: "Next question" }));
    await answer(user, "Needs ATP from light.");
    await user.click(await screen.findByRole("button", { name: "Next question" }));
    await answer(user, "CO2 is fixed.");
    await user.click(await screen.findByRole("button", { name: "See summary" }));

    expect(screen.getByRole("heading", { name: "Session complete" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Concept mastery" })).toBeInTheDocument();
    expect(calls).toMatchObject({ video: 1, evaluation: 3, questions: 0 }); // the video was analysed exactly once

    await user.click(screen.getByRole("button", { name: "Start a new session" }));
    expect(screen.getByLabelText("YouTube link")).toHaveValue("");
    expect(screen.getByRole("button", { name: "YouTube video" })).toHaveAttribute("aria-pressed", "true");
  });

  it("a video session adapts question difficulty to the answers, like a text session", async () => {
    const { user } = setup({ evaluation: () => rawEvaluation({ scores: { correctness: 100, completeness: 100, reasoning: 100 } }) });
    await pasteUrl(user);
    await user.click(analyse());
    await user.click(await screen.findByRole("button", { name: "Start answering" }));
    expect(screen.getByText("What if CO2 were absent?")).toBeInTheDocument(); // medium first
    await answer(user, "No sugar.");
    await user.click(await screen.findByRole("button", { name: "Next question" }));
    expect(screen.getByText("Why can't the Calvin cycle run in the dark for long?")).toBeInTheDocument(); // then hard
  });

  it("blank answers can't be submitted in a video session", async () => {
    const { user, calls } = setup();
    await pasteUrl(user);
    await user.click(analyse());
    await user.click(await screen.findByRole("button", { name: "Start answering" }));
    expect(screen.getByRole("button", { name: "Submit answer" })).toBeDisabled();
    await user.type(screen.getByLabelText("Your answer"), "   ");
    expect(screen.getByRole("button", { name: "Submit answer" })).toBeDisabled();
    expect(calls.evaluation).toBe(0);
  });

  it("text lessons still work and never involve the video path", async () => {
    const { user, calls } = setup();
    await user.click(screen.getByRole("button", { name: "Pasted text" }));
    await user.click(screen.getByRole("button", { name: "Use sample text" }));
    await user.click(screen.getByRole("button", { name: "Start learning" }));
    await screen.findByRole("heading", { name: "Key concepts" });
    expect(screen.queryByTestId("video-note")).not.toBeInTheDocument();
    expect(calls).toMatchObject({ questions: 1, video: 0 });
  });
});

describe("video errors", () => {
  it("inaccessible video: explains it, quotes the API's message, keeps the link, and recovers on retry", async () => {
    let attempt = 0;
    const { user } = setup({
      video: () => {
        if (attempt++ === 0) throw new InferenceError("video-unavailable", "[400 Bad Request] Video is private (example)", { context: "video" });
        return rawVideoLesson();
      },
    });
    await pasteUrl(user, VIDEO_URL);
    await user.click(analyse());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't analyse this video");
    expect(alert).toHaveTextContent("Video is private (example)");
    expect(alert).toHaveTextContent(/public or unlisted/);
    expect(urlField()).toHaveValue(VIDEO_URL);

    await user.click(analyse());
    expect(await screen.findByRole("heading", { name: "How the Calvin cycle works" })).toBeInTheDocument();
  });

  it("a 403 on a video request names both possible causes instead of blaming App Check alone", async () => {
    const { user } = setup({
      video: () => {
        throw new InferenceError("app-check", "[403 Forbidden] PERMISSION_DENIED", { context: "video" });
      },
    });
    await pasteUrl(user, VIDEO_URL);
    await user.click(analyse());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The request was refused (403)");
    expect(alert).toHaveTextContent(/App Check/);
    expect(alert).toHaveTextContent(/isn't accessible/);
  });

  it("malformed analysis: retried once (the only time the video may be sent twice), then a clear message", async () => {
    const { user, calls } = setup({ video: () => ({ title: "no concepts, no questions" }) });
    await pasteUrl(user, VIDEO_URL);
    await user.click(analyse());
    expect(await screen.findByRole("alert")).toHaveTextContent("The model returned unusable output");
    expect(calls.video).toBe(2);
  });

  it("cloud rate limit is retried once then reported", async () => {
    const { user, calls } = setup({
      video: () => {
        throw new InferenceError("quota", "[429] RESOURCE_EXHAUSTED quota", { context: "video" });
      },
    });
    await pasteUrl(user, VIDEO_URL);
    await user.click(analyse());
    expect(await screen.findByRole("alert")).toHaveTextContent("Rate limit reached");
    expect(calls.video).toBe(2);
  });

  it("refusal for a mode mismatch is shown as a clear instruction (defence in depth: the UI already blocks this)", async () => {
    const { user } = setup({
      video: () => {
        throw new InferenceError("video-requires-cloud", "Video analysis can't run on-device.", { context: "video" });
      },
    });
    await pasteUrl(user, VIDEO_URL);
    await user.click(analyse());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Video analysis needs the cloud");
    expect(alert).toHaveTextContent(/Prefer on-device or Cloud only/);
  });

  it("a failed answer evaluation in a video session keeps the draft and never re-analyses the video", async () => {
    let failures = 2;
    const { user, calls } = setup({
      evaluation: () => {
        if (failures-- > 0) throw new InferenceError("network", "Failed to fetch");
        return rawEvaluation();
      },
    });
    await pasteUrl(user, VIDEO_URL);
    await user.click(analyse());
    await user.click(await screen.findByRole("button", { name: "Start answering" }));
    await answer(user, "My careful answer");
    expect(await screen.findByRole("alert")).toHaveTextContent("Network problem");
    expect(screen.getByLabelText("Your answer")).toHaveValue("My careful answer");
    await user.click(screen.getByRole("button", { name: "Retry evaluation" }));
    expect(await screen.findByRole("heading", { name: "Feedback" })).toBeInTheDocument();
    expect(calls.video).toBe(1);
  });
});

describe("modes are never rewritten by the video flow", () => {
  it("the video request and the later answer evaluations all see the learner's chosen mode in the store", async () => {
    const store = createInferenceModeStore();
    const seen: { media: boolean; mode: InferenceModeValue }[] = [];
    const generate = (async (req: GenerateRequest<unknown>) => {
      seen.push({ media: !!req.media, mode: store.get() });
      const data = req.media ? rawVideoLesson() : req.schema === QUESTION_SET_SCHEMA ? rawQuestionSet() : rawEvaluation();
      return { data: req.validate(data), source: req.media ? "in_cloud" : "on_device" };
    }) as StructuredGenerator;
    const user = userEvent.setup();
    render(<App engine={createLearningEngine(generate)} deviceModel={deviceModelMock()} modeStore={store} />);

    await user.click(screen.getByRole("radio", { name: /Cloud only/ }));
    await pasteUrl(user, VIDEO_URL);
    await user.click(analyse());
    await user.click(await screen.findByRole("button", { name: "Start answering" }));
    await answer(user, "answer");
    await screen.findByRole("heading", { name: "Feedback" });

    expect(seen).toEqual([
      { media: true, mode: "only_in_cloud" },
      { media: false, mode: "only_in_cloud" },
    ]);
    expect(store.get()).toBe("only_in_cloud");
  });
});
