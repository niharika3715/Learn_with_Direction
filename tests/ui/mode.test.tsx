import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../src/App";
import { privacyNotice } from "../../src/components/ModePicker";
import { createLearningEngine } from "../../src/learning";
import { QUESTION_SET_SCHEMA } from "../../src/prompts";
import type { GenerateRequest, StructuredGenerator } from "../../src/types/learning";
import type { InferenceModeValue } from "../../src/types/inference";
import { createInferenceModeStore } from "../../src/utils/inferenceModeStore";
import { rawEvaluation, rawQuestionSet } from "../learning/fixtures";
import { deviceModelMock } from "./harness";

describe("privacyNotice", () => {
  it("says plainly when text goes to the cloud", () => {
    expect(privacyNotice("only_in_cloud", "available")).toMatch(/sent to the cloud model/);
    expect(privacyNotice("prefer_on_device", "downloadable")).toMatch(/will be sent to the cloud/);
    expect(privacyNotice("prefer_on_device", "unavailable")).toMatch(/will be sent to the cloud/);
    expect(privacyNotice("prefer_on_device", "unsupported")).toMatch(/will be sent to the cloud/);
    expect(privacyNotice("prefer_on_device", "unresolved")).toMatch(/will be sent to the cloud/);
    expect(privacyNotice("prefer_on_device", "checking")).toMatch(/sent to the cloud/);
  });

  it("does not promise on-device processing even when the model is ready (fallback is possible)", () => {
    const text = privacyNotice("prefer_on_device", "available");
    expect(text).toMatch(/should stay on this device/);
    expect(text).toMatch(/sent to the cloud and you'll be told/);
  });

  it("on-device only never mentions sending to the cloud as an outcome", () => {
    expect(privacyNotice("only_on_device", "available")).toMatch(/never use the cloud/);
    expect(privacyNotice("only_on_device", "downloadable")).toMatch(/will fail until it is.*Nothing is sent to the cloud/);
  });
});

function renderApp(availability = "available") {
  const store = createInferenceModeStore();
  const modesAtRequest: InferenceModeValue[] = [];
  const generate = (async (req: GenerateRequest<unknown>) => {
    modesAtRequest.push(store.get());
    const data = req.schema === QUESTION_SET_SCHEMA ? rawQuestionSet() : rawEvaluation();
    return { data: req.validate(data), source: "on_device" };
  }) as StructuredGenerator;
  const user = userEvent.setup();
  render(
    <App
      engine={createLearningEngine(generate)}
      deviceModel={deviceModelMock({ availability: vi.fn().mockResolvedValue(availability) })}
      modeStore={store}
    />,
  );
  return { user, store, modesAtRequest };
}

describe("inference mode picker", () => {
  it("defaults to prefer on-device and explains each option", async () => {
    renderApp();
    const group = screen.getByRole("group", { name: /Where should your text be processed/ });
    expect(within(group).getByRole("radio", { name: /Prefer on-device/ })).toBeChecked();
    expect(within(group).getByRole("radio", { name: /On-device only/ })).not.toBeChecked();
    expect(within(group).getByRole("radio", { name: /Cloud only/ })).not.toBeChecked();
    expect(group).toHaveTextContent(/sent to Google's Gemini cloud model through Firebase AI Logic/);
    expect(group).toHaveTextContent(/Never uses the cloud model/);
  });

  it("updates the privacy notice with the model status and the chosen mode", async () => {
    const { user } = renderApp("downloadable");
    expect(await screen.findByText(/not downloaded yet/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pasted text" })); // text notices; video notices are in video.test.tsx
    expect(screen.getByTestId("privacy-notice")).toHaveTextContent(/will be sent to the cloud model/);

    await user.click(screen.getByRole("radio", { name: /On-device only/ }));
    expect(screen.getByTestId("privacy-notice")).toHaveTextContent(/Nothing is sent to the cloud/);

    await user.click(screen.getByRole("radio", { name: /Cloud only/ }));
    expect(screen.getByTestId("privacy-notice")).toHaveTextContent(/always|will be sent to the cloud model/);
  });

  it("the chosen mode is what the model-calling code sees at request time, and it is shown during the session", async () => {
    const { user, store, modesAtRequest } = renderApp();
    await user.click(screen.getByRole("radio", { name: /Cloud only/ }));
    expect(store.get()).toBe("only_in_cloud");

    await user.click(screen.getByRole("button", { name: "Pasted text" }));

    await user.click(screen.getByRole("button", { name: "Use sample text" }));
    await user.click(screen.getByRole("button", { name: "Start learning" }));
    await screen.findByRole("button", { name: "Start answering" });
    expect(screen.getByTestId("session-mode")).toHaveTextContent("Mode: Cloud only");
    expect(screen.queryByRole("group", { name: /Where should your text be processed/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start answering" }));
    await user.type(screen.getByLabelText("Your answer"), "an answer");
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    await screen.findByRole("heading", { name: "Feedback" });
    expect(modesAtRequest).toEqual(["only_in_cloud", "only_in_cloud"]);
    expect(screen.getByTestId("session-mode")).toHaveTextContent("Mode: Cloud only");
  });

  it("keeps the default mode when the learner never touches the picker", async () => {
    const { user, store, modesAtRequest } = renderApp();
    await user.click(screen.getByRole("button", { name: "Pasted text" }));
    await user.click(screen.getByRole("button", { name: "Use sample text" }));
    await user.click(screen.getByRole("button", { name: "Start learning" }));
    await screen.findByRole("button", { name: "Start answering" });
    expect(store.get()).toBe("prefer_on_device");
    expect(modesAtRequest).toEqual(["prefer_on_device"]);
    expect(screen.getByTestId("session-mode")).toHaveTextContent("Mode: Prefer on-device");
  });

  it("the mode can be changed again after starting a new session", async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole("button", { name: "Pasted text" }));
    await user.click(screen.getByRole("button", { name: "Use sample text" }));
    await user.click(screen.getByRole("button", { name: "Start learning" }));
    await screen.findByRole("button", { name: "Start answering" });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: "New session" }));
    expect(screen.getByRole("radio", { name: /Prefer on-device/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /On-device only/ }));
    expect(screen.getByRole("radio", { name: /On-device only/ })).toBeChecked();
  });

  it("Cloud badge text states that the text went to the cloud", async () => {
    // Badge tooltip wording is covered here so a copy change can't quietly drop the disclosure.
    const store = createInferenceModeStore("only_in_cloud");
    const generate = (async (req: GenerateRequest<unknown>) => ({
      data: req.validate(req.schema === QUESTION_SET_SCHEMA ? rawQuestionSet() : rawEvaluation()),
      source: "in_cloud",
    })) as StructuredGenerator;
    const user = userEvent.setup();
    render(<App engine={createLearningEngine(generate)} deviceModel={deviceModelMock()} modeStore={store} />);
    await user.click(screen.getByRole("button", { name: "Pasted text" }));
    await user.click(screen.getByRole("button", { name: "Use sample text" }));
    await user.click(screen.getByRole("button", { name: "Start learning" }));
    expect(await screen.findByText("Prepared: Cloud")).toHaveAttribute("title", expect.stringMatching(/sent to the cloud/));
  });
});
