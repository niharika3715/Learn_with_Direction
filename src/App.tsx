import { useMemo } from "react";
import { useDeviceModel, type DeviceModelApi } from "./hooks/useDeviceModel";
import { useInferenceMode } from "./hooks/useInferenceMode";
import { useLearningFlow } from "./hooks/useLearningFlow";
import { isComplete, type LearningEngine } from "./learning";
import { FeedbackScreen } from "./components/FeedbackScreen";
import { LandingScreen } from "./components/LandingScreen";
import { OverviewScreen } from "./components/OverviewScreen";
import { QuestionScreen } from "./components/QuestionScreen";
import { SummaryScreen } from "./components/SummaryScreen";
import { Button, Spinner } from "./components/ui";
import { createInferenceModeStore, MODE_LABELS, type InferenceModeStore } from "./utils/inferenceModeStore";

interface Props {
  engine: LearningEngine;
  deviceModel: DeviceModelApi;
  /** Missing Firebase env vars, shown as a warning on the landing screen. */
  configIssues?: string[];
  /** Shared with the model-calling code so the chosen mode is what actually runs. Defaults to a fresh store. */
  modeStore?: InferenceModeStore;
}

export function App({ engine, deviceModel, configIssues = [], modeStore }: Props) {
  const store = useMemo(() => modeStore ?? createInferenceModeStore(), [modeStore]);
  const [mode, setMode] = useInferenceMode(store);
  const flow = useLearningFlow(engine);
  const model = useDeviceModel(deviceModel);
  const { state } = flow;
  const { session } = state;

  const body = (() => {
    if (state.phase === "preparing") {
      return (
        <div className="space-y-3 py-16 text-center">
          <h1 className="text-xl font-semibold text-slate-900">Preparing your lesson</h1>
          <div className="flex justify-center">
            <Spinner
              label={
                state.inputKind === "video"
                  ? "Analysing the video in the cloud and writing notes and questions… this can take a while for longer videos."
                  : "Finding key concepts and writing questions… on-device models can take a little while."
              }
            />
          </div>
        </div>
      );
    }

    if (state.phase === "input" || !session) {
      return (
        <LandingScreen
          inputKind={state.inputKind}
          videoUrl={state.videoUrl}
          title={state.title}
          content={state.content}
          error={state.error}
          configIssues={configIssues}
          model={model}
          mode={mode}
          onModeChange={setMode}
          onEdit={flow.edit}
          onStart={flow.prepare}
          onDismissError={flow.dismissError}
        />
      );
    }

    if (state.phase === "overview") {
      return <OverviewScreen session={session} source={state.prepareSource ?? "unknown"} fallbackReason={state.prepareFallback} onStart={flow.startPractice} />;
    }

    if (state.phase === "summary") return <SummaryScreen session={session} onRestart={flow.restart} />;

    // answering | feedback. A reviewed answer overlays either without losing the current question or draft.
    const reviewRecord = state.reviewId ? session.records.find((r) => r.questionId === state.reviewId) : undefined;
    const reviewQuestion = reviewRecord && session.questions.find((q) => q.id === reviewRecord.questionId);
    if (reviewRecord && reviewQuestion) {
      return (
        <FeedbackScreen
          session={session}
          question={reviewQuestion}
          record={reviewRecord}
          actionLabel={state.phase === "feedback" ? "Back" : "Back to current question"}
          onAction={() => flow.review(null)}
        />
      );
    }

    const current = session.questions.find((q) => q.id === state.currentId);
    if (!current) return null;

    if (state.phase === "feedback") {
      const record = session.records.find((r) => r.questionId === current.id);
      if (!record) return null;
      const done = isComplete(session);
      return (
        <FeedbackScreen
          session={session}
          question={current}
          record={record}
          actionLabel={done ? "See summary" : "Next question"}
          onAction={done ? flow.showSummary : flow.next}
        />
      );
    }

    return (
      <QuestionScreen
        session={session}
        question={current}
        draft={state.drafts[current.id] ?? ""}
        evaluating={state.evaluating}
        error={state.error}
        onDraft={(text) => flow.setDraft(current.id, text)}
        onSubmit={flow.submitAnswer}
        onReview={flow.review}
        onDismissError={flow.dismissError}
      />
    );
  })();

  const inSession = session && state.phase !== "input" && state.phase !== "summary";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        {inSession && state.phase !== "preparing" && (
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-sm text-slate-600" data-testid="session-mode">
              Mode: <strong>{MODE_LABELS[mode]}</strong>
            </p>
            <Button variant="secondary" onClick={() => window.confirm("Leave this session and start over?") && flow.restart()}>
              New session
            </Button>
          </div>
        )}
        {/* `anywhere` (unlike `break-word`) also shrinks min-content, so long unbroken text can't widen flex/grid items. */}
        <main className="[overflow-wrap:anywhere]">{body}</main>
      </div>
    </div>
  );
}
