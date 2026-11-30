// TEST FIXTURE ONLY. Mounts the real App with a scripted model so the layout test can reach every screen
// in a real browser. The replies below are not inference results and must never be shown as such.
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import { App } from "../../src/App";
import { createLearningEngine } from "../../src/learning";
import { QUESTION_SET_SCHEMA } from "../../src/prompts";
import type { GenerateRequest, StructuredGenerator } from "../../src/types/learning";

// Deliberately hostile text: long unbroken tokens are what overflow narrow screens.
const LONG = "Supercalifragilisticexpialidocious".repeat(4);
const URL_LIKE = `https://example.com/${"path-segment/".repeat(12)}end`;

const questionSet = {
  concepts: [
    { id: "c1", name: `Concept ${LONG}`, summary: `Summary ${LONG} and a normal sentence that wraps across lines on small screens.` },
    { id: "c2", name: "Second concept", summary: "Short summary." },
  ],
  questions: [
    { type: "understanding", difficulty: "medium", conceptIds: ["c1", "c2"], prompt: `Explain ${LONG} in your own words, including ${URL_LIKE}`, expectedPoints: [`Point ${LONG}`] },
    { type: "application", difficulty: "hard", conceptIds: ["c2"], prompt: "Apply the idea to a new situation of your choosing.", expectedPoints: ["A point"] },
  ],
};

const evaluation = {
  scores: { correctness: 70, completeness: 55, reasoning: 35 },
  missingConcepts: ["c1"],
  misconceptions: [`Believes ${LONG}`],
  feedback: [`Revisit ${URL_LIKE}`, "Explain the why, not only the what."],
  improvedExplanation: `A model answer that mentions ${LONG} and links to ${URL_LIKE} so wrapping is exercised.`,
};

const videoLesson = {
  title: `Video about ${LONG}`,
  concepts: [
    { id: "c1", name: `Concept ${LONG}`, summary: `Summary ${LONG}.`, explanation: `Explanation ${LONG} and ${URL_LIKE} so wrapping is exercised.` },
    { id: "c2", name: "Second concept", summary: "Short summary.", explanation: "Short explanation of the second concept." },
  ],
  details: [`Detail ${LONG}`, `Detail with link ${URL_LIKE}`],
  questions: questionSet.questions,
};

const generate = (async (req: GenerateRequest<unknown>) => ({
  data: req.validate(req.media ? videoLesson : req.schema === QUESTION_SET_SCHEMA ? questionSet : evaluation),
  source: req.media ? "in_cloud" : "on_device",
})) as StructuredGenerator;

const deviceModel = {
  availability: async () => "available",
  initialize: async () => {},
};

createRoot(document.getElementById("root")!).render(<App engine={createLearningEngine(generate)} deviceModel={deviceModel} />);
