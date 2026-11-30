import { useCallback, useEffect, useRef, useState } from "react";
import { describeError, type UiError } from "../utils/uiError";

/** Chrome Prompt API access, injected so the UI can be built and tested without Firebase. */
export interface DeviceModelApi {
  /** Returns LanguageModel.availability() or "LanguageModel not defined". */
  availability(): Promise<string>;
  /** Needs a user gesture. Starts the download if required; reports progress as 0..1. */
  initialize(onProgress: (fraction: number) => void): Promise<void>;
}

export type DeviceModelStatus =
  | "checking"
  | "available"
  | "downloadable"
  | "downloading"
  | "unavailable"
  | "unsupported"
  | "unresolved" // no answer within AVAILABILITY_TIMEOUT_MS; status unknown, never treated as ready
  | "error";

/** How long to wait for LanguageModel.availability() before showing "unresolved". A late answer still updates the status. */
export const AVAILABILITY_TIMEOUT_MS = 10_000;

function toStatus(value: string): DeviceModelStatus {
  switch (value) {
    case "available":
    case "downloadable":
    case "downloading":
    case "unavailable":
      return value;
    case "LanguageModel not defined":
      return "unsupported";
    default:
      return "error";
  }
}

export function useDeviceModel(api: DeviceModelApi) {
  const [status, setStatus] = useState<DeviceModelStatus>("checking");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<UiError | null>(null);
  const mounted = useRef(true);
  const checkId = useRef(0);

  const check = useCallback(async () => {
    const id = ++checkId.current;
    const current = () => mounted.current && id === checkId.current;
    setError(null);
    setStatus("checking");
    const timer = setTimeout(() => current() && setStatus((s) => (s === "checking" ? "unresolved" : s)), AVAILABILITY_TIMEOUT_MS);
    try {
      const next = toStatus(await api.availability());
      if (current()) setStatus(next);
    } catch (e) {
      if (current()) {
        setStatus("error");
        setError(describeError(e));
      }
    } finally {
      clearTimeout(timer);
    }
  }, [api]);

  useEffect(() => {
    mounted.current = true;
    void check();
    return () => {
      mounted.current = false;
    };
  }, [check]);

  const download = useCallback(async () => {
    setError(null);
    setStatus("downloading");
    setProgress(0);
    let failure: UiError | null = null;
    try {
      await api.initialize((f) => mounted.current && setProgress(Math.min(1, Math.max(0, f))));
    } catch (e) {
      failure = describeError(e);
    }
    await check(); // re-read the real status; check() clears errors, so restore the download failure after
    if (mounted.current) {
      setProgress(null);
      if (failure) setError(failure);
    }
  }, [api, check]);

  return { status, progress, error, download, recheck: check };
}
