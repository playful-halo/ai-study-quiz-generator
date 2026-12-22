// Actions for the AI Study & Quiz Generator.
//
// createSet / generateMore run ctx.inference over the user's own notes
// (pasted, or text extracted client-side from an uploaded PDF/text file)
// and persist the generated flashcards + quiz questions. Correct answers
// never leave the server until checkAnswer reveals one, and submitAttempt
// recomputes the score from stored answers.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

const difficultyEnum = z.enum(["easy", "medium", "hard", "mixed"]);
type Difficulty = z.infer<typeof difficultyEnum>;

const MAX_SOURCE_CHARS = 40000;

const generatedSchema = z.object({
  title: z.string().min(1).max(120),
  summary: z.string().max(800),
  topics: z.array(z.string().min(1).max(60)).max(8),
  flashcards: z.array(
    z.object({ front: z.string().min(1).max(600), back: z.string().min(1).max(1200) }),
  ),
  questions: z.array(
    z.object({
      question: z.string().min(1).max(800),
      options: z.array(z.string().min(1).max(400)).length(4),
      correctIndex: z.number().int().min(0).max(3),
      explanation: z.string().max(800),
    }),
  ),
});
type Generated = z.infer<typeof generatedSchema>;

const DIFFICULTY_GUIDE: Record<Difficulty, string> = {
  easy: "Easy: direct recall of definitions and key facts, gentle distractors.",
  medium: "Medium: understanding and application, plausible distractors that test common mix-ups.",
  hard: "Hard: analysis, edge cases, and close distractors that require precise knowledge.",
  mixed: "Mixed: a spread from recall through application to a few harder analysis items.",
};

function generationPrompt(args: {
  sourceText: string;
  difficulty: Difficulty;
  cardCount: number;
  questionCount: number;
  existingFronts: string[];
  existingQuestions: string[];
}): string {
  const avoid =
    args.existingFronts.length || args.existingQuestions.length
      ? `\n\nDo not repeat or lightly reword any of these existing items:\n${[
          ...args.existingFronts.map((f) => `- Card: ${f}`),
          ...args.existingQuestions.map((q) => `- Question: ${q}`),
        ].join("\n")}`
      : "";
  return [
    `You are creating study material from a student's own notes.`,
    ``,
    `Create exactly ${args.cardCount} flashcards and exactly ${args.questionCount} multiple-choice questions.`,
    `Difficulty: ${DIFFICULTY_GUIDE[args.difficulty]}`,
    ``,
    `Rules:`,
    `- Use only facts stated in the notes below. Never invent facts, names, dates, or numbers that are not in the notes.`,
    `- If the notes are short, cover the most important points thoroughly rather than padding with trivia.`,
    `- Flashcard fronts ask a clear question or prompt; backs give a complete but concise answer.`,
    `- Each question has exactly 4 options with one clearly correct answer; vary which position is correct.`,
    `- Each explanation briefly says why the correct answer is right, referencing the notes.`,
    `- Title: a short, specific name for this material. Summary: 2-3 sentences on what the notes cover. Topics: up to 6 short topic labels.`,
    avoid,
    ``,
    `NOTES:`,
    args.sourceText,
  ].join("\n");
}

async function generate(
  ctx: Ctx,
  args: Parameters<typeof generationPrompt>[0],
): Promise<Generated> {
  try {
    const result = await ctx.inference.complete(generationPrompt(args), {
      schema: generatedSchema,
      timeout_secs: 180,
      system:
        "You generate accurate study material strictly grounded in the student's supplied notes.",
    });
    return {
      ...result,
      flashcards: result.flashcards.slice(0, args.cardCount),
      questions: result.questions.slice(0, args.questionCount),
    };
  } catch {
    throw new Error(
      "Couldn't generate study material from those notes. Try again, or shorten the text and retry.",
    );
  }
}

