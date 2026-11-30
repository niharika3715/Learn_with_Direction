import type { AnswerRecord, Question, Session } from "../types/learning";
import { Button, Card, Chip, FallbackNote, ScoreBar, SourceBadge } from "./ui";

const VERDICT = {
  correct: { label: "Correct", cls: "bg-emerald-100 text-emerald-900" },
  partially_correct: { label: "Partially correct", cls: "bg-amber-100 text-amber-900" },
  incorrect: { label: "Not yet correct", cls: "bg-rose-100 text-rose-900" },
} as const;

interface Props {
  session: Session;
  question: Question;
  record: AnswerRecord;
  /** Primary action, e.g. "Next question" or "See summary". */
  actionLabel: string;
  onAction: () => void;
}

export function FeedbackScreen({ session, question, record, actionLabel, onAction }: Props) {
  const { evaluation: e } = record;
  const names = new Map(session.lesson.concepts.map((c) => [c.id, c.name]));
  const number = session.questions.findIndex((q) => q.id === question.id) + 1;
  const verdict = VERDICT[e.verdict];

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold text-slate-900">Feedback</h1>
          <span className={`rounded-full px-3 py-0.5 text-sm font-semibold ${verdict.cls}`}>{verdict.label}</span>
          <SourceBadge source={record.source} prefix="Evaluated" />
        </div>
        <FallbackNote reason={record.fallbackReason} />
        <div className="flex flex-wrap items-center gap-2">
          <Chip>{question.type}</Chip>
          <Chip>{question.difficulty}</Chip>
        </div>
        <p className="text-slate-800">{question.prompt}</p>
      </header>

      <Card className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Scores</h2>
          <p className="text-sm text-slate-600">
            Overall <strong className="text-lg text-slate-900 tabular-nums">{e.overall}</strong>/100
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <ScoreBar label="Correctness" value={e.scores.correctness} />
          <ScoreBar label="Completeness" value={e.scores.completeness} />
          <ScoreBar label="Reasoning" value={e.scores.reasoning} />
        </div>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold text-slate-900">Missing concepts</h2>
          {e.missingConcepts.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-800">
              {e.missingConcepts.map((id) => (
                <li key={id}>{names.get(id) ?? id}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-slate-600">None. You covered the key concepts.</p>
          )}
        </Card>
        <Card>
          <h2 className="text-lg font-semibold text-slate-900">Misconceptions</h2>
          {e.misconceptions.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-800">
              {e.misconceptions.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-slate-600">None detected.</p>
          )}
        </Card>
      </div>

      <Card>
        <h2 className="text-lg font-semibold text-slate-900">What to do next</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-800">
          {e.feedback.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ol>
      </Card>

      <Card className="border-indigo-200 bg-indigo-50">
        <h2 className="text-lg font-semibold text-indigo-950">Model answer</h2>
        <p className="mt-2 whitespace-pre-wrap text-indigo-950">{e.improvedExplanation}</p>
      </Card>

      <details className="rounded-lg border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-medium text-slate-800">Your answer (Q{number})</summary>
        <p className="mt-2 whitespace-pre-wrap text-slate-700">{record.answer}</p>
      </details>

      <Button onClick={onAction}>{actionLabel}</Button>
    </div>
  );
}
