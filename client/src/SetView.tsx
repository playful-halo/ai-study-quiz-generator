import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { fmtDate, shuffle, type Flashcard, type QuizQuestion, type SetData } from "./lib";

const FIELDS = actionFields<typeof Actions>();

type Tab = "cards" | "quiz" | "notes";

export function SetView({
  setId,
  onBack,
}: {
  setId: number;
  onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["set", setId],
    queryFn: () => api.getSet({ id: setId }),
  });
  const [tab, setTab] = useState<Tab>("cards");

  if (query.isPending) {
    return <p className="py-16 text-center text-[var(--dim)]">Loading study set…</p>;
  }
  if (query.error || !query.data) {
    return (
      <div className="py-16 text-center">
        <p className="text-[var(--bad)]">Couldn't load this study set.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-medium text-[var(--on-accent)]"
        >
          Back to library
        </button>
      </div>
    );
  }

  const data = query.data;
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["set", setId] });
    void queryClient.invalidateQueries({ queryKey: ["sets"] });
  };

  return (
    <div>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-full py-2 pr-3 font-medium text-[var(--accent)]"
      >
        <ArrowLeft size={18} aria-hidden /> Library
      </button>

      <h1 className="font-serif-display mt-1 text-3xl font-bold leading-tight text-[var(--text)]">
        {data.set.title}
      </h1>
      {data.set.summary && (
        <p className="mt-2 max-w-2xl leading-relaxed text-[var(--dim)]">{data.set.summary}</p>
      )}
      {data.set.topics.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {data.set.topics.map((topic) => (
            <span
              key={topic}
              className="rounded-full bg-[var(--surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
            >
              {topic}
            </span>
          ))}
        </div>
      )}
      <p className="mt-3 text-sm text-[var(--dim)]">
        {data.cards.length} flashcards · {data.questions.length} quiz questions ·{" "}
        {data.set.difficulty} difficulty
        {data.set.sourceName ? ` · from ${data.set.sourceName}` : ""} ·{" "}
        {fmtDate(data.set.createdAt)}
      </p>

      <div
        role="tablist"
        aria-label="Study modes"
        className="mt-5 grid grid-cols-3 gap-1 rounded-2xl bg-[var(--surface-alt)] p-1"
      >
        {(
          [
            { key: "cards", label: "Flashcards", icon: Layers },
            { key: "quiz", label: "Quiz", icon: ListChecks },
            { key: "notes", label: "Notes", icon: BookOpen },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-sm font-semibold ${
              tab === key
                ? "bg-[var(--surface)] text-[var(--accent)] shadow-sm"
                : "text-[var(--dim)]"
            }`}
          >
            <Icon size={16} aria-hidden /> {label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === "cards" && (
          <FlashcardsTab data={data} invalidate={invalidate} goNotes={() => setTab("notes")} />
        )}
        {tab === "quiz" && (
          <QuizTab data={data} invalidate={invalidate} goNotes={() => setTab("notes")} />
        )}
        {tab === "notes" && <NotesTab data={data} invalidate={invalidate} onDeleted={onBack} />}
      </div>
    </div>
  );
}

/* ---------------- Flashcards ---------------- */

type CardFilter = "all" | "learning" | "known";

function FlashcardsTab({
  data,
  invalidate,
  goNotes,
}: {
  data: SetData;
  invalidate: () => void;
  goNotes: () => void;
}) {
  const [filter, setFilter] = useState<CardFilter>("all");
  const [order, setOrder] = useState<number[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  const knownCount = data.cards.filter((c) => c.known).length;

  const deck = useMemo(() => {
    const filtered = data.cards.filter((c) =>
      filter === "all" ? true : filter === "known" ? c.known : !c.known,
    );
    if (!order) return filtered;
    const byId = new Map(filtered.map((c) => [c.id, c]));
    const ordered = order
      .map((id) => byId.get(id))
      .filter((c): c is Flashcard => c !== undefined);
    const rest = filtered.filter((c) => !order.includes(c.id));
    return [...ordered, ...rest];
  }, [data.cards, filter, order]);

  const safeIndex = deck.length ? Math.min(index, deck.length - 1) : 0;
  const card = deck[safeIndex];

  const markKnown = useMutation({
    mutationFn: (args: { cardId: number; known: boolean }) => api.setCardKnown(args),
    onSuccess: invalidate,
    onError: (error) => setNotice(error.message),
  });
  const deleteCard = useMutation({
    mutationFn: (cardId: number) => api.deleteCard({ cardId }),
    onSuccess: () => {
      setNotice("Card deleted.");
      invalidate();
    },
    onError: (error) => setNotice(error.message),
  });

  if (data.cards.length === 0) {
    return (
      <EmptyState
        message="No flashcards in this set yet."
        actionLabel="Generate flashcards"
        onAction={goNotes}
      />
    );
  }

  const move = (delta: number) => {
    setFlipped(false);
    setIndex((i) => {
      const next = Math.min(Math.max(i + delta, 0), deck.length - 1);
      return next;
    });
  };

  const mark = (known: boolean) => {
    if (!card) return;
    markKnown.mutate({ cardId: card.id, known });
    setFlipped(false);
    if (safeIndex < deck.length - 1) setIndex(safeIndex + 1);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1" role="group" aria-label="Filter flashcards">
          {(
            [
              { key: "all", label: `All (${data.cards.length})` },
              { key: "learning", label: `Still learning (${data.cards.length - knownCount})` },
              { key: "known", label: `Known (${knownCount})` },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => {
                setFilter(key);
                setIndex(0);
                setFlipped(false);
              }}
              className={`rounded-full px-3 py-1.5 text-sm font-medium ${
                filter === key
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "bg-[var(--surface)] text-[var(--dim)] ring-1 ring-[var(--border)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setOrder(shuffle(data.cards.map((c) => c.id)));
            setIndex(0);
            setFlipped(false);
            setNotice("Deck shuffled.");
          }}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1.5 text-sm font-medium text-[var(--accent)] ring-1 ring-[var(--border)]"
        >
          <Shuffle size={15} aria-hidden /> Shuffle
        </button>
      </div>

      <div
        className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--surface-alt)]"
        role="progressbar"
        aria-label="Cards known"
        aria-valuenow={knownCount}
        aria-valuemin={0}
        aria-valuemax={data.cards.length}
      >
        <div
          className="h-full rounded-full bg-[var(--good)] transition-all"
          style={{ width: `${data.cards.length ? (knownCount / data.cards.length) * 100 : 0}%` }}
        />
      </div>
      <p className="mt-1.5 text-sm text-[var(--dim)]">
        {knownCount} of {data.cards.length} known
      </p>

      {notice && (
        <p role="status" className="mt-3 text-sm text-[var(--dim)]">
          {notice}
        </p>
      )}

      {card ? (
        <>
          <p className="mt-5 text-center text-sm font-medium text-[var(--dim)]">
            Card {safeIndex + 1} of {deck.length}
            {card.known ? " · known" : ""}
          </p>
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? "Show card front" : "Flip card to see the answer"}
            className="ruled mt-2 flex min-h-64 w-full flex-col items-center justify-center rounded-3xl bg-[var(--surface)] px-6 py-10 text-center shadow-sm ring-1 ring-[var(--border)]"
          >
            <span
              key={flipped ? "back" : "front"}
              className="flip-in font-serif-display text-2xl leading-snug text-[var(--text)]"
            >
              {flipped ? card.back : card.front}
            </span>
            <span className="mt-6 text-xs font-semibold uppercase tracking-widest text-[var(--amber)]">
              {flipped ? "Answer — tap to flip back" : "Tap to reveal answer"}
            </span>
          </button>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => mark(false)}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--bad-bg)] px-4 py-3 font-semibold text-[var(--bad)]"
            >
              <RotateCcw size={17} aria-hidden /> Still learning
            </button>
            <button
              type="button"
              onClick={() => mark(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--good-bg)] px-4 py-3 font-semibold text-[var(--good)]"
            >
              <Check size={17} aria-hidden /> I know this
            </button>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => move(-1)}
              disabled={safeIndex === 0}
              className="inline-flex items-center gap-1 rounded-full px-3 py-2 font-medium text-[var(--accent)] disabled:opacity-35"
            >
              <ChevronLeft size={18} aria-hidden /> Previous
            </button>
            <button
              type="button"
              onClick={() => move(1)}
              disabled={safeIndex >= deck.length - 1}
              className="inline-flex items-center gap-1 rounded-full px-3 py-2 font-medium text-[var(--accent)] disabled:opacity-35"
            >
              Next <ChevronRight size={18} aria-hidden />
            </button>
          </div>
        </>
      ) : (
        <p className="mt-8 rounded-2xl bg-[var(--surface)] px-5 py-8 text-center text-[var(--dim)] ring-1 ring-[var(--border)]">
          {filter === "known"
            ? "No cards marked known yet — flip a card and tap “I know this”."
            : "Every card is marked known. Switch to All to review them again."}
        </p>
      )}

      <h2 className="mt-10 text-lg font-bold text-[var(--text)]">All flashcards</h2>
      <ul className="mt-3 divide-y divide-[var(--border)] rounded-2xl bg-[var(--surface)] px-4 ring-1 ring-[var(--border)]">
        {data.cards.map((c) => (
          <li key={c.id} className="py-3.5">
            {editingId === c.id ? (
              <CardEditor
                card={c}
                onDone={() => {
                  setEditingId(null);
                  invalidate();
                }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                    c.known
                      ? "bg-[var(--good-bg)] text-[var(--good)]"
                      : "bg-[var(--surface-alt)] text-[var(--dim)]"
                  }`}
                >
                  {c.known ? "Known" : "Learning"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium leading-snug text-[var(--text)]">{c.front}</p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">{c.back}</p>
                </div>
                <button
                  type="button"
                  aria-label={`Edit card: ${c.front}`}
                  onClick={() => setEditingId(c.id)}
                  className="shrink-0 rounded-full p-2 text-[var(--dim)]"
                >
                  <Pencil size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`Delete card: ${c.front}`}
                  onClick={() => deleteCard.mutate(c.id)}
                  className="shrink-0 rounded-full p-2 text-[var(--bad)]"
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function CardEditor({
  card,
  onDone,
  onCancel,
}: {
  card: Flashcard;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [front, setFront] = useState(card.front);
  const [back, setBack] = useState(card.back);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => api.updateCard({ cardId: card.id, front: front.trim(), back: back.trim() }),
    onSuccess: onDone,
    onError: (e) => setError(e.message),
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!front.trim() || !back.trim()) {
          setError("Both sides of the card need text.");
          return;
        }
        save.mutate();
      }}
    >
      <label className="block text-sm font-medium text-[var(--text)]" htmlFor={`front-${card.id}`}>
        Front
      </label>
      <textarea
        {...FIELDS.updateCard.front}
        id={`front-${card.id}`}
        value={front}
        onChange={(e) => setFront(e.target.value)}
        rows={2}
        className="mt-1 w-full rounded-xl bg-[var(--bg)] px-3 py-2 text-[var(--text)] ring-1 ring-[var(--border)]"
      />
      <label
        className="mt-3 block text-sm font-medium text-[var(--text)]"
        htmlFor={`back-${card.id}`}
      >
        Back
      </label>
      <textarea
        {...FIELDS.updateCard.back}
        id={`back-${card.id}`}
        value={back}
        onChange={(e) => setBack(e.target.value)}
        rows={3}
        className="mt-1 w-full rounded-xl bg-[var(--bg)] px-3 py-2 text-[var(--text)] ring-1 ring-[var(--border)]"
      />
      {error && <p className="mt-2 text-sm text-[var(--bad)]">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={save.isPending}
          className="rounded-full bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          {save.isPending ? "Saving…" : "Save card"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-full px-4 py-2 font-medium text-[var(--dim)]"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/* ---------------- Quiz ---------------- */

type Reveal = { correct: boolean; correctIndex: number; explanation: string };
type AttemptResult = {
  score: number;
  total: number;
  results: { questionId: number; correct: boolean; correctIndex: number; explanation: string }[];
};

function QuizTab({
  data,
  invalidate,
  goNotes,
}: {
  data: SetData;
  invalidate: () => void;
  goNotes: () => void;
}) {
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const [order, setOrder] = useState<QuizQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [error, setError] = useState("");

  const check = useMutation({
    mutationFn: (args: { questionId: number; choice: number }) => api.checkAnswer(args),
    onSuccess: (r) => setReveal(r),
    onError: (e) => setError(e.message),
  });
  const submit = useMutation({
    mutationFn: (payload: { questionId: number; choice: number }[]) =>
      api.submitAttempt({ setId: data.set.id, answers: payload }),
    onSuccess: (r) => {
      setResult(r);
      setPhase("done");
      invalidate();
    },
    onError: (e) => setError(e.message),
  });

  if (data.questions.length === 0) {
    return (
      <EmptyState
        message="No quiz questions in this set yet."
        actionLabel="Generate quiz questions"
        onAction={goNotes}
      />
    );
  }

  const best = data.attempts.length
    ? Math.max(...data.attempts.map((a) => Math.round((a.score / a.total) * 100)))
    : null;

  const start = () => {
    setOrder(shuffle(data.questions));
    setIndex(0);
    setAnswers({});
    setReveal(null);
    setResult(null);
    setError("");
    setPhase("running");
  };

  if (phase === "idle") {
    return (
      <div className="rounded-3xl bg-[var(--surface)] px-6 py-8 text-center ring-1 ring-[var(--border)]">
        <ListChecks size={36} className="mx-auto text-[var(--accent)]" aria-hidden />
        <h2 className="font-serif-display mt-3 text-2xl font-bold text-[var(--text)]">
          {data.questions.length}-question practice quiz
        </h2>
        <p className="mx-auto mt-2 max-w-md leading-relaxed text-[var(--dim)]">
          Questions come in shuffled order. You get instant feedback with an explanation after
          each answer, and your score is saved.
        </p>
        {best !== null && (
          <p className="mt-3 inline-flex items-center gap-1.5 font-semibold text-[var(--amber)]">
            <Trophy size={16} aria-hidden /> Best score so far: {best}%
          </p>
        )}
        <div>
          <button
            type="button"
            onClick={start}
            className="mt-5 rounded-full bg-[var(--accent)] px-7 py-3 text-base font-semibold text-[var(--on-accent)]"
          >
            Start quiz
          </button>
        </div>
        {data.attempts.length > 0 && (
          <div className="mx-auto mt-7 max-w-sm text-left">
            <h3 className="text-sm font-bold uppercase tracking-wide text-[var(--dim)]">
              Recent attempts
            </h3>
            <ul className="mt-2 divide-y divide-[var(--border)]">
              {data.attempts.map((a) => (
                <li key={a.id} className="flex justify-between py-2 text-sm">
                  <span className="text-[var(--dim)]">{fmtDate(a.createdAt)}</span>
                  <span className="font-semibold text-[var(--text)]">
                    {a.score}/{a.total} · {Math.round((a.score / a.total) * 100)}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  if (phase === "done" && result) {
    const pct = Math.round((result.score / result.total) * 100);
    const verdict =
      pct >= 90
        ? "Excellent — you have this material down."
        : pct >= 70
          ? "Strong work. Review the misses below and you'll be set."
          : pct >= 50
            ? "Getting there. Flip the flashcards for the topics you missed, then retake."
            : "Tough round. Study the flashcards first, then come back for another run.";
    const byId = new Map(data.questions.map((q) => [q.id, q]));
    return (
      <div>
        <div className="rounded-3xl bg-[var(--surface)] px-6 py-8 text-center ring-1 ring-[var(--border)]">
          <p className="font-serif-display text-6xl font-bold text-[var(--accent)]">{pct}%</p>
          <p className="mt-2 text-lg font-semibold text-[var(--text)]">
            {result.score} of {result.total} correct
          </p>
          <p className="mx-auto mt-1 max-w-md text-[var(--dim)]">{verdict}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={start}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-6 py-3 font-semibold text-[var(--on-accent)]"
            >
              <RotateCcw size={17} aria-hidden /> Retake quiz
            </button>
            <button
              type="button"
              onClick={() => setPhase("idle")}
              className="rounded-full bg-[var(--surface-alt)] px-6 py-3 font-semibold text-[var(--text)]"
            >
              Quiz home
            </button>
          </div>
        </div>

        <h2 className="mt-8 text-lg font-bold text-[var(--text)]">Review your answers</h2>
        <ol className="mt-3 space-y-3">
          {result.results.map((r, i) => {
            const question = byId.get(r.questionId);
            if (!question) return null;
            const yourChoice = answers[r.questionId];
            return (
              <li
                key={r.questionId}
                className="rounded-2xl bg-[var(--surface)] px-5 py-4 ring-1 ring-[var(--border)]"
              >
                <p className="flex items-start gap-2 font-medium leading-snug text-[var(--text)]">
                  <span
                    className={`mt-0.5 shrink-0 rounded-full p-1 ${
                      r.correct
                        ? "bg-[var(--good-bg)] text-[var(--good)]"
                        : "bg-[var(--bad-bg)] text-[var(--bad)]"
                    }`}
                  >
                    {r.correct ? <Check size={14} aria-hidden /> : <X size={14} aria-hidden />}
                  </span>
                  <span>
                    {i + 1}. {question.question}
                  </span>
                </p>
                {!r.correct && yourChoice !== undefined && (
                  <p className="mt-2 pl-8 text-sm text-[var(--bad)]">
                    Your answer: {question.options[yourChoice]}
                  </p>
                )}
                <p className="mt-1 pl-8 text-sm font-medium text-[var(--good)]">
                  Correct answer: {question.options[r.correctIndex]}
                </p>
                {r.explanation && (
                  <p className="mt-1.5 pl-8 text-sm leading-relaxed text-[var(--dim)]">
                    {r.explanation}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  const question = order[index];
  if (!question) {
    return (
      <div className="py-10 text-center">
        <button
          type="button"
          onClick={start}
          className="rounded-full bg-[var(--accent)] px-6 py-3 font-semibold text-[var(--on-accent)]"
        >
          Start quiz
        </button>
      </div>
    );
  }
  const chosen = answers[question.id];
  const isLast = index === order.length - 1;
  const correctSoFar = Object.keys(answers).length;

  const choose = (choice: number) => {
    if (reveal || check.isPending) return;
    setAnswers((prev) => ({ ...prev, [question.id]: choice }));
    setError("");
    check.mutate({ questionId: question.id, choice });
  };

  const next = () => {
    if (isLast) {
      const payload = order
        .filter((q) => answers[q.id] !== undefined)
        .map((q) => ({ questionId: q.id, choice: answers[q.id] as number }));
      submit.mutate(payload);
    } else {
      setIndex(index + 1);
      setReveal(null);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between text-sm font-medium text-[var(--dim)]">
        <span>
          Question {index + 1} of {order.length}
        </span>
        <span>{correctSoFar} answered</span>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-alt)]"
        role="progressbar"
        aria-label="Quiz progress"
        aria-valuenow={index + (reveal ? 1 : 0)}
        aria-valuemin={0}
        aria-valuemax={order.length}
      >
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-all"
          style={{ width: `${((index + (reveal ? 1 : 0)) / order.length) * 100}%` }}
        />
      </div>

      <h2 className="font-serif-display mt-6 text-2xl font-bold leading-snug text-[var(--text)]">
        {question.question}
      </h2>

      <div className="mt-5 space-y-2.5" role="group" aria-label="Answer options">
        {question.options.map((option, i) => {
          const letter = "ABCD"[i] ?? "";
          let classes = "bg-[var(--surface)] text-[var(--text)] ring-[var(--border)]";
          if (reveal && i === reveal.correctIndex) {
            classes = "bg-[var(--good-bg)] text-[var(--text)] ring-[var(--good)]";
          } else if (reveal && i === chosen && !reveal.correct) {
            classes = "bg-[var(--bad-bg)] text-[var(--text)] ring-[var(--bad)]";
          } else if (!reveal && i === chosen) {
            classes = "bg-[var(--surface-alt)] text-[var(--text)] ring-[var(--accent)]";
          }
          return (
            <button
              key={i}
              type="button"
              onClick={() => choose(i)}
              disabled={Boolean(reveal) || check.isPending}
              aria-label={`Option ${letter}: ${option}`}
              className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3.5 text-left ring-1 transition ${classes}`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-alt)] text-sm font-bold text-[var(--accent)]">
                {letter}
              </span>
              <span className="flex-1 leading-snug">{option}</span>
              {reveal && i === reveal.correctIndex && (
                <Check size={19} className="shrink-0 text-[var(--good)]" aria-hidden />
              )}
              {reveal && i === chosen && !reveal.correct && (
                <X size={19} className="shrink-0 text-[var(--bad)]" aria-hidden />
              )}
            </button>
          );
        })}
      </div>

      {check.isPending && <p className="mt-4 text-sm text-[var(--dim)]">Checking…</p>}
      {error && (
        <p role="alert" className="mt-4 text-sm font-medium text-[var(--bad)]">
          {error}
        </p>
      )}

      {reveal && (
        <div
          className={`mt-5 rounded-2xl px-5 py-4 ${
            reveal.correct ? "bg-[var(--good-bg)]" : "bg-[var(--bad-bg)]"
          }`}
          role="status"
        >
          <p
            className={`font-bold ${reveal.correct ? "text-[var(--good)]" : "text-[var(--bad)]"}`}
          >
            {reveal.correct ? "Correct!" : "Not quite."}
          </p>
          {reveal.explanation && (
            <p className="mt-1 leading-relaxed text-[var(--text)]">{reveal.explanation}</p>
          )}
          <button
            type="button"
            onClick={next}
            disabled={submit.isPending}
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-6 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50"
          >
            {submit.isPending ? "Scoring…" : isLast ? "See my score" : "Next question"}
            {!isLast && <ChevronRight size={17} aria-hidden />}
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setPhase("idle")}
        className="mt-6 rounded-full px-3 py-2 text-sm font-medium text-[var(--dim)]"
      >
        Quit quiz
      </button>
    </div>
  );
}

