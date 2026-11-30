import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { InferenceSpike } from "./components/InferenceSpike";
import { missingConfigKeys } from "./firebase/config";
import { createLearningEngine } from "./learning";
import { initializeDeviceModel, promptApiAvailability } from "./services/inference/hybridInference";
import { createHybridGenerator } from "./services/learningGenerator";
import { createInferenceModeStore } from "./utils/inferenceModeStore";

// Composition root: the only place the app is wired to Firebase-backed services.
const modeStore = createInferenceModeStore(); // default: prefer on-device; changed only by the learner
const engine = createLearningEngine(createHybridGenerator(modeStore.get));
const deviceModel = { availability: promptApiAvailability, initialize: initializeDeviceModel };

// `?spike` opens the diagnostics page (inference checks and the YouTube probe). Development builds only: it lets
// anyone send arbitrary prompts, so it is compiled out of production bundles.
const showSpike = import.meta.env.DEV && new URLSearchParams(window.location.search).has("spike");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {showSpike ? <InferenceSpike /> : <App engine={engine} deviceModel={deviceModel} configIssues={missingConfigKeys()} modeStore={modeStore} />}
  </StrictMode>,
);
