import type { Session, SourceValue } from "../types/learning";
import { Button, Card, Chip, FallbackNote, SourceBadge } from "./ui";

interface Props {
  session: Session;
  source: SourceValue;
  fallbackReason?: string | null;
  onStart: () => void;
}

export function OverviewScreen({ session, source, fallbackReason, onStart }: Props) {
  const { lesson, questions } = session;
  const names = new Map(lesson.concepts.map((c) => [c.id, c.name]));

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900">{lesson.title}</h1>
          <SourceBadge source={source} prefix="Prepared" />
        </div>
        <FallbackNote reason={fallbackReason} />
        {lesson.video && (
          <div className="space-y-1 text-sm text-slate-700" data-testid="video-note">
            <p>
              Video analysis always runs in the cloud. The video was analysed once; your answers are graded against the notes
              below, not against the video.
            </p>
            <a href={lesson.video.url} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-700 underline">
              Watch on YouTube
            </a>
          </div>
        )}
        <p className="text-slate-600">
          {lesson.concepts.length} key concepts and {questions.length} question{questions.length === 1 ? "" : "s"} ready.
        </p>
      </header>

      {lesson.truncated && (
        <div role="note" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Your text was long, so only the first {lesson.content.length.toLocaleString()} of{" "}
          {lesson.originalLength.toLocaleString()} characters were used to fit the on-device model. Questions cover that
          part only.
        </div>
      )}

      <Card>
        <h2 className="text-lg font-semibold text-slate-900">Key concepts</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {lesson.concepts.map((c) => (
            <li key={c.id} className="rounded-lg bg-slate-50 p-3">
              <p className="font-medium text-slate-900">{c.name}</p>
              <p className="text-sm text-slate-600">{c.summary}</p>
              {c.explanation && <p className="mt-1 text-sm text-slate-700">{c.explanation}</p>}
            </li>
          ))}
        </ul>
      </Card>

      {lesson.details && lesson.details.length > 0 && (
        <Card>
          <h2 className="text-lg font-semibold text-slate-900">Important details</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-800">
            {lesson.details.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="text-lg font-semibold text-slate-900">Your questions</h2>
        <p className="text-sm text-slate-600">The order adapts to how you answer.</p>
        <ol className="mt-3 space-y-3">
          {questions.map((q, i) => (
            <li key={q.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-500">Q{i + 1}</span>
                <Chip>{q.type}</Chip>
                <Chip>{q.difficulty}</Chip>
              </div>
              <p className="mt-1 text-slate-900">{q.prompt}</p>
              <p className="mt-1 text-xs text-slate-500">Tests: {q.conceptIds.map((id) => names.get(id)).join(", ")}</p>
            </li>
          ))}
        </ol>
      </Card>

      <Button onClick={onStart}>Start answering</Button>
    </div>
  );
}
