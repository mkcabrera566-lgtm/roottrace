import { describe, expect, it } from "vitest";
import { getCourseModule, getSourceManifest } from "../course-loader";
import { buildStudyReportMarkdown } from "../export-report";

const course = getCourseModule("cs-recursion-dp")!;
const manifest = getSourceManifest();
const node = course.nodes.find(node => node.id === "base-case")!;
const prerequisite = course.nodes.find(node => node.id === "call-stack")!;
const evidenceId = prerequisite.evidences[0].evidence_id;

const verified = {
  module_id: course.module_id,
  node_id: node.id,
  teach_back_text: "All calls share one stack frame.",
  diagnosis_type: "PREREQUISITE_GAP",
  citation_verified: true,
  evidence_id: evidenceId,
  target_prereq_id: prerequisite.id,
  retest_question: "Which call owns the local variable?",
  retests: [
    { answer_text: "Each call has its own frame.", verdict: "FIXED" },
    { answer_text: "The first call owns all variables.", verdict: "NEEDS_REVIEW" },
  ],
} as const;

describe("buildStudyReportMarkdown", () => {
  it("includes the verified diagnosis, prerequisite target, and every recorded re-test", () => {
    const report = buildStudyReportMarkdown({ course, manifest, history: [verified] });

    expect(report).toContain(`### 1. ${node.title}`);
    expect(report).toContain(verified.teach_back_text);
    expect(report).toContain("Diagnosis type: PREREQUISITE_GAP");
    expect(report).toContain("Citation verification: Verified");
    expect(report).toContain(`Evidence ID: ${evidenceId}`);
    expect(report).toContain(`Prerequisite backtrack target:** ${prerequisite.title}`);
    expect(report).toContain(verified.retest_question);
    for (const retest of verified.retests) {
      expect(report).toContain(`> ${retest.answer_text}\n\n**Verdict:** ${retest.verdict}`);
    }
  });

  it("reports unverified citations and missing re-tests without inventing results", () => {
    const report = buildStudyReportMarkdown({ course, manifest, history: [{
      ...verified,
      diagnosis_type: "UNVERIFIED",
      citation_verified: false,
      evidence_id: null,
      target_prereq_id: null,
      retest_question: "",
      retests: [],
    }] });

    expect(report).toContain("Diagnosis type: UNVERIFIED");
    expect(report).toContain("Citation verification: Unverified");
    expect(report).toContain("Evidence ID: None recorded");
    expect(report).toContain("No re-test answer recorded.");
    expect(report).not.toContain("**Verdict:**");
    expect(report).not.toContain("Prerequisite backtrack target");
  });

  it("keeps the module title and CC BY 4.0 attribution with empty history", () => {
    const report = buildStudyReportMarkdown({ course, manifest, history: [] });

    expect(report).toContain(`# Study Report — ${course.title}`);
    expect(report).toContain("No attempts recorded for this module.");
    expect(report).toContain(manifest.sources[0].attribution_notice);
    expect(report).toContain("CC BY 4.0");
    expect(report).toContain("https://creativecommons.org/licenses/by/4.0/");
  });

  it("omits attempts from other modules", () => {
    const report = buildStudyReportMarkdown({ course, manifest, history: [{
      ...verified, module_id: "bio-action-potential",
    }] });

    expect(report).toContain("No attempts recorded for this module.");
    expect(report).not.toContain(verified.teach_back_text);
  });
});
