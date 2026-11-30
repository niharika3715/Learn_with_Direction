import type { InferenceModeValue } from "../types/inference";

export interface InferenceModeStore {
  get(): InferenceModeValue;
  set(mode: InferenceModeValue): void;
  subscribe(listener: () => void): () => void;
}

/**
 * The learner's chosen inference mode. Read by the model-calling code at request time and by the UI,
 * so the mode only ever changes through an explicit user choice.
 */
export function createInferenceModeStore(initial: InferenceModeValue = "prefer_on_device"): InferenceModeStore {
  let mode = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => mode,
    set(next) {
      if (next === mode) return;
      mode = next;
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const MODE_LABELS: Record<InferenceModeValue, string> = {
  prefer_on_device: "Prefer on-device",
  only_on_device: "On-device only",
  only_in_cloud: "Cloud only",
};
