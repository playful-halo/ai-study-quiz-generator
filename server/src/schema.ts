// Drizzle schema for the AI Study & Quiz Generator.
//
// study_sets      — one generated study set per batch of notes/PDF text
// flashcards      — generated cards, with the user's known/still-learning mark
// quiz_questions  — generated MCQs; correct_index/explanation stay server-side
//                   until checkAnswer reveals them
// quiz_attempts   — completed quiz runs, scored server-side

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const studySets = sqliteTable("study_sets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  topicsJson: text("topics_json").notNull().default("[]"),
  sourceText: text("source_text").notNull(),
  sourceKind: text("source_kind", { enum: ["paste", "pdf", "file"] })
    .notNull()
    .default("paste"),
  sourceName: text("source_name"),
  difficulty: text("difficulty", { enum: ["easy", "medium", "hard", "mixed"] })
    .notNull()
    .default("mixed"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const flashcards = sqliteTable("flashcards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  setId: integer("set_id").notNull(),
  front: text("front").notNull(),
  back: text("back").notNull(),
  known: integer("known").notNull().default(0),
  position: integer("position").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const quizQuestions = sqliteTable("quiz_questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  setId: integer("set_id").notNull(),
  question: text("question").notNull(),
  optionsJson: text("options_json").notNull(),
  correctIndex: integer("correct_index").notNull(),
  explanation: text("explanation").notNull().default(""),
  position: integer("position").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const quizAttempts = sqliteTable("quiz_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  setId: integer("set_id").notNull(),
  score: integer("score").notNull(),
  total: integer("total").notNull(),
  answersJson: text("answers_json").notNull().default("[]"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
