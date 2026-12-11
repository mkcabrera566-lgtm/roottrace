import { describe, expect, it } from "vitest";
import { getCourseModule, getSourceManifest } from "../course-loader";
import type { CourseModule, RawDiagnosis } from "../types";
import { alignSpan, validateCourseDag, verifyDiagnosis, verifyRetestResult } from "../verifier";

const course = getCourseModule("cs-recursion-dp")!;
const current = course.nodes.find(node => node.id === "base-case")!;
const prereq = course.nodes.find(node => node.id === "call-stack")!;
const studentQuote = "all calls share a frame";
const teachBackText = `I think ${studentQuote}.`;
const gap: RawDiagnosis = {
  diagnosis_type: "PREREQUISITE_GAP", evidence_id: prereq.evidences[0].evidence_id,
  source_quote: "the new invocation gets its own frame", student_quote: studentQuote,
  target_prereq_id: prereq.id, summary: "Frame ownership is unclear.",
  retest_question: "Which call owns a local variable?", retest_rubric: "Identify the owning frame.",
};
const confusion: RawDiagnosis = {
  ...gap, diagnosis_type: "CONCEPT_CONFUSION", target_prereq_id: null,
  evidence_id: current.evidences[0].evidence_id, source_quote: "without making another recursive call",
};
const context = { course, currentNodeId: current.id, teachBackText };

describe("alignSpan", () => {
  it("prefers an exact match even when a normalized match occurs earlier", () => {
    expect(alignSpan("ABCDEF abcdef abcdef", "abcdef")).toEqual({ start: 7, end: 13 });
  });

  it("maps normalized characters and whitespace runs back to original UTF-16 offsets", () => {
    const original = "“Caller’s\r\n  FRAME”—wait…";
    const prefix = "✅🧠 ";
    expect(alignSpan(prefix + original + " done", "\"caller's frame\"-WAIT...")).toEqual({
      start: prefix.length, end: prefix.length + original.length,
    });
  });

  it("preserves significant punctuation and matches whole expansions only", () => {
    expect(alignSpan("answer， please！", "ANSWER, PLEASE!")).toEqual({ start: 0, end: 15 });
    expect(alignSpan("wait here…", "wait here..")).toBeNull();
    expect(alignSpan("n - 1 returns", "n + 1 returns")).toBeNull();
  });

  it("aligns Chinese quotes with verbatim or equivalent ASCII punctuation", () => {
    const prefix = "🧠 我的解释是：";
    const original = "到达终止条件时，递归调用就返回。";
    const text = prefix + original + "接着逐层返回。";
    const span = { start: prefix.length, end: prefix.length + original.length };
    expect(alignSpan(text, original)).toEqual(span);
    expect(alignSpan(text, "到达终止条件时,递归调用就返回.")).toEqual(span);
    expect(alignSpan(text, "到达终止条件时,递归调用就返回?")).toBeNull();
    expect(text.slice(span.start, span.end)).toBe(original);
  });

  it.each(["", "   ", "a b c d e", "🧠🧠🧠", "absent quote"])("rejects %j", needle => {
    expect(alignSpan("a b c d e 🧠🧠🧠", needle)).toBeNull();
  });
});

describe("validateCourseDag", () => {
  it.each(["cs-recursion-dp", "bio-action-potential"])("loads and validates %s with matching provenance", moduleId => {
    const course = getCourseModule(moduleId)!;
    const manifest = getSourceManifest(moduleId)!;
    expect(course.module_id).toBe(moduleId);
    expect(course.nodes).toHaveLength(6);
    expect(manifest).toMatchObject({ module_id: moduleId, title: course.title });
    expect(Object.isFrozen(course)).toBe(true);
    expect(Object.isFrozen(course.nodes)).toBe(true);

    const evidence = course.nodes.flatMap(node => node.evidences);
    expect(evidence).toHaveLength(12);
    expect(new Set(evidence.map(chunk => chunk.evidence_id)).size).toBe(12);
    for (const node of course.nodes) {
      expect(node.evidences).toHaveLength(2);
      expect(Object.isFrozen(node.evidences)).toBe(true);
      expect(node.evidences.every(Object.isFrozen)).toBe(true);
      expect(node.esl_terms.every(Object.isFrozen)).toBe(true);
    }
    for (const chunk of evidence) {
      expect(manifest.sources).toContainEqual(expect.objectContaining({
        source_id: chunk.source_ref,
        license: "CC BY 4.0",
        url: `./modules/${moduleId}.json`,
      }));
    }

    const result = validateCourseDag({ ...course, nodes: [...course.nodes].reverse() });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(new Set(result.topoOrder)).toEqual(new Set(course.nodes.map(node => node.id)));
    for (const node of course.nodes) {
      for (const id of node.prereq_ids) {
        expect(result.topoOrder.indexOf(id)).toBeLessThan(result.topoOrder.indexOf(node.id));
      }
    }
  });

  it.each([
    { nodes: [{ ...prereq, prereq_ids: [current.id] }, current], reason: /cycle/i },
    { nodes: [current], reason: /missing prerequisite call-stack/i },
    { nodes: [prereq, prereq], reason: /duplicate node ID/i },
    { nodes: [{ ...prereq, evidences: current.evidences }], reason: /node_id/i },
  ])("reports $reason", ({ nodes, reason }) => {
    const result = validateCourseDag({ ...course, nodes });
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(reason);
  });
});

