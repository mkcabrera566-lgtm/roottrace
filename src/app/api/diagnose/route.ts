import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { attempts } from "@/db/schema";
import { getCourseModule } from "@/lib/course-loader";
import { diagnoseWithLlm } from "@/lib/llm-client";
import { attachSessionCookie, checkAndRecordLlmQuota, getOrCreateSession, getRequestIp } from "@/lib/session";

export const maxDuration = 30;

const BodySchema = z.object({
  moduleId: z.string(),
  nodeId: z.string(),
  teachBackText: z.string().trim().min(10).max(1200),
  lang: z.enum(["en", "zh"]).optional().default("en"),
});

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid diagnosis input.", issues: parsed.error.flatten() }, { status: 400 });
  }

  const { moduleId, nodeId, teachBackText, lang } = parsed.data;
  const course = getCourseModule(moduleId);
  if (!course || !course.nodes.some(node => node.id === nodeId)) {
    return NextResponse.json({ error: "Unknown module or node." }, { status: 400 });
  }

  const { sessionId, isNew } = await getOrCreateSession(request);
  const quota = await checkAndRecordLlmQuota(sessionId, getRequestIp(request));
  if (!quota.allowed) {
    const response = NextResponse.json({ error: quota.message }, { status: 429 });
    if (isNew) attachSessionCookie(response, sessionId);
    return response;
  }

  const { model, llm_error, ...diagnosis } = await diagnoseWithLlm({ course, currentNodeId: nodeId, teachBackText, lang });
  const attemptId = randomUUID();
  await db.insert(attempts).values({
    id: attemptId,
    session_id: sessionId,
    module_id: moduleId,
    node_id: nodeId,
    teach_back_text: teachBackText,
    diagnosis_type: diagnosis.diagnosis_type,
    target_prereq_id: diagnosis.target_prereq_id,
    evidence_id: diagnosis.evidence_id || null,
    student_quote: diagnosis.student_quote || null,
    source_quote: diagnosis.source_quote || null,
    source_span_start: diagnosis.source_span?.start ?? null,
    source_span_end: diagnosis.source_span?.end ?? null,
    citation_verified: diagnosis.citation_verified,
    verification_failure_reason: diagnosis.verification_failure_reason,
    retest_question: diagnosis.retest_question,
    retest_rubric: diagnosis.retest_rubric,
  });

  const response = NextResponse.json({
    attemptId,
    diagnosis,
    audit: {
      model: model ?? (process.env.LLM_MODEL || "qwen-plus"),
      provider_mode: "json_object",
      citation_verified: diagnosis.citation_verified,
      verification_checks: diagnosis.verification_checks,
      verification_failure_reason: diagnosis.verification_failure_reason,
      llm_error: llm_error ?? null,
    },
  });
  if (isNew) attachSessionCookie(response, sessionId);
  return response;
}
