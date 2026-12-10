import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureDbInitialized, resolvedDbUrl } from "@/db";

export async function GET() {
  try {
    await ensureDbInitialized();
    await db.get(sql`SELECT 1`);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "DB_ERROR";
    const scheme = resolvedDbUrl.split(":", 1)[0] || "unknown";
    return NextResponse.json(
      {
        ok: false,
        db: "unavailable",
        db_error_code: code,
        db_scheme: scheme,
        token_configured: Boolean(process.env.DATABASE_AUTH_TOKEN?.trim()),
      },
      { status: 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    db: "ready",
    llm_configured: Boolean(process.env.LLM_API_KEY || process.env.DASHSCOPE_API_KEY),
    model: process.env.LLM_MODEL || "qwen-plus",
    timestamp: new Date().toISOString(),
  });
}
