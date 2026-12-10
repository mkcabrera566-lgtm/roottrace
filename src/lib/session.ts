import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { NextResponse } from "next/server";
import { db, ensureDbInitialized } from "@/db";
import { sessionLlmQuotas, sessions } from "@/db/schema";

const sessionCookie = "roottrace_sid";
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sessionDailyLimit = 20;
const ipHourlyLimit = 30;
const hourMs = 60 * 60 * 1000;
const requestsByIp = new Map<string, number[]>();
let nextIpCleanup = 0;

export async function getOrCreateSession(request: Request) {
  await ensureDbInitialized();
  const cookie = request.headers.get("cookie")?.split(";")
    .map(value => value.trim()).find(value => value.startsWith(`${sessionCookie}=`));
  const existingId = cookie?.slice(sessionCookie.length + 1);
  if (existingId && uuidV4.test(existingId)) {
    const existing = await db.query.sessions.findFirst({ where: eq(sessions.id, existingId) });
    if (existing) return { sessionId: existing.id, isNew: false };
  }

  const sessionId = randomUUID();
  await db.insert(sessions).values({ id: sessionId });
  return { sessionId, isNew: true };
}

export function attachSessionCookie(response: NextResponse, sessionId: string): void {
  response.cookies.set(sessionCookie, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
}

export function getRequestIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",", 1)[0]?.trim()
    || request.headers.get("x-real-ip")?.trim()
    || "local";
}

export async function checkAndRecordLlmQuota(sessionId: string, ip: string): Promise<
  { allowed: true } | { allowed: false; message: string }
> {
  const now = Date.now();
  const cutoff = now - hourMs;
  if (now >= nextIpCleanup) {
    for (const [address, times] of requestsByIp) {
      if (times[times.length - 1] <= cutoff) requestsByIp.delete(address);
    }
    nextIpCleanup = now + hourMs;
  }

  const recent = requestsByIp.get(ip)?.filter(time => time > cutoff) ?? [];
  if (recent.length >= ipHourlyLimit) {
    return { allowed: false, message: "IP rate limit reached (30 requests per hour). Try again later." };
  }
  recent.push(now);
  requestsByIp.set(ip, recent);

  await ensureDbInitialized();
  const utcDate = sql`date('now')`;
  // Reserve the call before invoking the model, in a single atomic SQLite write.
  const [reservation] = await db.insert(sessionLlmQuotas)
    .values({ session_id: sessionId, quota_date: utcDate, daily_calls_used: 1 })
    .onConflictDoUpdate({
      target: sessionLlmQuotas.session_id,
      set: {
        quota_date: utcDate,
        daily_calls_used: sql`CASE WHEN ${sessionLlmQuotas.quota_date} = ${utcDate}
          THEN ${sessionLlmQuotas.daily_calls_used} + 1 ELSE 1 END`,
      },
      setWhere: sql`${sessionLlmQuotas.quota_date} <> ${utcDate}
        OR ${sessionLlmQuotas.daily_calls_used} < ${sessionDailyLimit}`,
    })
    .returning({ callsUsed: sessionLlmQuotas.daily_calls_used });

  if (!reservation) {
    return { allowed: false, message: "Session daily limit reached (20 LLM calls). Try again after midnight UTC." };
  }
  return { allowed: true };
}
