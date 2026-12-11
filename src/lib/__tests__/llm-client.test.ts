import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { getCourseModule } from "../course-loader";
import { callJsonModel, diagnoseWithLlm, gradeRetestWithLlm } from "../llm-client";
import type { RawDiagnosis } from "../types";

const secret = "test-only-private-key";
const course = getCourseModule("cs-recursion-dp")!;
const node = course.nodes.find(entry => entry.id === "memoization")!;
const diagnosisInput = { course, currentNodeId: node.id, teachBackText: "I cache the full state key." };
const raw: RawDiagnosis = {
  diagnosis_type: "VERIFIED_EXPLANATION", summary: "Correct key.", evidence_id: node.evidences[0].evidence_id,
  source_quote: "its full state key", student_quote: "the full state key", target_prereq_id: null,
  retest_question: "What belongs in the key?", retest_rubric: "Mention the full state.",
};
const request = { systemPrompt: "Return JSON.", userPrompt: "Name the topic.", schema: z.object({ topic: z.string() }) };
const usage = { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 };
function completion(content: string | null): Response {
  return Response.json({ choices: [{ message: { content } }], usage });
}
const mockFetch = () => vi.fn<typeof fetch>();
function requestBody(init: RequestInit | undefined): unknown {
  return JSON.parse(String(init?.body));
}
function systemPrompt(init: RequestInit | undefined): string {
  return z.object({
    messages: z.tuple([z.object({ role: z.literal("system"), content: z.string() }), z.unknown()]),
  }).parse(requestBody(init)).messages[0].content;
}

