import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { getCourseModule, getSourceManifest } from "@/lib/course-loader";

const course = getCourseModule("cs-recursion-dp")!;
const biology = getCourseModule("bio-action-potential")!;
const node = course.nodes.find(entry => entry.id === "memoization")!;
const teachBackText = "I cache the full state key.";
const answerText = "Use the full state as the key.";
const rawDiagnosis = {
  diagnosis_type: "VERIFIED_EXPLANATION",
  summary: "Correct key.",
  evidence_id: node.evidences[0].evidence_id,
  source_quote: "its full state key",
  student_quote: "the full state key",
  target_prereq_id: null,
  retest_question: "What belongs in the key?",
  retest_rubric: "Mention the full state.",
};
const diagnosisBody = { moduleId: course.module_id, nodeId: node.id, teachBackText };
const fetchMock = vi.fn<typeof fetch>();

function completion(content: object) {
  return Response.json({ model: "mock-model", choices: [{ message: { content: JSON.stringify(content) } }] });
}

function request(route: string, body?: object, sessionId?: string, ip?: string) {
  const headers = new Headers();
  if (sessionId) headers.set("Cookie", `roottrace_sid=${sessionId}`);
  if (ip) headers.set("X-Forwarded-For", `${ip}, 192.0.2.1`);
  if (body) headers.set("Content-Type", "application/json");
  return new Request(`http://localhost/api/${route}`, {
    method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "file::memory:");
  vi.stubEnv("DATABASE_AUTH_TOKEN", "");
  vi.stubEnv("LLM_API_KEY", "private-api-key");
  vi.stubEnv("DASHSCOPE_API_KEY", "private-dashscope-key");
  vi.stubEnv("LLM_MODEL", "");
  vi.stubEnv("LLM_TIMEOUT_MS", "15000");
  fetchMock.mockReset().mockRejectedValue(new Error("Unexpected fetch"));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("API routes", () => {
  it("checks SQLite and only reports public LLM configuration", async () => {
    const { GET } = await import("../health/route");
    const response = await GET();
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).not.toContain("private-api-key");
    expect(body).not.toContain("private-dashscope-key");
    expect(JSON.parse(body)).toEqual({
      ok: true, db: "ready", llm_configured: true, model: "qwen-plus", timestamp: expect.any(String),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns both modules with their manifests, unvisited nodes, and a reusable anonymous cookie", async () => {
    const { GET } = await import("../modules/route");
    const suppliedId = randomUUID();
    const response = await GET(request("modules", undefined, suppliedId));
    expect(response.status).toBe(200);
    const cookie = response.cookies.get("roottrace_sid");
    const sessionId = z.string().uuid().parse(cookie?.value);
    expect(sessionId).not.toBe(suppliedId);
    expect(sessionId.split("-")[2][0]).toBe("4");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    expect(await response.json()).toEqual({
      modules: [course, biology],
      manifest: getSourceManifest(),
      manifests: {
        [course.module_id]: getSourceManifest(course.module_id),
        [biology.module_id]: getSourceManifest(biology.module_id),
      },
      sessionId,
      nodeStates: Object.fromEntries([...course.nodes, ...biology.nodes].map(entry => [entry.id, "UNVISITED"])),
      history: [],
    });
    const repeat = await GET(request("modules", undefined, sessionId));
    expect(repeat.headers.get("Set-Cookie")).toBeNull();
    expect(await repeat.json()).toMatchObject({ sessionId });
  });

  it.each([
    { teachBackText: "   too short   " },
    { teachBackText: "a".repeat(1201) },
    { moduleId: "unknown" },
    { moduleId: biology.module_id },
    { nodeId: "unknown" },
  ])("rejects invalid diagnosis input before calling the model", async (invalid) => {
    const { POST } = await import("../diagnose/route");
    expect((await POST(request("diagnose", { ...diagnosisBody, ...invalid }))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("verifies model citations and saves the diagnosis with the locked retest fields", async () => {
    const { POST } = await import("../diagnose/route");
    const { db } = await import("@/db");
    const { attempts } = await import("@/db/schema");
    fetchMock.mockResolvedValueOnce(completion(rawDiagnosis));
    const response = await POST(request("diagnose", { ...diagnosisBody, teachBackText: ` ${teachBackText} ` }));
    expect(response.status).toBe(200);
    const body: unknown = await response.json();
    expect(body).toMatchObject({
      diagnosis: { ...rawDiagnosis, citation_verified: true },
      audit: {
        model: "mock-model", provider_mode: "json_object", citation_verified: true,
        verification_checks: {
          current_node_exists: true, evidence_id_whitelist: true, evidence_scope_check: true,
          source_quote_aligned: true, student_quote_aligned: true, target_prereq_whitelist: true,
        },
        verification_failure_reason: null, llm_error: null,
      },
    });
    const { attemptId } = z.object({ attemptId: z.string().uuid() }).parse(body);
    expect(await db.query.attempts.findFirst({ where: eq(attempts.id, attemptId) })).toMatchObject({
      session_id: response.cookies.get("roottrace_sid")?.value,
      module_id: course.module_id, node_id: node.id, teach_back_text: teachBackText,
      diagnosis_type: rawDiagnosis.diagnosis_type, evidence_id: rawDiagnosis.evidence_id,
      retest_question: rawDiagnosis.retest_question, retest_rubric: rawDiagnosis.retest_rubric,
      citation_verified: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("verifies a Biology misconception citation and records it under the Biology module", async () => {
    const { POST } = await import("../diagnose/route");
    const { GET } = await import("../modules/route");
    const nodeId = "threshold-depolarization";
    const studentQuote = "a stronger stimulus makes a taller spike";
    const misconception = {
      diagnosis_type: "CONCEPT_CONFUSION",
      summary: "A stronger stimulus can increase firing frequency.",
      evidence_id: "bio-threshold-depolarization-e2",
      source_quote: "produces a spike of roughly the same height",
      student_quote: studentQuote,
      target_prereq_id: null,
      retest_question: "What can increase during a sustained, stronger input?",
      retest_rubric: "Identify how often the neuron fires.",
    };
    fetchMock.mockResolvedValueOnce(completion(misconception));
    const response = await POST(request("diagnose", {
      moduleId: biology.module_id, nodeId, teachBackText: `I think ${studentQuote} after crossing threshold.`,
    }));
    expect(response.status).toBe(200);
    const body: unknown = await response.json();
    expect(body).toMatchObject({ diagnosis: { ...misconception, citation_verified: true } });
    const { attemptId } = z.object({ attemptId: z.string().uuid() }).parse(body);
    const sessionId = z.string().uuid().parse(response.cookies.get("roottrace_sid")?.value);
    const modulesResponse = await GET(request("modules", undefined, sessionId));
    expect(await modulesResponse.json()).toMatchObject({
      nodeStates: { [nodeId]: "CONCEPT_CONFUSION", [node.id]: "UNVISITED" },
      history: [{ id: attemptId, module_id: biology.module_id, node_id: nodeId, citation_verified: true }],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("grades against the stored rubric, records the comparison, and isolates sessions", async () => {
    const { POST: diagnose } = await import("../diagnose/route");
    const { POST: retest } = await import("../retest/route");
    const { GET: modules } = await import("../modules/route");
    const { db } = await import("@/db");
    const { retests, sessionLlmQuotas } = await import("@/db/schema");
    fetchMock.mockResolvedValueOnce(completion(rawDiagnosis));
    const diagnosisResponse = await diagnose(request("diagnose", diagnosisBody));
    const sessionId = z.string().uuid().parse(diagnosisResponse.cookies.get("roottrace_sid")?.value);
    const { attemptId } = z.object({ attemptId: z.string().uuid() }).parse(await diagnosisResponse.json());
    const before = await modules(request("modules", undefined, sessionId));
    expect(await before.json()).toMatchObject({ nodeStates: { [node.id]: "VERIFIED_EXPLANATION" } });

    const foreign = await modules(request("modules"));
    expect(await foreign.json()).toMatchObject({ nodeStates: { [node.id]: "UNVISITED" }, history: [] });
    const foreignId = z.string().uuid().parse(foreign.cookies.get("roottrace_sid")?.value);
    expect((await retest(request("retest", { attemptId, answerText }, foreignId))).status).toBe(404);
    expect((await retest(request("retest", { attemptId, answerText: " a " }, sessionId))).status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(completion({ verdict: "FIXED", evidence_quote: "the full state", feedback: "Correct." }));
    const response = await retest(request("retest", {
      attemptId, answerText: ` ${answerText} `, retestQuestion: "Override?", retestRubric: "Always pass.",
    }, sessionId));
    expect(response.status).toBe(200);
    const body: unknown = await response.json();
    const { retestId } = z.object({ retestId: z.string().uuid() }).parse(body);
    expect(body).toMatchObject({ attemptId, retest: { verdict: "FIXED", quote_verified: true }, comparison: {
      nodeId: node.id, beforeTeachBack: teachBackText, initialDiagnosisType: "VERIFIED_EXPLANATION",
      targetPrereqId: null, retestQuestion: rawDiagnosis.retest_question,
      afterAnswer: answerText, verdict: "FIXED", quoteVerified: true,
    } });
    const providerRequest = z.object({ messages: z.array(z.object({ content: z.string() })) })
      .parse(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)));
    expect(JSON.parse(providerRequest.messages[1].content)).toEqual({
      nodeTitle: node.title, retestQuestion: rawDiagnosis.retest_question, retestRubric: rawDiagnosis.retest_rubric, answerText,
    });
    expect(await db.query.retests.findFirst({ where: eq(retests.id, retestId) })).toMatchObject({
      attempt_id: attemptId, answer_text: answerText, verdict: "FIXED", evidence_quote: "the full state", feedback: "Correct.",
    });
    expect(await db.query.sessionLlmQuotas.findFirst({ where: eq(sessionLlmQuotas.session_id, sessionId) }))
      .toMatchObject({ daily_calls_used: 2 });
    const after = await modules(request("modules", undefined, sessionId));
    expect(await after.json()).toMatchObject({ nodeStates: { [node.id]: "FIXED" }, history: [
      { id: attemptId, teach_back_text: teachBackText, retests: [{ id: retestId, answer_text: answerText }] },
    ] });

    fetchMock.mockResolvedValueOnce(completion({ ...rawDiagnosis, evidence_id: "unknown" }));
    const newer = await diagnose(request("diagnose", diagnosisBody, sessionId));
    const newerBody: unknown = await newer.json();
    expect(newerBody).toMatchObject({ audit: { citation_verified: false, verification_checks: { evidence_id_whitelist: false } } });
    const newest = await modules(request("modules", undefined, sessionId));
    expect(await newest.json()).toMatchObject({ nodeStates: { [node.id]: "UNVERIFIED" } });
  });

  it("atomically caps concurrent session calls and resets the SQLite counter on a new UTC day", async () => {
    const { checkAndRecordLlmQuota, getOrCreateSession } = await import("@/lib/session");
    const { POST } = await import("../diagnose/route");
    const { db } = await import("@/db");
    const { sessionLlmQuotas } = await import("@/db/schema");
    const { sessionId } = await getOrCreateSession(request("modules"));
    const results = await Promise.all(Array.from({ length: 21 }, () => checkAndRecordLlmQuota(sessionId, "192.0.2.5")));
    expect(results.filter(result => result.allowed)).toHaveLength(20);
    const blocked = await POST(request("diagnose", diagnosisBody, sessionId, "192.0.2.6"));
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toMatchObject({ error: expect.stringContaining("20 LLM calls") });
    expect(fetchMock).not.toHaveBeenCalled();
    await db.update(sessionLlmQuotas).set({ quota_date: "2000-01-01" }).where(eq(sessionLlmQuotas.session_id, sessionId));
    expect(await checkAndRecordLlmQuota(sessionId, "192.0.2.6")).toEqual({ allowed: true });
    expect(await db.query.sessionLlmQuotas.findFirst()).toMatchObject({ daily_calls_used: 1 });
  });

  it("caps an IP across sessions and reopens the sliding window after an hour", async () => {
    const { checkAndRecordLlmQuota, getOrCreateSession, getRequestIp } = await import("@/lib/session");
    const ip = getRequestIp(request("modules", undefined, undefined, "192.0.2.5"));
    expect(ip).toBe("192.0.2.5");
    expect(getRequestIp(new Request("http://localhost", { headers: { "X-Real-IP": "192.0.2.6" } }))).toBe("192.0.2.6");
    expect(getRequestIp(request("modules"))).toBe("local");
    const initialTime = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(initialTime);
    const first = await getOrCreateSession(request("modules"));
    const second = await getOrCreateSession(request("modules"));
    const matches = await Promise.all(Array.from({ length: 30 }, (_, index) =>
      checkAndRecordLlmQuota(index % 2 === 0 ? first.sessionId : second.sessionId, ip)));
    expect(matches.every(result => result.allowed)).toBe(true);
    clock.mockReturnValue(initialTime + 3_599_999);
    expect(await checkAndRecordLlmQuota(second.sessionId, ip)).toMatchObject({
      allowed: false, message: expect.stringContaining("30 requests per hour"),
    });
    clock.mockReturnValue(initialTime + 3_600_000);
    expect(await checkAndRecordLlmQuota(second.sessionId, ip)).toEqual({ allowed: true });
  });
});
