import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { attempts, retests } from "@/db/schema";
import { getCourseModule } from "@/lib/course-loader";
import { gradeRetestWithLlm } from "@/lib/llm-client";
import { attachSessionCookie, checkAndRecordLlmQuota, getOrCreateSession, getRequestIp } from "@/lib/session";

export const maxDuration = 30;

const BodySchema = z.object({
  attemptId: z.string(),
  answerText: z.string().trim().min(5).max(800),
  lang: z.enum(["en", "zh"]).optional().default("en"),
});

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid retest input.", issues: parsed.error.flatten() }, { status: 400 });
  }

  const { attemptId, answerText, lang } = parsed.data;
  const { sessionId, isNew } = await getOrCreateSession(request);
  const attempt = await db.query.attempts.findFirst({
    where: and(eq(attempts.id, attemptId), eq(attempts.session_id, sessionId)),
  });
  if (!attempt) {
    const response = NextResponse.json({ error: "Attempt not found." }, { status: 404 });
    if (isNew) attachSessionCookie(response, sessionId);
    return response;
  }

  const quota = await checkAndRecordLlmQuota(sessionId, getRequestIp(request));
  if (!quota.allowed) return NextResponse.json({ error: quota.message }, { status: 429 });

  const node = getCourseModule(attempt.module_id)?.nodes.find(node => node.id === attempt.node_id);
  const retest = await gradeRetestWithLlm({
    nodeTitle: node?.title ?? attempt.node_id,
    retestQuestion: attempt.retest_question,
    retestRubric: attempt.retest_rubric,
    answerText,
    lang,
  });
  const retestId = randomUUID();
  await db.insert(retests).values({
    id: retestId,
    attempt_id: attemptId,
    answer_text: answerText,
    verdict: retest.verdict,
    evidence_quote: retest.evidence_quote,
    feedback: retest.feedback,
  });

  return NextResponse.json({
    retestId,
    attemptId,
    retest,
    comparison: {
      nodeId: attempt.node_id,
      beforeTeachBack: attempt.teach_back_text,
      initialDiagnosisType: attempt.diagnosis_type,
      targetPrereqId: attempt.target_prereq_id,
      retestQuestion: attempt.retest_question,
      afterAnswer: answerText,
      verdict: retest.verdict,
      quoteVerified: retest.quote_verified,
    },
  });
}