beforeEach(() => {
  vi.stubEnv("LLM_API_KEY", secret);
  vi.stubEnv("DASHSCOPE_API_KEY", "");
  vi.stubEnv("LLM_BASE_URL", "");
  vi.stubEnv("LLM_MODEL", "");
  vi.stubEnv("LLM_TIMEOUT_MS", "15000");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("callJsonModel", () => {
  it("posts in JSON Object mode and returns validated output and usage", async () => {
    const fetchImpl = mockFetch().mockResolvedValueOnce(completion('{"topic":"recursion"}'));
    expect(await callJsonModel({ ...request, fetchImpl })).toEqual({
      ok: true, data: { topic: "recursion" }, model: "qwen-plus", usage, retries: 0,
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${secret}`);
    expect(requestBody(init)).toEqual({
      model: "qwen-plus", temperature: 0, response_format: { type: "json_object" },
      messages: [{ role: "system", content: request.systemPrompt }, { role: "user", content: request.userPrompt }],
    });
  });

  it("uses alternate credentials and configured model and endpoint", async () => {
    vi.stubEnv("LLM_API_KEY", "");
    vi.stubEnv("DASHSCOPE_API_KEY", secret);
    vi.stubEnv("LLM_BASE_URL", "https://example.test/v1/");
    vi.stubEnv("LLM_MODEL", "test-model");
    const fetchImpl = mockFetch().mockResolvedValueOnce(completion('{"topic":"stack"}'));
    expect(await callJsonModel({ ...request, fetchImpl })).toMatchObject({ ok: true, model: "test-model" });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://example.test/v1/chat/completions");
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${secret}`);
    expect(requestBody(init)).toMatchObject({ model: "test-model" });
  });

  it("returns MISSING_API_KEY before making a request", async () => {
    vi.stubEnv("LLM_API_KEY", "");
    const fetchImpl = mockFetch();
    expect(await callJsonModel({ ...request, fetchImpl })).toMatchObject({ ok: false, errorCode: "MISSING_API_KEY", retries: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("recovers from malformed JSON on exactly one correction attempt", async () => {
    const fetchImpl = mockFetch()
      .mockResolvedValueOnce(completion("{broken"))
      .mockResolvedValueOnce(completion('{"topic":"frames"}'));
    expect(await callJsonModel({ ...request, fetchImpl })).toMatchObject({ ok: true, data: { topic: "frames" }, retries: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(requestBody(fetchImpl.mock.calls[1][1])).toMatchObject({ messages: [
      { role: "system", content: request.systemPrompt }, { role: "user", content: request.userPrompt },
      { role: "user", content: expect.stringMatching(/JSON.*fields/i) },
    ] });
  });

  it.each([
    [null, "EMPTY_RESPONSE"], ["   ", "EMPTY_RESPONSE"], ["broken", "INVALID_JSON"],
    ['{"topic":12}', "SCHEMA_VALIDATION_FAILED"],
  ] as const)("bounds retries on %j", async (content, errorCode) => {
    const fetchImpl = mockFetch().mockImplementation(async () => completion(content));
    expect(await callJsonModel({ ...request, fetchImpl })).toMatchObject({ ok: false, errorCode, retries: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it.each([402, 500])("returns a sanitized HTTP %i error without a retry", async status => {
    const fetchImpl = mockFetch().mockResolvedValueOnce(new Response(secret, { status, statusText: secret }));
    const result = await callJsonModel({ ...request, fetchImpl });
    expect(result).toMatchObject({ ok: false, errorCode: "HTTP_ERROR", message: expect.stringContaining(String(status)), retries: 0 });
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("sanitizes transport exceptions", async () => {
    const fetchImpl = mockFetch().mockRejectedValue(new Error(secret));
    const result = await callJsonModel({ ...request, fetchImpl });
    expect(result).toMatchObject({ ok: false, errorCode: "HTTP_ERROR" });
    expect(JSON.stringify(result)).not.toContain(secret);
  });
});

describe("diagnoseWithLlm", () => {
  it("requests Simplified Chinese diagnosis fields and verbatim evidence and student quotes", async () => {
    const fetchImpl = mockFetch().mockResolvedValueOnce(completion(JSON.stringify(raw)));
    await diagnoseWithLlm({ ...diagnosisInput, lang: "zh", fetchImpl });
    const prompt = systemPrompt(fetchImpl.mock.calls[0][1]);
    expect(prompt).toContain("Write summary, retest_question, and retest_rubric in clear Simplified Chinese.");
    expect(prompt).toContain("source_quote strictly verbatim from the original English evidence text");
    expect(prompt).toContain("student_quote strictly verbatim from teach_back, whether it is Chinese or English");
  });

  it("supplies exactly the current and direct prerequisite evidence and target whitelist", async () => {
    const fetchImpl = mockFetch().mockResolvedValueOnce(completion(JSON.stringify(raw)));
    expect(await diagnoseWithLlm({ ...diagnosisInput, fetchImpl })).toMatchObject({
      diagnosis_type: "VERIFIED_EXPLANATION", citation_verified: true,
    });
    const body = z.object({ messages: z.array(z.object({ content: z.string() })) })
      .parse(requestBody(fetchImpl.mock.calls[0][1]));
    const prompt: unknown = JSON.parse(body.messages[1].content);
    expect(prompt).toEqual({
      current_node_id: node.id, allowed_target_prereq_ids: node.prereq_ids, teach_back: diagnosisInput.teachBackText,
      nodes: course.nodes.filter(n => n.id === node.id || node.prereq_ids.includes(n.id)).map(n => ({
        node_id: n.id, title: n.title, evidences: n.evidences.map(({ evidence_id, text }) => ({ evidence_id, text })),
      })),
    });
  });

  it("runs deterministic checks on a schema-valid model response", async () => {
    const fetchImpl = mockFetch().mockResolvedValueOnce(completion(JSON.stringify({ ...raw, evidence_id: "fiction" })));
    expect(await diagnoseWithLlm({ ...diagnosisInput, fetchImpl })).toMatchObject({
      diagnosis_type: "UNVERIFIED", citation_verified: false, verification_checks: { evidence_id_whitelist: false },
    });
  });

  it("returns an audited UNVERIFIED fallback after two empty completions", async () => {
    const fetchImpl = mockFetch().mockImplementation(async () => completion(null));
    expect(await diagnoseWithLlm({ ...diagnosisInput, fetchImpl })).toMatchObject({
      diagnosis_type: "UNVERIFIED", citation_verified: false, target_prereq_id: null,
      verification_failure_reason: expect.stringContaining("EMPTY_RESPONSE"),
      verification_checks: { current_node_exists: true, evidence_id_whitelist: false },
      llm_error: { errorCode: "EMPTY_RESPONSE", retries: 1 },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("aborts pending fetch at the configured deadline and returns TIMEOUT in the fallback", async () => {
    vi.useFakeTimers();
    vi.stubEnv("LLM_TIMEOUT_MS", "25");
    const fetchImpl = mockFetch().mockImplementation((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    const result = diagnoseWithLlm({ ...diagnosisInput, fetchImpl });
    await vi.advanceTimersByTimeAsync(25);
    expect(await result).toMatchObject({ diagnosis_type: "UNVERIFIED", citation_verified: false,
      llm_error: { ok: false, errorCode: "TIMEOUT", retries: 0 } });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("gradeRetestWithLlm", () => {
  const input = { nodeTitle: node.title, retestQuestion: raw.retest_question,
    retestRubric: raw.retest_rubric, answerText: "Use the full state." };

  it("requests Simplified Chinese feedback and a verbatim answer quote", async () => {
    const fetchImpl = mockFetch().mockResolvedValueOnce(completion(JSON.stringify({
      verdict: "FIXED", evidence_quote: "使用完整状态作为键", feedback: "你正确解释了键的组成。",
    })));
    await gradeRetestWithLlm({ ...input, answerText: "应使用完整状态作为键。", lang: "zh", fetchImpl });
    const prompt = systemPrompt(fetchImpl.mock.calls[0][1]);
    expect(prompt).toContain("Write feedback in clear Simplified Chinese.");
    expect(prompt).toContain("Copy evidence_quote verbatim from answerText");
  });

  it.each([["the full state", "FIXED", true], ["invented quote", "UNVERIFIED", false]] as const)(
    "verifies the grade citing %j", async (evidence_quote, verdict, quote_verified) => {
      const fetchImpl = mockFetch().mockResolvedValueOnce(completion(JSON.stringify({
        verdict: "FIXED", evidence_quote, feedback: "State reviewed.",
      })));
      expect(await gradeRetestWithLlm({ ...input, fetchImpl })).toMatchObject({ verdict, quote_verified,
        answer_span: quote_verified ? { start: 4, end: 18 } : null });
    });
  it("returns an unverified retest on a transport failure", async () => {
    const fetchImpl = mockFetch().mockRejectedValue(new DOMException("Aborted", "AbortError"));
    expect(await gradeRetestWithLlm({ ...input, fetchImpl })).toMatchObject({
      verdict: "UNVERIFIED", quote_verified: false, answer_span: null, llm_error: { errorCode: "TIMEOUT" },
    });
  });
});
