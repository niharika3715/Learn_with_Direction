import type { ReactNode } from "react";
import type { SourceValue } from "../types/learning";
import type { UiError } from "../utils/uiError";

const SOURCES: Record<SourceValue, { label: string; detail: string; cls: string }> = {
  on_device: {
    label: "On-device",
    detail: "Answered by Gemini Nano in your browser. Nothing left your device.",
    cls: "bg-emerald-100 text-emerald-900 ring-emerald-300",
  },
  in_cloud: {
    label: "Cloud",
    detail: "Answered by a Gemini cloud model through Firebase AI Logic. Your text for this step was sent to the cloud.",
    cls: "bg-sky-100 text-sky-900 ring-sky-300",
  },
  unknown: {
    label: "Unknown",
    detail: "The SDK did not report where this was answered.",
    cls: "bg-slate-100 text-slate-700 ring-slate-300",
  },
};

/** Shows exactly the source reported by the inference layer; never inferred or defaulted. */
export function SourceBadge({ source, prefix }: { source: SourceValue; prefix?: string }) {
  const s = SOURCES[source];
  return (
    <span
      title={s.detail}
      data-source={source}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${s.cls}`}
    >
      <span aria-hidden="true">●</span>
      {prefix ? `${prefix}: ` : ""}
      {s.label}
    </span>
  );
}

/** Why a request moved from the on-device model to the cloud. Rendered only when the inference layer reported one. */
export function FallbackNote({ reason }: { reason?: string | null }) {
  if (!reason) return null;
  return (
    <p className="text-xs text-slate-600" data-testid="fallback-note">
      Switched from on-device to the cloud because {reason}.
    </p>
  );
}

export function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700">{children}</span>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>{children}</section>;
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" }) {
  const base =
    "inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";
  const styles =
    variant === "primary"
      ? "bg-indigo-600 text-white hover:bg-indigo-700"
      : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50";
  return <button type="button" className={`${base} ${styles} ${className}`} {...props} />;
}

export function Spinner({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center gap-3 text-slate-700">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorNotice({ error, onDismiss }: { error: UiError; onDismiss?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-900">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{error.title}</p>
          <p className="mt-1 text-sm break-words">{error.message}</p>
          {error.hint && <p className="mt-1 text-sm text-rose-800">{error.hint}</p>}
        </div>
        {onDismiss && (
          <button type="button" onClick={onDismiss} className="text-sm font-medium underline" aria-label="Dismiss error">
            Dismiss
          </button>
        )}
      </div>
    </div>
  );
}

export function ScoreBar({ label, value }: { label: string; value: number | null }) {
  const tone = value === null ? "bg-slate-300" : value >= 80 ? "bg-emerald-500" : value >= 40 ? "bg-amber-500" : "bg-rose-500";
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="font-medium text-slate-800">{label}</span>
        <span className="tabular-nums text-slate-700">{value === null ? "Not assessed" : `${value}/100`}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value ?? undefined}
        aria-valuetext={value === null ? "Not assessed" : `${value} out of 100`}
        className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-100"
      >
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${value ?? 0}%` }} />
      </div>
    </div>
  );
}
