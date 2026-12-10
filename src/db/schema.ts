import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { DiagnosisTypeSchema, RetestVerdictSchema } from "../lib/types";

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey().notNull(),
  created_at: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const sessionLlmQuotas = sqliteTable("session_llm_quotas", {
  session_id: text("session_id").primaryKey().notNull().references(() => sessions.id),
  quota_date: text("quota_date").notNull(),
  daily_calls_used: integer("daily_calls_used").notNull(),
});

export const attempts = sqliteTable("attempts", {
  id: text("id").primaryKey().notNull(),
  session_id: text("session_id").notNull().references(() => sessions.id),
  module_id: text("module_id").notNull(),
  node_id: text("node_id").notNull(),
  teach_back_text: text("teach_back_text").notNull(),
  diagnosis_type: text("diagnosis_type", { enum: DiagnosisTypeSchema.options }).notNull(),
  target_prereq_id: text("target_prereq_id"),
  evidence_id: text("evidence_id"),
  student_quote: text("student_quote"),
  source_quote: text("source_quote"),
  source_span_start: integer("source_span_start"),
  source_span_end: integer("source_span_end"),
  citation_verified: integer("citation_verified", { mode: "boolean" }).notNull().default(false),
  verification_failure_reason: text("verification_failure_reason"),
  retest_question: text("retest_question").notNull(),
  retest_rubric: text("retest_rubric").notNull(),
  created_at: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [index("attempts_by_session").on(table.session_id, table.created_at)]);

export const retests = sqliteTable("retests", {
  id: text("id").primaryKey().notNull(),
  attempt_id: text("attempt_id").notNull().references(() => attempts.id),
  answer_text: text("answer_text").notNull(),
  verdict: text("verdict", { enum: RetestVerdictSchema.options }).notNull(),
  evidence_quote: text("evidence_quote").notNull(),
  feedback: text("feedback").notNull(),
  created_at: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [index("retests_by_attempt").on(table.attempt_id, table.created_at)]);
