import { mkdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const url = process.env.DATABASE_URL || "file:./data/roottrace.db";
if (url.startsWith("file:") && url !== "file::memory:") {
  mkdirSync("./data", { recursive: true });
}

const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
export const db = drizzle(client, { schema });

let initialization: Promise<void> | undefined;

export function ensureDbInitialized(): Promise<void> {
  initialization ??= client.batch([
    `CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS session_llm_quotas (
      session_id TEXT PRIMARY KEY NOT NULL REFERENCES sessions(id),
      quota_date TEXT NOT NULL,
      daily_calls_used INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS attempts (
      id TEXT PRIMARY KEY NOT NULL,
      session_id TEXT NOT NULL REFERENCES sessions(id),
      module_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      teach_back_text TEXT NOT NULL,
      diagnosis_type TEXT NOT NULL,
      target_prereq_id TEXT,
      evidence_id TEXT,
      student_quote TEXT,
      source_quote TEXT,
      source_span_start INTEGER,
      source_span_end INTEGER,
      citation_verified INTEGER NOT NULL DEFAULT 0,
      verification_failure_reason TEXT,
      retest_question TEXT NOT NULL,
      retest_rubric TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS retests (
      id TEXT PRIMARY KEY NOT NULL,
      attempt_id TEXT NOT NULL REFERENCES attempts(id),
      answer_text TEXT NOT NULL,
      verdict TEXT NOT NULL,
      evidence_quote TEXT NOT NULL,
      feedback TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE INDEX IF NOT EXISTS attempts_by_session ON attempts (session_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS retests_by_attempt ON retests (attempt_id, created_at)`,
  ], "write").then(() => undefined).catch((error: unknown) => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}
