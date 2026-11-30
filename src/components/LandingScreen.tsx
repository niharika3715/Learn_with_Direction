import { MIN_CONTENT_CHARS } from "../learning";
import type { InputKind, LandingEdit } from "../hooks/useLearningFlow";
import type { useDeviceModel } from "../hooks/useDeviceModel";
import type { InferenceModeValue } from "../types/inference";
import type { LessonInput } from "../types/learning";
import type { UiError } from "../utils/uiError";
import { SAMPLE_CONTENT, SAMPLE_TITLE } from "../utils/sampleContent";
import { parseYouTubeUrl } from "../utils/youtube";
import { ModePicker } from "./ModePicker";
import { ModelStatus } from "./ModelStatus";
import { Button, Card, ErrorNotice } from "./ui";

interface Props {
  inputKind: InputKind;
  videoUrl: string;
  title: string;
  content: string;
  error: UiError | null;
  configIssues: string[];
  model: ReturnType<typeof useDeviceModel>;
  mode: InferenceModeValue;
  onModeChange: (mode: InferenceModeValue) => void;
  onEdit: (patch: LandingEdit) => void;
  onStart: (input: LessonInput) => void;
  onDismissError: () => void;
}

const FIELD =
  "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200";

export function LandingScreen({
  inputKind,
  videoUrl,
  title,
  content,
  error,
  configIssues,
  model,
  mode,
  onModeChange,
  onEdit,
  onStart,
  onDismissError,
}: Props) {
  const isVideo = inputKind === "video";
  const length = content.trim().length;
  const missing = Math.max(0, MIN_CONTENT_CHARS - length);
  const parsed = parseYouTubeUrl(videoUrl);
  const showUrlProblem = isVideo && videoUrl.trim() !== "" && !parsed.ok;
  // Video needs the cloud. In On-device only mode we block and ask for an explicit switch; we never switch it ourselves.
  const blockedByMode = isVideo && mode === "only_on_device";
  const canStart = isVideo ? parsed.ok && !blockedByMode : missing === 0;

  const start = () => {
    if (!canStart) return;
    if (isVideo) onStart({ videoUrl });
    else onStart({ title, content });
  };

  return (
    <div className="space-y-6">
      <header className="space-y-3 text-center">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Learn with Direction</h1>
        <p className="mx-auto max-w-2xl text-lg text-slate-600">
          Paste a YouTube link. Get up to five questions that test your reasoning, honest feedback on each answer, and a
          model answer to learn from. Your answers can be graded on your device. You choose whether the cloud may be used.
        </p>
      </header>

      {configIssues.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Firebase isn't configured</p>
          <p>
            Missing in <code>.env.local</code>: {configIssues.join(", ")}. See FIREBASE_SETUP.md. You can explore the
            screen, but generating a lesson will fail.
          </p>
        </div>
      )}

      {error && <ErrorNotice error={error} onDismiss={onDismissError} />}

      <Card>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
        >
          <div role="group" aria-label="Input type" className="inline-flex rounded-lg border border-slate-300 p-0.5">
            {(
              [
                ["video", "YouTube video"],
                ["text", "Pasted text"],
              ] as const
            ).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                aria-pressed={inputKind === kind}
                onClick={() => onEdit({ inputKind: kind })}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                  inputKind === kind ? "bg-indigo-600 text-white" : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {isVideo ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="video-url" className="block text-sm font-medium text-slate-800">
                  YouTube link
                </label>
                <input
                  id="video-url"
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={videoUrl}
                  onChange={(e) => onEdit({ videoUrl: e.target.value })}
                  aria-invalid={showUrlProblem}
                  aria-describedby="video-url-help"
                  className={FIELD}
                  placeholder="https://www.youtube.com/watch?v=…"
                />
                <p
                  id="video-url-help"
                  role={showUrlProblem ? "alert" : undefined}
                  className={`mt-1 text-sm ${showUrlProblem ? "text-rose-700" : "text-slate-600"}`}
                >
                  {showUrlProblem && !parsed.ok
                    ? parsed.message
                    : parsed.ok
                      ? "Link recognised."
                      : "Public or unlisted videos only. Playlists, channels and private videos won't work."}
                </p>
              </div>
              {blockedByMode && (
                <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <p className="font-semibold">Video analysis needs the cloud</p>
                  <p>
                    You chose On-device only, which never uses the cloud model, and the on-device model can't process
                    video. Choose a mode that allows the cloud to continue. Nothing has been sent.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="secondary" onClick={() => onModeChange("prefer_on_device")}>
                      Switch to Prefer on-device
                    </Button>
                    <Button variant="secondary" onClick={() => onModeChange("only_in_cloud")}>
                      Switch to Cloud only
                    </Button>
                  </div>
                </div>
              )}
              {!blockedByMode && (
                <p className="text-sm text-slate-700" data-testid="video-disclosure">
                  <strong>Cloud processing:</strong> the video is analysed in the cloud. The link is sent to Google's Gemini
                  through Firebase AI Logic, and Google fetches the video. The app downloads nothing.
                </p>
              )}
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="title" className="block text-sm font-medium text-slate-800">
                  Topic <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="title"
                  value={title}
                  maxLength={120}
                  onChange={(e) => onEdit({ title: e.target.value })}
                  className={FIELD}
                  placeholder="e.g. How vaccines work"
                />
              </div>
              <div>
                <label htmlFor="content" className="block text-sm font-medium text-slate-800">
                  Study material
                </label>
                <textarea
                  id="content"
                  value={content}
                  onChange={(e) => onEdit({ content: e.target.value })}
                  rows={10}
                  className={FIELD}
                  placeholder="Paste notes, an article excerpt, or a textbook passage…"
                  aria-describedby="content-help"
                />
                <p id="content-help" className="mt-1 text-sm text-slate-600">
                  {length === 0
                    ? `Paste at least ${MIN_CONTENT_CHARS} characters. Very long text is trimmed to fit the on-device model.`
                    : missing > 0
                      ? `Add ${missing} more character${missing === 1 ? "" : "s"} to continue.`
                      : `${length.toLocaleString()} characters.`}
                </p>
              </div>
            </>
          )}

          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={!canStart}>
              {isVideo ? "Analyse video" : "Start learning"}
            </Button>
            {!isVideo && (
              <Button variant="secondary" onClick={() => onEdit({ title: SAMPLE_TITLE, content: SAMPLE_CONTENT })}>
                Use sample text
              </Button>
            )}
          </div>
        </form>
      </Card>

      <ModePicker mode={mode} status={model.status} inputKind={inputKind} onChange={onModeChange} />

      <ModelStatus model={model} />
    </div>
  );
}
