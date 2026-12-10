import type { CourseModule, DiagnosisType, RetestVerdict, SourceManifest } from "./types";

type StudyReportAttempt = {
  module_id: string;
  node_id: string;
  teach_back_text: string;
  diagnosis_type: DiagnosisType;
  citation_verified: boolean;
  evidence_id: string | null;
  target_prereq_id: string | null;
  retest_question: string;
  retests: readonly { answer_text: string; verdict: RetestVerdict }[];
};

function quote(text: string): string {
  return text.split(/\r\n?|\n/).map(line => `> ${line.replace(/[\\`*_\[\]<>]/g, "\\$&")}`).join("\n");
}

export function buildStudyReportMarkdown({ course, history, manifest }: {
  course: CourseModule;
  history: readonly StudyReportAttempt[];
  manifest: SourceManifest;
}): string {
  const attempts = history.filter(attempt => attempt.module_id === course.module_id);
  const titles = new Map(course.nodes.map(node => [node.id, node.title]));
  const sections = [
    `# Study Report — ${course.title}`,
    "## Course material attribution",
    manifest.sources.map(source => `- ${source.attribution_notice}`).join("\n"),
    "## Recent session attempts",
  ];

  if (attempts.length === 0) sections.push("No attempts recorded for this module.");

  for (const [index, attempt] of attempts.entries()) {
    sections.push(
      `### ${index + 1}. ${titles.get(attempt.node_id) ?? attempt.node_id}`,
      `**Initial teach-back**\n\n${quote(attempt.teach_back_text)}`,
      `- Diagnosis type: ${attempt.diagnosis_type}\n` +
        `- Citation verification: ${attempt.citation_verified ? "Verified" : "Unverified"}\n` +
        `- Evidence ID: ${attempt.evidence_id || "None recorded"}`,
    );
    if (attempt.diagnosis_type === "PREREQUISITE_GAP" && attempt.target_prereq_id) {
      sections.push(`**Prerequisite backtrack target:** ${titles.get(attempt.target_prereq_id) ?? attempt.target_prereq_id}`);
    }

    sections.push("#### Transfer re-test");
    if (attempt.retest_question) sections.push(`**Question**\n\n${quote(attempt.retest_question)}`);
    if (attempt.retests.length === 0) sections.push("No re-test answer recorded.");
    for (const [retestIndex, retest] of attempt.retests.entries()) {
      sections.push(`**Answer ${retestIndex + 1}**\n\n${quote(retest.answer_text)}\n\n**Verdict:** ${retest.verdict}`);
    }
  }

  return `${sections.join("\n\n")}\n`;
}
