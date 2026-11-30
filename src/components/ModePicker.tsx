import type { DeviceModelStatus } from "../hooks/useDeviceModel";
import type { InferenceModeValue } from "../types/inference";
import { MODE_LABELS } from "../utils/inferenceModeStore";
import { Card } from "./ui";

const DESCRIPTIONS: Record<InferenceModeValue, string> = {
  prefer_on_device:
    "Uses Chrome's on-device model when it is ready. If it isn't ready, can't handle a request, or returns an unusable reply, your text is sent to Google's Gemini cloud model through Firebase AI Logic. You'll be told when that happens.",
  only_on_device:
    "Never uses the cloud model, so your text is not sent to it. If the on-device model isn't ready you'll see an error instead of an answer.",
  only_in_cloud: "Always sends your text to Google's Gemini cloud model through Firebase AI Logic.",
};

/** What will happen to the learner's text right now, given the chosen mode and the on-device model status. */
export function privacyNotice(mode: InferenceModeValue, status: DeviceModelStatus, kind: "text" | "video" = "text"): string {
  if (kind === "video") {
    if (mode === "only_in_cloud") {
      return "The video link and your answers will be sent to the cloud model. Google's Gemini fetches and analyses the video.";
    }
    if (mode === "only_on_device") {
      return "Video analysis needs the cloud model, so videos can't be analysed in this mode. Switch to Prefer on-device or Cloud only to continue.";
    }
    return status === "available"
      ? "The video is analysed in the cloud: the on-device model can't process video. Your answers are then evaluated with this mode, so they can stay on this device while the on-device model is ready."
      : "The video is analysed in the cloud: the on-device model can't process video. The on-device model isn't ready, so your answers will also be sent to the cloud.";
  }
  if (mode === "only_in_cloud") return "Your study text and answers will be sent to the cloud model.";
  const ready = status === "available";
  if (mode === "only_on_device") {
    return ready
      ? "The on-device model reports ready. Requests stay on this device and never use the cloud."
      : "The on-device model isn't ready, so requests in this mode will fail until it is. Nothing is sent to the cloud.";
  }
  if (ready) {
    return "The on-device model reports ready, so requests should stay on this device. If one can't, it will be sent to the cloud and you'll be told.";
  }
  if (status === "checking") return "Checking the on-device model. If it isn't ready, your text will be sent to the cloud.";
  return "The on-device model isn't ready right now, so your text will be sent to the cloud model.";
}

interface Props {
  mode: InferenceModeValue;
  status: DeviceModelStatus;
  /** What the learner is about to process; video has stricter cloud requirements. */
  inputKind?: "text" | "video";
  onChange: (mode: InferenceModeValue) => void;
}

export function ModePicker({ mode, status, inputKind = "text", onChange }: Props) {
  return (
    <Card className="space-y-3">
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-slate-900">Where should your text be processed?</legend>
        {(Object.keys(MODE_LABELS) as InferenceModeValue[]).map((value) => (
          <label key={value} className="flex cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-slate-50">
            <input
              type="radio"
              name="inference-mode"
              value={value}
              checked={mode === value}
              onChange={() => onChange(value)}
              className="mt-1 h-4 w-4 accent-indigo-600"
            />
            <span>
              <span className="block text-sm font-medium text-slate-900">
                {MODE_LABELS[value]}
                {value === "prefer_on_device" && <span className="font-normal text-slate-500"> (default)</span>}
              </span>
              <span className="block text-sm text-slate-600">{DESCRIPTIONS[value]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p role="status" className="rounded-lg bg-slate-50 p-3 text-sm text-slate-800" data-testid="privacy-notice">
        {privacyNotice(mode, status, inputKind)}
      </p>
    </Card>
  );
}
