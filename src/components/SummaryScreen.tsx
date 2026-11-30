import { summarize } from "../learning";
import type { Session, SourceValue, TrendValue } from "../types/learning";
import { Button, Card, Chip, FallbackNote, ScoreBar, SourceBadge } from "./ui";

const TREND: Record<TrendValue, string> = {
  improving: "Improving: your later answers scored higher than your earlier ones.",
  steady: "Steady: your scores stayed about the same.",
  declining: "Declining: later answers scored lower. Review the model answers below.",
  "insufficient-data": "Answer at least two questions to see a trend.",
};

const SOURCE_ORDER: SourceValue[] = ["on_device", "in_cloud", "unknown"];

export function SummaryScreen({ session, onRestart }: { session: Session; onRestart: () => void }) {
  const s = summarize(session);
  const questions = new Map(session.questions.map((q) => [q.id, q]));
  const counts = SOURCE_ORDER.map((src) => ({ src, n: session.records.filter((r) => r.source === src).length })).filter((c) => c.n);

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-slate-900">{s.complete ? "Session complete" : "Session summary"}</h1>
        <p className="text-slate-600">{session.lesson.title}</p>
      </header>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Overall performance</h2>
        {s.averageScore === null ? (
          <p className="text-slate-600">No answers yet.</p>
        ) : (
          <>
            <p className="text-4xl font-bold text-slate-900 tabular-nums">
              {s.averageScore}
              <span className="text-lg font-medium text-slate-500">/100 average</span>
            </p>
            <p className="text-sm text-slate-700">
              {s.answered} of {s.total} answered · current level: <strong className="capitalize">{s.difficulty}</strong>
            </p>
            <p className="text-sm text-slate-700">{TREND[s.trend]}</p>
          </>
        )}
        {counts.length > 0 && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
            Evaluated:
            {counts.map((c) => (
              <span key={c.src} className="inline-flex items-center gap-1">
                <SourceBadge source={c.src} /> ×{c.n}
              </span>
            ))}
          </p>
        )}
      </Card>

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">Concept mastery</h2>
        {s.concepts.map((c) => (
          <ScoreBar key={c.conceptId} label={c.name} value={c.score} />
        ))}
        {s.weakConcepts.length > 0 && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            Focus next on: <strong>{s.weakConcepts.map((c) => c.name).join(", ")}</strong>
          </p>
        )}
      </Card>

      {s.misconceptions.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-slate-900">Misconceptions to fix</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-800">
            {s.misconceptions.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="text-lg font-semibold text-slate-900">Your answers</h2>
        <ul className="mt-3 space-y-3">
          {session.records.map((r, i) => {
            const q = questions.get(r.questionId);
            return (
              <li key={r.questionId}>
                <details className="rounded-lg border border-slate-200 p-3">
                  <summary className="cursor-pointer text-slate-900">
                    <span className="font-medium">Q{i + 1}</span> · {q?.prompt} ·{" "}
                    <span className="tabular-nums">{r.evaluation.overall}/100</span>
                  </summary>
                  <div className="mt-3 space-y-2 text-sm text-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      {q && <Chip>{q.type}</Chip>}
                      {q && <Chip>{q.difficulty}</Chip>}
                      <SourceBadge source={r.source} />
                    </div>
                    <FallbackNote reason={r.fallbackReason} />
                    <p>
                      <strong>Your answer:</strong> {r.answer}
                    </p>
                    <p>
                      <strong>Model answer:</strong> {r.evaluation.improvedExplanation}
                    </p>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </Card>

      <Button onClick={onRestart}>Start a new session</Button>
    </div>
  );
}
