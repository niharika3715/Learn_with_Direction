import { getAI, GoogleAIBackend, type AI } from "firebase/ai";
import { initFirebase } from "./config";

let ai: AI | undefined;

export function getAiInstance(): AI {
  return (ai ??= getAI(initFirebase(), { backend: new GoogleAIBackend() }));
}
