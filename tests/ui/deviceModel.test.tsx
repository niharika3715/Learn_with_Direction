import { act, screen } from "@testing-library/react";
import { deferred, deviceModelMock, setup } from "./harness";

describe("on-device model status", () => {
  it.each([
    ["available", /On-device model ready/],
    ["unavailable", /can't run the on-device model/],
    ["LanguageModel not defined", /desktop Chrome 139/],
    ["downloading", /Downloading the on-device model/],
  ])("renders %s", async (value, text) => {
    setup({}, deviceModelMock({ availability: vi.fn().mockResolvedValue(value) }));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("shows a checking state first", () => {
    setup({}, deviceModelMock({ availability: vi.fn(() => new Promise<string>(() => {})) }));
    expect(screen.getByText(/Checking whether Chrome's on-device model/)).toBeInTheDocument();
  });

  it("downloads on click with visible progress, then reports ready", async () => {
    const finish = deferred();
    let availability = "downloadable";
    let report!: (f: number) => void;
    const model = deviceModelMock({
      availability: vi.fn(async () => availability),
      initialize: vi.fn(async (onProgress) => {
        report = onProgress;
        await finish.promise;
        availability = "available";
      }),
    });
    const { user } = setup({}, model);

    await user.click(await screen.findByRole("button", { name: "Download on-device model" }));
    expect(model.initialize).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("progressbar", { name: "Model download progress" })).toHaveAttribute("aria-valuenow", "0");

    report(0.42);
    expect(await screen.findByText("42%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Model download progress" })).toHaveAttribute("aria-valuenow", "42");

    finish.resolve();
    expect(await screen.findByText(/On-device model ready/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar", { name: "Model download progress" })).not.toBeInTheDocument();
  });

  it("explains a failed download and offers to check again", async () => {
    const model = deviceModelMock({
      availability: vi.fn().mockResolvedValue("downloadable"),
      initialize: vi.fn().mockRejectedValue(new Error("Firebase config incomplete. Missing in .env.local: VITE_FIREBASE_API_KEY.")),
    });
    const { user } = setup({}, model);
    await user.click(await screen.findByRole("button", { name: "Download on-device model" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Firebase is not configured");
    expect(alert).toHaveTextContent("VITE_FIREBASE_API_KEY");
  });

  it("shows an error when availability itself cannot be read", async () => {
    setup({}, deviceModelMock({ availability: vi.fn().mockRejectedValue(new Error("boom")) }));
    expect(await screen.findByText("Couldn't check the on-device model.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check again" })).toBeInTheDocument();
  });
});

describe("unresolved availability check", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const never = () => new Promise<string>(() => {});

  it("stops saying 'Checking…' after 10s, says the status is unknown, and never claims ready", async () => {
    setup({}, deviceModelMock({ availability: vi.fn(never) }));
    expect(screen.getByText(/Checking whether Chrome's on-device model/)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(9_900);
    });
    expect(screen.getByText(/Checking whether Chrome's on-device model/)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.getByText(/status is unknown/)).toBeInTheDocument();
    expect(screen.getByText(/not assumed to be ready/)).toBeInTheDocument();
    expect(screen.queryByText(/On-device model ready/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Checking whether/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check again" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download on-device model" })).not.toBeInTheDocument();
  });

  it("still lets the user start a lesson while the check is unresolved", async () => {
    setup({}, deviceModelMock({ availability: vi.fn(never) }));
    await act(async () => {
      vi.advanceTimersByTime(10_500);
    });
    expect(screen.getByRole("button", { name: "Pasted text" })).toBeEnabled();
    expect(screen.getByLabelText("YouTube link")).toBeEnabled();
  });

  it("updates to the real status if Chrome answers late", async () => {
    let answer!: (v: string) => void;
    setup({}, deviceModelMock({ availability: vi.fn(() => new Promise<string>((r) => (answer = r))) }));
    await act(async () => {
      vi.advanceTimersByTime(10_500);
    });
    expect(screen.getByText(/status is unknown/)).toBeInTheDocument();
    await act(async () => answer("downloadable"));
    expect(await screen.findByText(/not downloaded yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download on-device model" })).toBeInTheDocument();
  });

  it("'Check again' restarts the check and can resolve to ready", async () => {
    const availability = vi.fn().mockImplementationOnce(never).mockResolvedValue("available");
    const { user } = setup({}, deviceModelMock({ availability }));
    await act(async () => {
      vi.advanceTimersByTime(10_500);
    });
    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText(/On-device model ready/)).toBeInTheDocument();
    expect(availability).toHaveBeenCalledTimes(2);
  });

  it("an old unresolved check cannot overwrite a newer result", async () => {
    let first!: (v: string) => void;
    const availability = vi
      .fn()
      .mockImplementationOnce(() => new Promise<string>((r) => (first = r)))
      .mockResolvedValue("unavailable");
    const { user } = setup({}, deviceModelMock({ availability }));
    await act(async () => {
      vi.advanceTimersByTime(10_500);
    });
    await user.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText(/can't run the on-device model/)).toBeInTheDocument();
    await act(async () => first("available"));
    expect(screen.queryByText(/On-device model ready/)).not.toBeInTheDocument();
    expect(screen.getByText(/can't run the on-device model/)).toBeInTheDocument();
  });
});
