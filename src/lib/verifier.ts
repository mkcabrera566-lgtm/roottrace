import type { CourseModule, EvidenceChunk, RawDiagnosis, RawRetest, VerifiedDiagnosis } from "./types";

type Span = { start: number; end: number };

export function buildEvidenceIndex(module: CourseModule): ReadonlyMap<string, EvidenceChunk> {
  const index = new Map<string, EvidenceChunk>();
  for (const node of module.nodes) {
    for (const evidence of node.evidences) {
      if (evidence.node_id !== node.id || index.has(evidence.evidence_id)) {
        throw new Error(`Invalid or duplicate evidence ID: ${evidence.evidence_id}`);
      }
      index.set(evidence.evidence_id, evidence);
    }
  }
  return index;
}

function normalizeCharacter(char: string): string {
  if (/\s/u.test(char)) return " ";
  if (/[‘’‚‛]/u.test(char)) return "'";
  if (/[“”„‟]/u.test(char)) return '"';
  if (/[‐‑‒–—―−]/u.test(char)) return "-";
  if (char === "…") return "...";
  if (char === "。") return ".";
  // Full-width ASCII includes punctuation such as ， and ！.
  if (/[！-～]/u.test(char)) return char.normalize("NFKC").toLowerCase();
  return char.toLowerCase();
}

function normalizeWithOffsets(input: string) {
  let text = "";
  let offset = 0;
  const spans: Span[] = [];
  for (const char of input) {
    const start = offset;
    offset += char.length;
    const normalized = normalizeCharacter(char);
    if (normalized === " " && text.endsWith(" ")) {
      spans[spans.length - 1].end = offset;
      continue;
    }
    text += normalized;
    const span = { start, end: offset };
    for (let i = 0; i < normalized.length; i++) spans.push(span);
  }
  return { text, spans };
}

/** Offsets are UTF-16 indices, with an exclusive end, suitable for String.slice. */
export function alignSpan(haystack: string, needle: string): Span | null {
  if (Array.from(needle.replace(/\s/gu, "")).length < 6) return null;
  const exact = haystack.indexOf(needle);
  if (exact >= 0) return { start: exact, end: exact + needle.length };

  const { text, spans } = normalizeWithOffsets(haystack);
  const quote = normalizeWithOffsets(needle).text.trim();
  let start = text.indexOf(quote);
  while (start >= 0) {
    const end = start + quote.length;
    // A match must cover whole original characters, including expanded punctuation.
    if (spans[start] !== spans[start - 1] && spans[end - 1] !== spans[end]) {
      return { start: spans[start].start, end: spans[end - 1].end };
    }
    start = text.indexOf(quote, start + 1);
  }
  return null;
}

export function validateCourseDag(course: CourseModule): {
  valid: boolean; topoOrder: string[]; errors: string[];
} {
  const errors: string[] = [];
  const graph = new Map<string, { degree: number; dependents: string[] }>();
  for (const node of course.nodes) {
    if (graph.has(node.id)) errors.push(`Duplicate node ID: ${node.id}`);
    else graph.set(node.id, { degree: 0, dependents: [] });
    for (const evidence of node.evidences) {
      if (evidence.node_id !== node.id) {
        errors.push(`Evidence ${evidence.evidence_id} has node_id ${evidence.node_id}, expected ${node.id}`);
      }
    }
  }
  for (const node of course.nodes) {
    const entry = graph.get(node.id)!;
    for (const id of node.prereq_ids) {
      const prerequisite = graph.get(id);
      if (!prerequisite) {
        errors.push(`Missing prerequisite ${id} for node ${node.id}`);
        continue;
      }
      prerequisite.dependents.push(node.id);
      entry.degree++;
    }
  }
  const topoOrder: string[] = [];
  for (const [id, entry] of graph) {
    if (entry.degree === 0) topoOrder.push(id);
  }
  for (const id of topoOrder) {
    for (const child of graph.get(id)!.dependents) {
      const entry = graph.get(child)!;
      if (--entry.degree === 0) topoOrder.push(child);
    }
  }
  if (topoOrder.length !== graph.size) errors.push("Cycle in course prerequisites");
  return { valid: errors.length === 0, topoOrder, errors };
}

export function verifyDiagnosis({ course, currentNodeId, teachBackText, raw }: {
  course: CourseModule; currentNodeId: string; teachBackText: string; raw: RawDiagnosis;
}): VerifiedDiagnosis {
  const current = course.nodes.find(node => node.id === currentNodeId);
  let evidence: EvidenceChunk | undefined;
  const failures: string[] = [];
  try {
    evidence = buildEvidenceIndex(course).get(raw.evidence_id);
  } catch {
    failures.push("Invalid course evidence index");
  }
  const gap = raw.diagnosis_type === "PREREQUISITE_GAP";
  const sourceSpan = evidence ? alignSpan(evidence.text, raw.source_quote) : null;
  const studentSpan = alignSpan(teachBackText, raw.student_quote);
  const checks = {
    current_node_exists: Boolean(current),
    evidence_id_whitelist: Boolean(evidence),
    evidence_scope_check: Boolean(evidence && (evidence.node_id === currentNodeId ||
      (gap && evidence.node_id === raw.target_prereq_id))),
    source_quote_aligned: sourceSpan !== null,
    student_quote_aligned: teachBackText.length === 0 || studentSpan !== null,
    target_prereq_whitelist: gap
      ? Boolean(raw.target_prereq_id !== null && current?.prereq_ids.includes(raw.target_prereq_id))
      : raw.target_prereq_id === null,
  };
  if (raw.diagnosis_type === "UNVERIFIED") failures.push("Model returned UNVERIFIED");
  for (const [name, passed] of Object.entries(checks)) {
    if (!passed) failures.push(name);
  }
  const verified = failures.length === 0;
  return {
    ...raw,
    diagnosis_type: verified ? raw.diagnosis_type : "UNVERIFIED",
    target_prereq_id: verified ? raw.target_prereq_id : null,
    citation_verified: verified,
    verification_failure_reason: verified ? null : failures.join(", "),
    verification_checks: checks,
    source_span: sourceSpan,
    student_span: studentSpan,
  };
}

export function verifyRetestResult({ answerText, raw }: { answerText: string; raw: RawRetest }):
  RawRetest & { quote_verified: boolean; answer_span: Span | null } {
  const span = alignSpan(answerText, raw.evidence_quote);
  return { ...raw, verdict: span ? raw.verdict : "UNVERIFIED", quote_verified: span !== null, answer_span: span };
}
