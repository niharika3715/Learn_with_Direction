import { useSyncExternalStore } from "react";
import type { InferenceModeValue } from "../types/inference";
import type { InferenceModeStore } from "../utils/inferenceModeStore";

export function useInferenceMode(store: InferenceModeStore): [InferenceModeValue, (m: InferenceModeValue) => void] {
  return [useSyncExternalStore(store.subscribe, store.get), store.set];
}
