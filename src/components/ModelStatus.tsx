import type { useDeviceModel } from "../hooks/useDeviceModel";
import { Button, Card, ErrorNotice } from "./ui";

type Model = ReturnType<typeof useDeviceModel>;

const COPY: Record<Model["status"], string> = {
  checking: "Checking whether Chrome's on-device model is available…",
  available: "On-device model ready.",
  downloadable: "The on-device model is not downloaded yet.",
  downloading: "Downloading the on-device model. This can take several minutes.",
  unavailable: "This device can't run the on-device model.",
  unsupported: "On-device AI needs desktop Chrome 139 or newer.",
  unresolved: "Chrome didn't answer the on-device model check within 10 seconds, so its status is unknown. It is not assumed to be ready.",
  error: "Couldn't check the on-device model.",
};

export function ModelStatus({ model }: { model: Model }) {
  const pct = model.progress === null ? null : Math.round(model.progress * 100);
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">On-device model</h2>
          <p className="text-sm text-slate-600" aria-live="polite">
            {COPY[model.status]}
          </p>
        </div>
        {model.status === "downloadable" && <Button onClick={model.download}>Download on-device model</Button>}
        {(model.status === "error" || model.status === "unavailable" || model.status === "unresolved") && (
          <Button variant="secondary" onClick={model.recheck}>
            Check again
          </Button>
        )}
      </div>
      {model.status === "downloading" && (
        <div>
          <div
            role="progressbar"
            aria-label="Model download progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct ?? 0}
            className="h-2.5 overflow-hidden rounded-full bg-slate-100"
          >
            <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${pct ?? 0}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-600 tabular-nums">{pct ?? 0}%</p>
        </div>
      )}
      {model.error && <ErrorNotice error={model.error} />}
    </Card>
  );
}
