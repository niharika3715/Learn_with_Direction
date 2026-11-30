import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../../src/App";
import type { DeviceModelApi } from "../../src/hooks/useDeviceModel";
import { createLearningEngine } from "../../src/learning";
import { QUESTION_SET_SCHEMA } from "../../src/prompts";
import type { GenerateRequest, SourceValue, StructuredGenerator } from "../../src/types/learning";
import { rawEvaluation, rawQuestionSet, rawVideoLesson } from "../learning/fixtures";

export interface Script {
  /** Called for each question-generation request. Return data or throw. */
  questions?: (call: number) => unknown;
  /** Called for each evaluation request with the student's answer text. Return data or throw. */
  evaluation?: (answer: string, call: number) => unknown;
  /** Called for each video-analysis request (a request carrying media). Return data or throw. */
  video?: (call: number) => unknown;
  /** If set, video-analysis requests wait for this promise. */
  videoGate?: () => Promise<void> | undefined;
  /** Source reported for answer grading; defaults to `source`. Lets a test mix cloud video analysis with on-device grading. */
  evaluationSource?: SourceValue;
  /** If set, question-generation requests wait for this promise (to observe the "preparing" state). */
  questionsGate?: () => Promise<void> | undefined;
  /** If set, evaluation requests wait for this promise (to observe the "evaluating" state). */
  evaluationGate?: () => Promise<void> | undefined;
  source?: SourceValue;
  /** Reported with every result, as the inference layer does when it moves a request to the cloud. */
  fallbackReason?: string;
}

/**
 * Mock at the model boundary: the real learning engine, prompts and validators run;
 * only the model's reply is scripted (like the production adapter, it runs `validate` on it).
 */
export function scriptedGenerator(script: Script = {}) {
  const calls = { questions: 0, evaluation: 0, video: 0 };
  const generate = (async (req: GenerateRequest<unknown>) => {
    let data: unknown;
    if (req.media) {
      await script.videoGate?.();
      data = (script.video ?? (() => rawVideoLesson()))(calls.video++);
    } else if (req.schema === QUESTION_SET_SCHEMA) {
      await script.questionsGate?.();
      data = (script.questions ?? (() => rawQuestionSet()))(calls.questions++);
    } else {
      await script.evaluationGate?.();
      const answer = /<answer>\n([\s\S]*?)\n<\/answer>/.exec(req.prompt)?.[1] ?? "";
      data = (script.evaluation ?? (() => rawEvaluation()))(answer, calls.evaluation++);
    }
    const source = !req.media && script.evaluationSource && req.schema !== QUESTION_SET_SCHEMA ? script.evaluationSource : (script.source ?? "on_device");
    return { data: req.validate(data), source, ...(script.fallbackReason && { fallbackReason: script.fallbackReason }) };
  }) as StructuredGenerator;
  return { generate, calls };
}

export function deviceModelMock(overrides: Partial<DeviceModelApi> = {}): DeviceModelApi {
  return {
    availability: vi.fn().mockResolvedValue("available"),
    initialize: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

export function setup(script: Script = {}, deviceModel: DeviceModelApi = deviceModelMock(), configIssues: string[] = []) {
  const { generate, calls } = scriptedGenerator(script);
  const user = userEvent.setup();
  const utils = render(<App engine={createLearningEngine(generate)} deviceModel={deviceModel} configIssues={configIssues} />);
  return { user, calls, deviceModel, ...utils };
}

export function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}
