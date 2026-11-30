import { useCallback, useReducer, useRef } from "react";
import type { LearningEngine } from "../learning";
import type { LessonInput, Session, SourceValue } from "../types/learning";
import { describeError, type UiError } from "../utils/uiError";

export type Phase = "input" | "preparing" | "overview" | "answering" | "feedback" | "summary";

export type InputKind = "video" | "text";

/** Form values on the landing screen. */
export interface LandingEdit {
  inputKind?: InputKind;
  videoUrl?: string;
  title?: string;
  content?: string;
}

export interface FlowState {
  phase: Phase;
  /** Which input the learner is using; YouTube is the primary one. */
  inputKind: InputKind;
  videoUrl: string;
  title: string;
  content: string;
  session: Session | null;
  prepareSource: SourceValue | null;
  prepareFallback: string | null;
  /** Question being answered, or just answered while phase is "feedback". */
  currentId: string | null;
  /** Answered question being revisited (read-only); the current question is untouched. */
  reviewId: string | null;
  drafts: Record<string, string>;
  evaluating: boolean;
  error: UiError | null;
}

const initial: FlowState = {
  phase: "input",
  inputKind: "video",
  videoUrl: "",
  title: "",
  content: "",
  session: null,
  prepareSource: null,
  prepareFallback: null,
  currentId: null,
  reviewId: null,
  drafts: {},
  evaluating: false,
  error: null,
};

type Action =
  | ({ type: "edit" } & LandingEdit)
  | { type: "prepare/start" }
  | { type: "prepare/done"; session: Session; source: SourceValue; fallbackReason?: string }
  | { type: "prepare/fail"; error: UiError }
  | { type: "practice/start"; currentId: string | null }
  | { type: "draft"; id: string; text: string }
  | { type: "evaluate/start" }
  | { type: "evaluate/done"; session: Session }
  | { type: "evaluate/fail"; error: UiError }
  | { type: "next"; currentId: string | null }
  | { type: "summary" }
  | { type: "review"; id: string | null }
  | { type: "dismissError" }
  | { type: "reset" };

function reducer(state: FlowState, action: Action): FlowState {
  switch (action.type) {
    case "edit":
      return {
        ...state,
        inputKind: action.inputKind ?? state.inputKind,
        videoUrl: action.videoUrl ?? state.videoUrl,
        title: action.title ?? state.title,
        content: action.content ?? state.content,
        error: null,
      };
    case "prepare/start":
      return { ...state, phase: "preparing", error: null };
    case "prepare/done":
      return { ...state, phase: "overview", session: action.session, prepareSource: action.source, prepareFallback: action.fallbackReason ?? null };
    case "prepare/fail":
      return { ...state, phase: "input", error: action.error };
    case "practice/start":
      return { ...state, phase: action.currentId ? "answering" : "summary", currentId: action.currentId, error: null };
    case "draft":
      return { ...state, drafts: { ...state.drafts, [action.id]: action.text } };
    case "evaluate/start":
      return { ...state, evaluating: true, error: null };
    case "evaluate/done":
      return { ...state, evaluating: false, phase: "feedback", session: action.session };
    case "evaluate/fail":
      return { ...state, evaluating: false, error: action.error };
    case "next":
      return { ...state, phase: action.currentId ? "answering" : "summary", currentId: action.currentId, reviewId: null };
    case "summary":
      return { ...state, phase: "summary", reviewId: null };
    case "review":
      return { ...state, reviewId: action.id };
    case "dismissError":
      return { ...state, error: null };
    case "reset":
      return initial;
  }
}

/** UI state machine over the learning engine. No business logic lives here: it only sequences engine calls. */
export function useLearningFlow(engine: LearningEngine) {
  const [state, dispatch] = useReducer(reducer, initial);
  // Late results from a session the user has since abandoned are ignored.
  const run = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;

  const edit = useCallback((patch: LandingEdit) => dispatch({ type: "edit", ...patch }), []);

  const prepare = useCallback(
    async (input: LessonInput) => {
      const id = ++run.current;
      dispatch({ type: "prepare/start" });
      try {
        const { session, source, fallbackReason } = await engine.prepareSession(input);
        if (id === run.current) dispatch({ type: "prepare/done", session, source, fallbackReason });
      } catch (e) {
        if (id === run.current) dispatch({ type: "prepare/fail", error: describeError(e) });
      }
    },
    [engine],
  );

  const startPractice = useCallback(() => {
    const { session } = stateRef.current;
    if (session) dispatch({ type: "practice/start", currentId: engine.nextQuestion(session)?.id ?? null });
  }, [engine]);

  const setDraft = useCallback((id: string, text: string) => dispatch({ type: "draft", id, text }), []);

  const submitAnswer = useCallback(async () => {
    const { session, currentId, drafts, evaluating } = stateRef.current;
    if (!session || !currentId || evaluating) return;
    const id = run.current;
    dispatch({ type: "evaluate/start" });
    try {
      const result = await engine.evaluateAnswer(session, currentId, drafts[currentId] ?? "");
      if (id === run.current) dispatch({ type: "evaluate/done", session: result.session });
    } catch (e) {
      if (id === run.current) dispatch({ type: "evaluate/fail", error: describeError(e) });
    }
  }, [engine]);

  const next = useCallback(() => {
    const { session } = stateRef.current;
    if (session) dispatch({ type: "next", currentId: engine.nextQuestion(session)?.id ?? null });
  }, [engine]);

  return {
    state,
    edit,
    prepare,
    startPractice,
    setDraft,
    submitAnswer,
    next,
    showSummary: useCallback(() => dispatch({ type: "summary" }), []),
    review: useCallback((id: string | null) => dispatch({ type: "review", id }), []),
    dismissError: useCallback(() => dispatch({ type: "dismissError" }), []),
    restart: useCallback(() => {
      run.current++;
      dispatch({ type: "reset" });
    }, []),
  };
}
