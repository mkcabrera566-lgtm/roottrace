import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureDbInitialized } from "@/db";

export async function GET() {
  try {
    await ensureDbInitialized();
    await db.get(sql`SELECT 1`);
  } catch {
    return NextResponse.json({ ok: false, db: "unavailable" }, { status: 503 });
  }

  return NextResponse.json({
    ok: true,
    db: "ready",
    llm_configured: Boolean(process.env.LLM_API_KEY || process.env.DASHSCOPE_API_KEY),
    model: process.env.LLM_MODEL || "qwen-plus",
    timestamp: new Date().toISOString(),
  });
}
