import { useRef, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  BookOpen,
  FileText,
  FileUp,
  GraduationCap,
  Layers,
  ListChecks,
  Search,
  Sparkles,
  Trash2,
  Trophy,
} from "lucide-react";
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { SetView, CountSelect } from "./SetView";
import {
  MAX_SOURCE_CHARS,
  MIN_SOURCE_CHARS,
  SAMPLE_NOTES,
  fmtDate,
  type Difficulty,
  type SetSummary,
} from "./lib";

const FIELDS = actionFields<typeof Actions>();

type SourceKind = "paste" | "pdf" | "file";

export function App() {
  const [openSetId, setOpenSetId] = useState<number | null>(null);

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-2 sm:px-6">
        {openSetId === null ? (
          <Home onOpen={setOpenSetId} />
        ) : (
          <SetView setId={openSetId} onBack={() => setOpenSetId(null)} />
        )}
      </main>
    </div>
  );
}

function Home({ onOpen }: { onOpen: (id: number) => void }) {
  const query = useQuery({ queryKey: ["sets"], queryFn: () => api.listSets({}) });
  const [search, setSearch] = useState("");

  const sets = query.data?.sets ?? [];
  const stats = query.data?.stats;
  const filtered = sets.filter((set) => {
    const needle = search.trim().toLowerCase();
    if (!needle) return true;
    return (
      set.title.toLowerCase().includes(needle) ||
      set.topics.some((t) => t.toLowerCase().includes(needle))
    );
  });

  return (
    <div>
      <header className="pt-4">
        <h1 className="font-serif-display text-3xl font-bold leading-tight text-[var(--text)] sm:text-4xl">
          Turn your notes into flashcards &amp; quizzes
        </h1>
        <p className="mt-2 max-w-2xl leading-relaxed text-[var(--dim)]">
          Paste lecture notes or upload a PDF. You get a flashcard deck to flip through and a
          scored practice quiz — generated only from your material, saved for your next session.
        </p>
      </header>

      {stats && stats.totalSets > 0 && (
        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Study sets" value={String(stats.totalSets)} />
          <Stat
            label="Cards known"
            value={`${stats.knownCards}/${stats.totalCards}`}
          />
          <Stat label="Quizzes taken" value={String(stats.totalAttempts)} />
          <Stat
            label="Average score"
            value={stats.avgScorePct === null ? "—" : `${stats.avgScorePct}%`}
          />
        </dl>
      )}

      <div className="mt-8 grid items-start gap-10 lg:grid-cols-[1.05fr_1fr]">
        <Composer onCreated={onOpen} />

        <section aria-labelledby="library-heading">
          <div className="flex items-center justify-between gap-3">
            <h2 id="library-heading" className="text-xl font-bold text-[var(--text)]">
              Your library
            </h2>
            {sets.length > 0 && (
              <span className="text-sm text-[var(--dim)]">
                {sets.length} {sets.length === 1 ? "set" : "sets"}
              </span>
            )}
          </div>

          {query.isPending && <p className="mt-4 text-[var(--dim)]">Loading your sets…</p>}
          {query.error && (
            <p role="alert" className="mt-4 font-medium text-[var(--bad)]">
              Couldn't load your library. Pull to refresh or reopen the app.
            </p>
          )}

          {query.data && sets.length === 0 && (
            <div className="mt-4 rounded-3xl bg-[var(--surface)] px-6 py-10 text-center ring-1 ring-[var(--border)]">
              <GraduationCap size={36} className="mx-auto text-[var(--accent)]" aria-hidden />
              <p className="mt-3 font-semibold text-[var(--text)]">No study sets yet</p>
              <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-[var(--dim)]">
                Add your first notes in the composer — or load the sample notes to see how it
                works — and your deck will appear here.
              </p>
            </div>
          )}

          {sets.length > 2 && (
            <div className="relative mt-4">
              <Search
                size={17}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
                aria-hidden
              />
              <input
                type="search"
                aria-label="Search study sets"
                placeholder="Search by title or topic…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-full bg-[var(--surface)] py-2.5 pl-10 pr-4 text-[var(--text)] ring-1 ring-[var(--border)]"
              />
            </div>
          )}

          {sets.length > 0 && filtered.length === 0 && (
            <p className="mt-4 text-[var(--dim)]">No sets match “{search}”.</p>
          )}

          <ul className="mt-4 space-y-3">
            {filtered.map((set) => (
              <SetCard key={set.id} set={set} onOpen={() => onOpen(set.id)} />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-[var(--surface)] px-4 py-3.5 ring-1 ring-[var(--border)]">
      <dd className="font-serif-display text-2xl font-bold text-[var(--accent)]">{value}</dd>
      <dt className="mt-0.5 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">
        {label}
      </dt>
    </div>
  );
}

function SetCard({ set, onOpen }: { set: SetSummary; onOpen: () => void }) {
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const deleteSet = useMutation({
    mutationFn: () => api.deleteSet({ id: set.id }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["sets"] }),
    onError: (e) => setError(e.message),
  });
  const knownPct = set.cardCount ? Math.round((set.knownCount / set.cardCount) * 100) : 0;

  return (
    <li className="rounded-3xl bg-[var(--surface)] px-5 py-4 ring-1 ring-[var(--border)]">
      <div className="flex items-start gap-3">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <span className="font-serif-display block text-lg font-bold leading-snug text-[var(--text)]">
            {set.title}
          </span>
          {set.topics.length > 0 && (
            <span className="mt-1 block truncate text-sm text-[var(--dim)]">
              {set.topics.slice(0, 4).join(" · ")}
            </span>
          )}
        </button>
        <button
          type="button"
          aria-label={`Delete set: ${set.title}`}
          onClick={() => setConfirmDelete((c) => !c)}
          className="shrink-0 rounded-full p-2 text-[var(--dim)]"
        >
          <Trash2 size={17} aria-hidden />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[var(--dim)]">
        <span className="inline-flex items-center gap-1">
          <Layers size={15} aria-hidden /> {set.cardCount} cards
        </span>
        <span className="inline-flex items-center gap-1">
          <ListChecks size={15} aria-hidden /> {set.questionCount} questions
        </span>
        {set.bestScorePct !== null && (
          <span className="inline-flex items-center gap-1 font-semibold text-[var(--amber)]">
            <Trophy size={15} aria-hidden /> Best {set.bestScorePct}%
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          {set.sourceKind === "paste" ? (
            <BookOpen size={15} aria-hidden />
          ) : (
            <FileText size={15} aria-hidden />
          )}
          {set.sourceName ?? (set.sourceKind === "paste" ? "Pasted notes" : "Upload")}
        </span>
        <span>{fmtDate(set.updatedAt)}</span>
      </div>

      {set.cardCount > 0 && (
        <div className="mt-3">
          <div
            className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-alt)]"
            role="progressbar"
            aria-label={`Cards known in ${set.title}`}
            aria-valuenow={set.knownCount}
            aria-valuemin={0}
            aria-valuemax={set.cardCount}
          >
            <div
              className="h-full rounded-full bg-[var(--good)]"
              style={{ width: `${knownPct}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-[var(--dim)]">
            {set.knownCount} of {set.cardCount} cards known
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-[var(--bad)]">
          {error}
        </p>
      )}

      {confirmDelete && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--bad-bg)] px-4 py-3">
          <p className="flex-1 text-sm font-medium text-[var(--text)]">
            Delete “{set.title}” and its progress?
          </p>
          <button
            type="button"
            disabled={deleteSet.isPending}
            onClick={() => deleteSet.mutate()}
            className="rounded-full bg-[var(--bad)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {deleteSet.isPending ? "Deleting…" : "Delete"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(false)}
            className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--text)]"
          >
            Keep
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={onOpen}
        className="mt-3.5 w-full rounded-full bg-[var(--surface-alt)] py-2.5 font-semibold text-[var(--accent)]"
      >
        Study this set
      </button>
    </li>
  );
}

/* ---------------- Composer ---------------- */

function Composer({ onCreated }: { onCreated: (id: number) => void }) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [sourceKind, setSourceKind] = useState<SourceKind>("paste");
  const [sourceName, setSourceName] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>("mixed");
  const [cardCount, setCardCount] = useState(10);
  const [questionCount, setQuestionCount] = useState(10);
  const [error, setError] = useState("");
  const [fileNotice, setFileNotice] = useState("");
  const [extracting, setExtracting] = useState(false);

  const create = useMutation({
    mutationFn: () =>
      api.createSet({
        title: title.trim() || undefined,
        sourceText: notes.trim(),
        sourceKind,
        sourceName,
        difficulty,
        cardCount,
        questionCount,
      }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["sets"] });
      onCreated(result.id);
    },
    onError: (e) => setError(e.message),
  });

  const applyExtracted = (text: string, kind: SourceKind, name: string) => {
    const cleaned = text.replace(/\n{3,}/g, "\n\n").trim();
    if (cleaned.length < MIN_SOURCE_CHARS) {
      setError(
        kind === "pdf"
          ? "That PDF has almost no readable text — it may be scanned images. Paste the text instead."
          : "That file has almost no text in it. Try a different file or paste your notes.",
      );
      return;
    }
    if (cleaned.length > MAX_SOURCE_CHARS) {
      setNotes(cleaned.slice(0, MAX_SOURCE_CHARS));
      setFileNotice(
        `${name} is long, so only the first ${MAX_SOURCE_CHARS.toLocaleString()} characters were loaded. You can trim or edit below.`,
      );
    } else {
      setNotes(cleaned);
      setFileNotice(`Loaded ${name} — ${cleaned.length.toLocaleString()} characters. Edit below if needed.`);
    }
    setSourceKind(kind);
    setSourceName(name);
    setError("");
  };

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setFileNotice("");
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith(".pdf") || file.type === "application/pdf") {
        setExtracting(true);
        const { extractText, getDocumentProxy } = await import("unpdf");
        const buffer = await file.arrayBuffer();
        const pdf = await getDocumentProxy(new Uint8Array(buffer));
        const { text } = await extractText(pdf, { mergePages: true });
        applyExtracted(text, "pdf", file.name);
      } else if (
        lower.endsWith(".txt") ||
        lower.endsWith(".md") ||
        file.type.startsWith("text/")
      ) {
        applyExtracted(await file.text(), "file", file.name);
      } else {
        setError("That file type isn't supported. Upload a PDF, .txt, or .md file — or paste your notes.");
      }
    } catch {
      setError("Couldn't read that file. Try another PDF, or paste the text instead.");
    } finally {
      setExtracting(false);
    }
  };

  const submit = () => {
    setError("");
    if (notes.trim().length < MIN_SOURCE_CHARS) {
      setError(
        `Add a bit more material first — at least a short paragraph (${MIN_SOURCE_CHARS}+ characters). You have ${notes.trim().length}.`,
      );
      return;
    }
    if (cardCount === 0 && questionCount === 0) {
      setError("Choose at least some flashcards or some quiz questions.");
      return;
    }
    create.mutate();
  };

  return (
    <section
      aria-labelledby="create-heading"
      className="rounded-3xl bg-[var(--surface)] px-5 py-6 ring-1 ring-[var(--border)] sm:px-6"
    >
      <h2 id="create-heading" className="flex items-center gap-2 text-xl font-bold text-[var(--text)]">
        <Sparkles size={20} className="text-[var(--amber)]" aria-hidden />
        Create a study set
      </h2>

      <div className="mt-5">
        <label htmlFor="new-title" className="text-sm font-medium text-[var(--text)]">
          Title <span className="font-normal text-[var(--dim)]">(optional — AI names it if blank)</span>
        </label>
        <input
          {...FIELDS.createSet.title}
          id="new-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. CSC 201 — Data Structures, Week 4"
          className="mt-1.5 w-full rounded-xl bg-[var(--bg)] px-3.5 py-2.5 text-[var(--text)] ring-1 ring-[var(--border)]"
        />
      </div>

      <div className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="new-notes" className="text-sm font-medium text-[var(--text)]">
            Your notes
          </label>
          <span className="text-xs text-[var(--dim)]">
            {notes.trim().length.toLocaleString()} / {MAX_SOURCE_CHARS.toLocaleString()} characters
          </span>
        </div>
        <textarea
          {...FIELDS.createSet.sourceText}
          id="new-notes"
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            if (sourceKind !== "paste" && e.target.value.trim() === "") {
              setSourceKind("paste");
              setSourceName(null);
              setFileNotice("");
            }
          }}
          rows={9}
          placeholder="Paste your lecture notes, textbook section, or revision material here…"
          className="ruled mt-1.5 w-full resize-y rounded-2xl bg-[var(--bg)] px-4 py-3 leading-8 text-[var(--text)] ring-1 ring-[var(--border)]"
        />
        {fileNotice && (
          <p role="status" className="mt-2 text-sm font-medium text-[var(--good)]">
            {fileNotice}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={extracting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-4 py-2.5 text-sm font-semibold text-[var(--accent)] disabled:opacity-50"
          >
            <FileUp size={16} aria-hidden />
            {extracting ? "Reading PDF…" : "Upload PDF or text file"}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
            aria-label="Upload a PDF or text file"
            className="hidden"
            onChange={(e) => void onFile(e)}
          />
          <button
            type="button"
            onClick={() => {
              setNotes(SAMPLE_NOTES);
              setSourceKind("paste");
              setSourceName(null);
              setFileNotice("Sample data-structures notes loaded — generate to try it out.");
              setError("");
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold text-[var(--dim)] ring-1 ring-[var(--border)]"
          >
            <BookOpen size={16} aria-hidden /> Load sample notes
          </button>
          {notes && (
            <button
              type="button"
              onClick={() => {
                setNotes("");
                setSourceKind("paste");
                setSourceName(null);
                setFileNotice("");
              }}
              className="rounded-full px-4 py-2.5 text-sm font-semibold text-[var(--dim)]"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <CountSelect id="card-count" label="Flashcards" value={cardCount} onChange={setCardCount} />
        <CountSelect
          id="question-count"
          label="Quiz questions"
          value={questionCount}
          onChange={setQuestionCount}
        />
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-medium text-[var(--text)]">Difficulty</legend>
        <div className="mt-2 grid grid-cols-4 gap-1 rounded-2xl bg-[var(--bg)] p-1 ring-1 ring-[var(--border)]">
          {(["easy", "medium", "hard", "mixed"] as const).map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={difficulty === level}
              onClick={() => setDifficulty(level)}
              className={`rounded-xl px-2 py-2 text-sm font-semibold capitalize ${
                difficulty === level
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "text-[var(--dim)]"
              }`}
            >
              {level}
            </button>
          ))}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="mt-4 rounded-2xl bg-[var(--bad-bg)] px-4 py-3 font-medium text-[var(--bad)]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={submit}
        disabled={create.isPending || extracting}
        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-6 py-3.5 text-base font-semibold text-[var(--on-accent)] disabled:opacity-50"
      >
        <Sparkles size={18} aria-hidden />
        {create.isPending
          ? "Generating your flashcards & quiz…"
          : `Generate ${cardCount} flashcards + ${questionCount} questions`}
      </button>
      {create.isPending && (
        <p role="status" className="mt-2 text-center text-sm text-[var(--dim)]">
          Reading your notes and writing questions — usually under a minute.
        </p>
      )}
    </section>
  );
}