/* ---------------- Notes / manage ---------------- */

function NotesTab({
  data,
  invalidate,
  onDeleted,
}: {
  data: SetData;
  invalidate: () => void;
  onDeleted: () => void;
}) {
  const [title, setTitle] = useState(data.set.title);
  const [moreCards, setMoreCards] = useState(5);
  const [moreQuestions, setMoreQuestions] = useState(5);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  const rename = useMutation({
    mutationFn: () => api.renameSet({ id: data.set.id, title: title.trim() }),
    onSuccess: () => {
      setNotice("Title saved.");
      invalidate();
    },
    onError: (e) => setError(e.message),
  });
  const generateMore = useMutation({
    mutationFn: () =>
      api.generateMore({
        setId: data.set.id,
        cardCount: moreCards,
        questionCount: moreQuestions,
      }),
    onSuccess: (r) => {
      setNotice(
        `Added ${r.addedCards} flashcards and ${r.addedQuestions} quiz questions.`,
      );
      invalidate();
    },
    onError: (e) => setError(e.message),
  });
  const deleteSet = useMutation({
    mutationFn: () => api.deleteSet({ id: data.set.id }),
    onSuccess: () => {
      invalidate();
      onDeleted();
    },
    onError: (e) => setError(e.message),
  });
  const deleteQuestion = useMutation({
    mutationFn: (questionId: number) => api.deleteQuestion({ questionId }),
    onSuccess: () => {
      setNotice("Question deleted.");
      invalidate();
    },
    onError: (e) => setError(e.message),
  });

  return (
    <div className="space-y-8">
      {notice && (
        <p role="status" className="rounded-2xl bg-[var(--good-bg)] px-4 py-3 font-medium text-[var(--good)]">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl bg-[var(--bad-bg)] px-4 py-3 font-medium text-[var(--bad)]">
          {error}
        </p>
      )}

      <section aria-labelledby="more-heading">
        <h2 id="more-heading" className="text-lg font-bold text-[var(--text)]">
          Generate more from these notes
        </h2>
        <p className="mt-1 text-sm text-[var(--dim)]">
          New items avoid repeating what's already in the set.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <CountSelect
            id="more-cards"
            label="Add flashcards"
            value={moreCards}
            onChange={setMoreCards}
          />
          <CountSelect
            id="more-questions"
            label="Add quiz questions"
            value={moreQuestions}
            onChange={setMoreQuestions}
          />
        </div>
        <button
          type="button"
          disabled={generateMore.isPending || (moreCards === 0 && moreQuestions === 0)}
          onClick={() => {
            setNotice("");
            setError("");
            generateMore.mutate();
          }}
          className="mt-4 inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-6 py-3 font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          <Sparkles size={17} aria-hidden />
          {generateMore.isPending ? "Generating… this can take a moment" : "Generate more"}
        </button>
      </section>

      <section aria-labelledby="source-heading">
        <div className="flex items-center justify-between gap-3">
          <h2 id="source-heading" className="text-lg font-bold text-[var(--text)]">
            Source notes
          </h2>
          <button
            type="button"
            onClick={() => setShowNotes((s) => !s)}
            aria-expanded={showNotes}
            className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--accent)] ring-1 ring-[var(--border)]"
          >
            {showNotes ? "Hide notes" : "Show notes"}
          </button>
        </div>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {data.set.sourceKind === "pdf"
            ? `Extracted from ${data.set.sourceName ?? "your PDF"}`
            : data.set.sourceKind === "file"
              ? `From ${data.set.sourceName ?? "your file"}`
              : "Pasted notes"}{" "}
          · {data.set.sourceText.length.toLocaleString()} characters
        </p>
        {showNotes && (
          <div className="mt-3 max-h-96 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-[var(--surface)] px-5 py-4 leading-relaxed text-[var(--text)] ring-1 ring-[var(--border)]">
            {data.set.sourceText}
          </div>
        )}
      </section>

      {data.questions.length > 0 && (
        <section aria-labelledby="questions-heading">
          <h2 id="questions-heading" className="text-lg font-bold text-[var(--text)]">
            Quiz questions ({data.questions.length})
          </h2>
          <ul className="mt-3 divide-y divide-[var(--border)] rounded-2xl bg-[var(--surface)] px-4 ring-1 ring-[var(--border)]">
            {data.questions.map((q) => (
              <li key={q.id} className="flex items-start gap-3 py-3">
                <p className="flex-1 leading-snug text-[var(--text)]">{q.question}</p>
                <button
                  type="button"
                  aria-label={`Delete question: ${q.question}`}
                  onClick={() => deleteQuestion.mutate(q.id)}
                  className="shrink-0 rounded-full p-2 text-[var(--bad)]"
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="settings-heading">
        <h2 id="settings-heading" className="text-lg font-bold text-[var(--text)]">
          Set settings
        </h2>
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!title.trim()) {
              setError("Give the set a title.");
              return;
            }
            setError("");
            rename.mutate();
          }}
        >
          <div className="min-w-56 flex-1">
            <label htmlFor="set-title" className="text-sm font-medium text-[var(--text)]">
              Title
            </label>
            <input
              {...FIELDS.renameSet.title}
              id="set-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl bg-[var(--surface)] px-3 py-2.5 text-[var(--text)] ring-1 ring-[var(--border)]"
            />
          </div>
          <button
            type="submit"
            disabled={rename.isPending || title.trim() === data.set.title}
            className="rounded-full bg-[var(--surface-alt)] px-5 py-2.5 font-semibold text-[var(--text)] disabled:opacity-50"
          >
            {rename.isPending ? "Saving…" : "Save title"}
          </button>
        </form>

        <div className="mt-8 rounded-2xl bg-[var(--bad-bg)] px-5 py-4">
          <h3 className="font-bold text-[var(--bad)]">Delete this set</h3>
          <p className="mt-1 text-sm text-[var(--text)]">
            Removes its flashcards, quiz questions, and attempt history. This can't be undone.
          </p>
          {confirmDelete ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={deleteSet.isPending}
                onClick={() => deleteSet.mutate()}
                className="rounded-full bg-[var(--bad)] px-5 py-2.5 font-semibold text-white disabled:opacity-50"
              >
                {deleteSet.isPending ? "Deleting…" : "Yes, delete it"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-full bg-[var(--surface)] px-5 py-2.5 font-semibold text-[var(--text)]"
              >
                Keep it
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-5 py-2.5 font-semibold text-[var(--bad)]"
            >
              <Trash2 size={16} aria-hidden /> Delete set
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export function CountSelect({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-[var(--text)]">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full rounded-xl bg-[var(--surface)] px-3 py-2.5 text-[var(--text)] ring-1 ring-[var(--border)]"
      >
        {[0, 5, 10, 15, 20].map((n) => (
          <option key={n} value={n}>
            {n === 0 ? "None" : n}
          </option>
        ))}
      </select>
    </div>
  );
}

function EmptyState({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <div className="rounded-3xl bg-[var(--surface)] px-6 py-10 text-center ring-1 ring-[var(--border)]">
      <p className="text-[var(--dim)]">{message}</p>
      <button
        type="button"
        onClick={onAction}
        className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-6 py-3 font-semibold text-[var(--on-accent)]"
      >
        <Plus size={17} aria-hidden /> {actionLabel}
      </button>
    </div>
  );
}