describe("verifyDiagnosis", () => {
  it("passes all six checks with a Chinese teach-back and an English source quote", () => {
    const student_quote = "每次递归调用都用同一个栈帧";
    const teachBackText = `我认为${student_quote}，所以新的参数会覆盖旧的参数。`;
    const result = verifyDiagnosis({ ...context, teachBackText, raw: { ...gap, student_quote } });
    expect(result).toMatchObject({
      diagnosis_type: "PREREQUISITE_GAP",
      citation_verified: true,
      verification_failure_reason: null,
      verification_checks: {
        current_node_exists: true, evidence_id_whitelist: true, evidence_scope_check: true,
        source_quote_aligned: true, student_quote_aligned: true, target_prereq_whitelist: true,
      },
    });
    expect(prereq.evidences[0].text.slice(result.source_span?.start, result.source_span?.end)).toBe(gap.source_quote);
    expect(teachBackText.slice(result.student_span?.start, result.student_span?.end)).toBe(student_quote);
  });

  it.each([gap, confusion, { ...confusion, diagnosis_type: "VERIFIED_EXPLANATION" } as const,
    { ...gap, evidence_id: confusion.evidence_id, source_quote: confusion.source_quote }])(
    "verifies $diagnosis_type citing $evidence_id", raw => {
      const result = verifyDiagnosis({ ...context, raw });
      expect(result).toMatchObject({
        ...raw, citation_verified: true, verification_failure_reason: null,
        verification_checks: {
          current_node_exists: true, evidence_id_whitelist: true, evidence_scope_check: true,
          source_quote_aligned: true, student_quote_aligned: true, target_prereq_whitelist: true,
        },
      });
      const owner = raw.evidence_id === gap.evidence_id ? prereq : current;
      expect(owner.evidences[0].text.slice(result.source_span!.start, result.source_span!.end)).toBe(raw.source_quote);
      expect(teachBackText.slice(result.student_span!.start, result.student_span!.end)).toBe(studentQuote);
    });

  const rejected: { raw: RawDiagnosis; check: string }[] = [
    { raw: { ...gap, evidence_id: "invented" }, check: "evidence_id_whitelist" },
    { raw: { ...confusion, evidence_id: gap.evidence_id, source_quote: gap.source_quote }, check: "evidence_scope_check" },
    { raw: { ...confusion, diagnosis_type: "VERIFIED_EXPLANATION", evidence_id: gap.evidence_id }, check: "evidence_scope_check" },
    { raw: { ...gap, evidence_id: course.nodes[2].evidences[0].evidence_id }, check: "evidence_scope_check" },
    { raw: { ...gap, target_prereq_id: "memoization" }, check: "target_prereq_whitelist" },
    { raw: { ...gap, target_prereq_id: null }, check: "target_prereq_whitelist" },
    { raw: { ...confusion, target_prereq_id: prereq.id }, check: "target_prereq_whitelist" },
    { raw: { ...gap, source_quote: "unrelated source quote" }, check: "source_quote_aligned" },
    { raw: { ...gap, student_quote: "unrelated student quote" }, check: "student_quote_aligned" },
  ];
  it.each(rejected)("downgrades a failed $check", ({ raw, check }) => {
    const result = verifyDiagnosis({ ...context, raw });
    expect(result).toMatchObject({
      diagnosis_type: "UNVERIFIED", target_prereq_id: null, citation_verified: false,
      verification_checks: { [check]: false }, verification_failure_reason: expect.stringContaining(check),
    });
  });

  it("requires a current node and preserves an explicit UNVERIFIED diagnosis", () => {
    const missing = verifyDiagnosis({ ...context, currentNodeId: "missing", raw: gap });
    expect(missing).toMatchObject({ citation_verified: false, diagnosis_type: "UNVERIFIED",
      target_prereq_id: null, verification_checks: { current_node_exists: false } });
    const unverified = verifyDiagnosis({ ...context, raw: { ...confusion, diagnosis_type: "UNVERIFIED" } });
    expect(unverified).toMatchObject({ diagnosis_type: "UNVERIFIED", citation_verified: false,
      verification_failure_reason: expect.stringContaining("UNVERIFIED") });
  });

  it("skips the student quote check for an empty teach-back", () => {
    expect(verifyDiagnosis({ ...context, teachBackText: "", raw: gap })).toMatchObject({
      citation_verified: true, student_span: null, verification_checks: { student_quote_aligned: true },
    });
  });

  it("does not modify the loaded course or the model output", () => {
    const before: CourseModule = structuredClone(course);
    const raw = Object.freeze({ ...gap, target_prereq_id: "invalid" });
    verifyDiagnosis({ ...context, raw });
    expect(course).toEqual(before);
    expect(raw.target_prereq_id).toBe("invalid");
  });
});

describe("verifyRetestResult", () => {
  it.each(["FIXED", "NEEDS_REVIEW", "UNVERIFIED"] as const)("retains an aligned %s verdict", verdict => {
    const raw = { verdict, evidence_quote: "OWN FRAME", feedback: "Frame ownership." };
    expect(verifyRetestResult({ raw, answerText: "Its own  frame." })).toEqual({
      ...raw, quote_verified: true, answer_span: { start: 4, end: 14 },
    });
  });

  it.each(["FIXED", "NEEDS_REVIEW"] as const)("downgrades an unaligned %s verdict", verdict => {
    const raw = { verdict, evidence_quote: "invented answer", feedback: "" };
    expect(verifyRetestResult({ raw, answerText: "Its own frame." })).toEqual({
      ...raw, verdict: "UNVERIFIED", quote_verified: false, answer_span: null,
    });
  });
});