function parseStringArray(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

const setSummary = z.object({
  id: z.number(),
  title: z.string(),
  summary: z.string(),
  topics: z.array(z.string()),
  sourceKind: z.enum(["paste", "pdf", "file"]),
  sourceName: z.string().nullable(),
  difficulty: difficultyEnum,
  cardCount: z.number(),
  knownCount: z.number(),
  questionCount: z.number(),
  attemptCount: z.number(),
  bestScorePct: z.number().nullable(),
  lastAttemptAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const Actions = {
  listSets: defineAction({
    description:
      "Lists the user's study sets newest first with card/quiz counts, mastery, best score, and overall study stats.",
    request: z.object({}),
    response: z.object({
      sets: z.array(setSummary),
      stats: z.object({
        totalSets: z.number(),
        totalCards: z.number(),
        knownCards: z.number(),
        totalAttempts: z.number(),
        avgScorePct: z.number().nullable(),
      }),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const [sets, cards, questions, attempts] = await Promise.all([
        db.select().from(schema.studySets).orderBy(desc(schema.studySets.updatedAt)),
        db.select().from(schema.flashcards),
        db.select().from(schema.quizQuestions),
        db.select().from(schema.quizAttempts).orderBy(desc(schema.quizAttempts.createdAt)),
      ]);
      const summaries = sets.map((set) => {
        const setCards = cards.filter((c) => c.setId === set.id);
        const setAttempts = attempts.filter((a) => a.setId === set.id);
        const pcts = setAttempts
          .filter((a) => a.total > 0)
          .map((a) => Math.round((a.score / a.total) * 100));
        const lastAttempt = setAttempts[0];
        return {
          id: set.id,
          title: set.title,
          summary: set.summary,
          topics: parseStringArray(set.topicsJson),
          sourceKind: set.sourceKind,
          sourceName: set.sourceName,
          difficulty: set.difficulty,
          cardCount: setCards.length,
          knownCount: setCards.filter((c) => c.known === 1).length,
          questionCount: questions.filter((q) => q.setId === set.id).length,
          attemptCount: setAttempts.length,
          bestScorePct: pcts.length ? Math.max(...pcts) : null,
          lastAttemptAt: lastAttempt ? lastAttempt.createdAt.toISOString() : null,
          createdAt: set.createdAt.toISOString(),
          updatedAt: set.updatedAt.toISOString(),
        };
      });
      const allPcts = attempts
        .filter((a) => a.total > 0)
        .map((a) => (a.score / a.total) * 100);
      return {
        sets: summaries,
        stats: {
          totalSets: sets.length,
          totalCards: cards.length,
          knownCards: cards.filter((c) => c.known === 1).length,
          totalAttempts: attempts.length,
          avgScorePct: allPcts.length
            ? Math.round(allPcts.reduce((sum, p) => sum + p, 0) / allPcts.length)
            : null,
        },
      };
    },
  }),

  getSet: defineAction({
    description:
      "Returns one study set with its flashcards, quiz questions (answers withheld), source notes, and recent attempts.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({
      set: z.object({
        id: z.number(),
        title: z.string(),
        summary: z.string(),
        topics: z.array(z.string()),
        sourceText: z.string(),
        sourceKind: z.enum(["paste", "pdf", "file"]),
        sourceName: z.string().nullable(),
        difficulty: difficultyEnum,
        createdAt: z.string(),
        updatedAt: z.string(),
      }),
      cards: z.array(
        z.object({
          id: z.number(),
          front: z.string(),
          back: z.string(),
          known: z.boolean(),
          position: z.number(),
        }),
      ),
      questions: z.array(
        z.object({
          id: z.number(),
          question: z.string(),
          options: z.array(z.string()),
          position: z.number(),
        }),
      ),
      attempts: z.array(
        z.object({
          id: z.number(),
          score: z.number(),
          total: z.number(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [set] = await db
        .select()
        .from(schema.studySets)
        .where(eq(schema.studySets.id, args.id))
        .limit(1);
      if (!set) throw new Error("That study set no longer exists.");
      const [cards, questions, attempts] = await Promise.all([
        db
          .select()
          .from(schema.flashcards)
          .where(eq(schema.flashcards.setId, args.id))
          .orderBy(asc(schema.flashcards.position), asc(schema.flashcards.id)),
        db
          .select()
          .from(schema.quizQuestions)
          .where(eq(schema.quizQuestions.setId, args.id))
          .orderBy(asc(schema.quizQuestions.position), asc(schema.quizQuestions.id)),
        db
          .select()
          .from(schema.quizAttempts)
          .where(eq(schema.quizAttempts.setId, args.id))
          .orderBy(desc(schema.quizAttempts.createdAt))
          .limit(10),
      ]);
      return {
        set: {
          id: set.id,
          title: set.title,
          summary: set.summary,
          topics: parseStringArray(set.topicsJson),
          sourceText: set.sourceText,
          sourceKind: set.sourceKind,
          sourceName: set.sourceName,
          difficulty: set.difficulty,
          createdAt: set.createdAt.toISOString(),
          updatedAt: set.updatedAt.toISOString(),
        },
        cards: cards.map((c) => ({
          id: c.id,
          front: c.front,
          back: c.back,
          known: c.known === 1,
          position: c.position,
        })),
        questions: questions.map((q) => ({
          id: q.id,
          question: q.question,
          options: parseStringArray(q.optionsJson),
          position: q.position,
        })),
        attempts: attempts.map((a) => ({
          id: a.id,
          score: a.score,
          total: a.total,
          createdAt: a.createdAt.toISOString(),
        })),
      };
    },
  }),

  createSet: defineAction({
    description:
      "Generates flashcards and quiz questions from pasted notes or extracted PDF/file text and saves them as a new study set.",
    request: z.object({
      title: z.string().trim().max(120).optional(),
      sourceText: z
        .string()
        .trim()
        .min(80, "Add a bit more material — at least a short paragraph of notes.")
        .max(MAX_SOURCE_CHARS, `Notes are limited to ${MAX_SOURCE_CHARS} characters.`),
      sourceKind: z.enum(["paste", "pdf", "file"]).default("paste"),
      sourceName: z.string().max(200).nullable().optional(),
      difficulty: difficultyEnum.default("mixed"),
      cardCount: z.number().int().min(0).max(20).default(10),
      questionCount: z.number().int().min(0).max(20).default(10),
    }),
    response: z.object({
      id: z.number(),
      title: z.string(),
      cardCount: z.number(),
      questionCount: z.number(),
    }),
    async handler(ctx, args) {
      if (args.cardCount === 0 && args.questionCount === 0) {
        throw new Error("Choose at least some flashcards or some quiz questions to generate.");
      }
      const generated = await generate(ctx, {
        sourceText: args.sourceText,
        difficulty: args.difficulty,
        cardCount: args.cardCount,
        questionCount: args.questionCount,
        existingFronts: [],
        existingQuestions: [],
      });
      if (generated.flashcards.length === 0 && generated.questions.length === 0) {
        throw new Error(
          "Nothing could be generated from those notes. Add more detail and try again.",
        );
      }
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const [inserted] = await db
        .insert(schema.studySets)
        .values({
          title: args.title?.trim() ? args.title.trim() : generated.title,
          summary: generated.summary,
          topicsJson: JSON.stringify(generated.topics),
          sourceText: args.sourceText,
          sourceKind: args.sourceKind,
          sourceName: args.sourceName ?? null,
          difficulty: args.difficulty,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: schema.studySets.id, title: schema.studySets.title });
      if (!inserted) throw new Error("Couldn't save the new study set. Try again.");
      if (generated.flashcards.length) {
        await db.insert(schema.flashcards).values(
          generated.flashcards.map((card, i) => ({
            setId: inserted.id,
            front: card.front,
            back: card.back,
            position: i,
          })),
        );
      }
      if (generated.questions.length) {
        await db.insert(schema.quizQuestions).values(
          generated.questions.map((q, i) => ({
            setId: inserted.id,
            question: q.question,
            optionsJson: JSON.stringify(q.options),
            correctIndex: q.correctIndex,
            explanation: q.explanation,
            position: i,
          })),
        );
      }
      ctx.invalidateQueries();
      return {
        id: inserted.id,
        title: inserted.title,
        cardCount: generated.flashcards.length,
        questionCount: generated.questions.length,
      };
    },
  }),

  generateMore: defineAction({
    description:
      "Generates additional flashcards and/or quiz questions for an existing set from its saved notes, avoiding repeats.",
    request: z.object({
      setId: z.number().int().positive(),
      cardCount: z.number().int().min(0).max(20).default(5),
      questionCount: z.number().int().min(0).max(20).default(5),
    }),
    response: z.object({ addedCards: z.number(), addedQuestions: z.number() }),
    async handler(ctx, args) {
      if (args.cardCount === 0 && args.questionCount === 0) {
        throw new Error("Choose how many cards or questions to add.");
      }
      const db = ctx.db<typeof schema>();
      const [set] = await db
        .select()
        .from(schema.studySets)
        .where(eq(schema.studySets.id, args.setId))
        .limit(1);
      if (!set) throw new Error("That study set no longer exists.");
      const [cards, questions] = await Promise.all([
        db.select().from(schema.flashcards).where(eq(schema.flashcards.setId, args.setId)),
        db.select().from(schema.quizQuestions).where(eq(schema.quizQuestions.setId, args.setId)),
      ]);
      const generated = await generate(ctx, {
        sourceText: set.sourceText,
        difficulty: set.difficulty,
        cardCount: args.cardCount,
        questionCount: args.questionCount,
        existingFronts: cards.map((c) => c.front.slice(0, 160)).slice(0, 40),
        existingQuestions: questions.map((q) => q.question.slice(0, 160)).slice(0, 40),
      });
      const nextCardPos = cards.reduce((max, c) => Math.max(max, c.position + 1), 0);
      const nextQuestionPos = questions.reduce((max, q) => Math.max(max, q.position + 1), 0);
      if (generated.flashcards.length) {
        await db.insert(schema.flashcards).values(
          generated.flashcards.map((card, i) => ({
            setId: args.setId,
            front: card.front,
            back: card.back,
            position: nextCardPos + i,
          })),
        );
      }
      if (generated.questions.length) {
        await db.insert(schema.quizQuestions).values(
          generated.questions.map((q, i) => ({
            setId: args.setId,
            question: q.question,
            optionsJson: JSON.stringify(q.options),
            correctIndex: q.correctIndex,
            explanation: q.explanation,
            position: nextQuestionPos + i,
          })),
        );
      }
      await db
        .update(schema.studySets)
        .set({ updatedAt: new Date() })
        .where(eq(schema.studySets.id, args.setId));
      ctx.invalidateQueries();
      return {
        addedCards: generated.flashcards.length,
        addedQuestions: generated.questions.length,
      };
    },
  }),

  setCardKnown: defineAction({
    description: "Marks a flashcard as known or still learning.",
    request: z.object({ cardId: z.number().int().positive(), known: z.boolean() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.flashcards)
        .set({ known: args.known ? 1 : 0 })
        .where(eq(schema.flashcards.id, args.cardId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateCard: defineAction({
    description: "Edits a flashcard's front and back text.",
    request: z.object({
      cardId: z.number().int().positive(),
      front: z.string().trim().min(1, "The card front can't be empty.").max(600),
      back: z.string().trim().min(1, "The card back can't be empty.").max(1200),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.flashcards)
        .set({ front: args.front, back: args.back })
        .where(eq(schema.flashcards.id, args.cardId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteCard: defineAction({
    description: "Deletes one flashcard.",
    request: z.object({ cardId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.flashcards).where(eq(schema.flashcards.id, args.cardId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteQuestion: defineAction({
    description: "Deletes one quiz question.",
    request: z.object({ questionId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.quizQuestions).where(eq(schema.quizQuestions.id, args.questionId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  renameSet: defineAction({
    description: "Renames a study set.",
    request: z.object({
      id: z.number().int().positive(),
      title: z.string().trim().min(1, "Give the set a title.").max(120),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.studySets)
        .set({ title: args.title, updatedAt: new Date() })
        .where(eq(schema.studySets.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteSet: defineAction({
    description: "Deletes a study set with all its flashcards, questions, and attempts.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const statements: BatchItem<"sqlite">[] = [
        db.delete(schema.flashcards).where(eq(schema.flashcards.setId, args.id)),
        db.delete(schema.quizQuestions).where(eq(schema.quizQuestions.setId, args.id)),
        db.delete(schema.quizAttempts).where(eq(schema.quizAttempts.setId, args.id)),
        db.delete(schema.studySets).where(eq(schema.studySets.id, args.id)),
      ];
      const [first, ...rest] = statements;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  checkAnswer: defineAction({
    description:
      "Checks one quiz answer and reveals the correct option with its explanation.",
    request: z.object({
      questionId: z.number().int().positive(),
      choice: z.number().int().min(0).max(3),
    }),
    response: z.object({
      correct: z.boolean(),
      correctIndex: z.number(),
      explanation: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [question] = await db
        .select()
        .from(schema.quizQuestions)
        .where(eq(schema.quizQuestions.id, args.questionId))
        .limit(1);
      if (!question) throw new Error("That question no longer exists.");
      return {
        correct: args.choice === question.correctIndex,
        correctIndex: question.correctIndex,
        explanation: question.explanation,
      };
    },
  }),

  submitAttempt: defineAction({
    description:
      "Scores a completed quiz run server-side, saves the attempt, and returns per-question results.",
    request: z.object({
      setId: z.number().int().positive(),
      answers: z
        .array(
          z.object({
            questionId: z.number().int().positive(),
            choice: z.number().int().min(0).max(3),
          }),
        )
        .min(1)
        .max(100),
    }),
    response: z.object({
      score: z.number(),
      total: z.number(),
      results: z.array(
        z.object({
          questionId: z.number(),
          correct: z.boolean(),
          correctIndex: z.number(),
          explanation: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const questions = await db
        .select()
        .from(schema.quizQuestions)
        .where(eq(schema.quizQuestions.setId, args.setId));
      const byId = new Map(questions.map((q) => [q.id, q]));
      const results = args.answers
        .filter((a) => byId.has(a.questionId))
        .map((a) => {
          const question = byId.get(a.questionId);
          return {
            questionId: a.questionId,
            correct: question !== undefined && a.choice === question.correctIndex,
            correctIndex: question?.correctIndex ?? 0,
            explanation: question?.explanation ?? "",
          };
        });
      if (results.length === 0) throw new Error("No answers to score.");
      const score = results.filter((r) => r.correct).length;
      await db.insert(schema.quizAttempts).values({
        setId: args.setId,
        score,
        total: results.length,
        answersJson: JSON.stringify(args.answers),
      });
      await db
        .update(schema.studySets)
        .set({ updatedAt: new Date() })
        .where(eq(schema.studySets.id, args.setId));
      ctx.invalidateQueries();
      return { score, total: results.length, results };
    },
  }),
} satisfies ActionsModule;
