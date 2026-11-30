import { MAX_ANSWER_CHARS } from "../learning";
import type { Question, Session } from "../types/learning";
import type { UiError } from "../utils/uiError";
import { Button, Card, Chip, ErrorNotice, Spinner } from "./ui";

interface Props {
  session: Session;
  question: Question;
  draft: string;
  evaluating: boolean;
  error: UiError | null;
  onDraft: (text: string) => void;
  onSubmit: () => void;
  onReview: (questionId: string) => void;
  onDismissError: () => void;
}

export function QuestionScreen({ session, question, draft, evaluating, error, onDraft, onSubmit, onReview, onDismissError }: Props) {
  const answeredIds = session.records.map((r) => r.questionId);
  const number = answeredIds.length + 1;
  const length = draft.trim().length;
  const tooLong = length > MAX_ANSWER_CHARS;
  const names = new Map(session.lesson.concepts.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold text-slate-900">
            Question {number} of {session.questions.length}
          </h1>
          <div className="flex gap-2">
            <Chip>{question.type}</Chip>
            <Chip>{question.difficulty}</Chip>
          </div>
        </div>
        <nav aria-label="Answered questions" className="flex flex-wrap gap-2">
          {answeredIds.map((id, i) => (
            <button
              key={id}
              type="button"
              onClick={() => onReview(id)}
              className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
              aria-label={`Review feedback for question ${i + 1}`}
            >
              Review Q{i + 1}
            </button>
          ))}
        </nav>
      </header>

      <Card className="space-y-4">
        <p className="text-lg text-slate-900">{question.prompt}</p>
        <p className="text-xs text-slate-500">Tests: {question.conceptIds.map((id) => names.get(id)).join(", ")}</p>

        {error && <ErrorNotice error={error} onDismiss={onDismissError} />}

        <form
          aria-busy={evaluating}
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!evaluating && length > 0 && !tooLong) onSubmit();
          }}
        >
          <label htmlFor="answer" className="block text-sm font-medium text-slate-800">
            Your answer
          </label>
          <textarea
            id="answer"
            value={draft}
            disabled={evaluating}
            onChange={(e) => onDraft(e.target.value)}
            rows={7}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-50"
            placeholder="Explain your thinking: why, not just what."
            aria-describedby="answer-help"
          />
          <p id="answer-help" className={`text-sm tabular-nums ${tooLong ? "text-rose-700" : "text-slate-600"}`}>
            {length.toLocaleString()} / {MAX_ANSWER_CHARS.toLocaleString()} characters
          </p>
          {evaluating ? (
            <Spinner label="Evaluating your answer… on-device models can take a little while." />
          ) : (
            <Button type="submit" disabled={length === 0 || tooLong}>
              {error ? "Retry evaluation" : "Submit answer"}
            </Button>
          )}
        </form>
      </Card>
    </div>
  );
}
