"use client";

import { BookOpen, ChevronDown, ShieldCheck } from "lucide-react";
import type { CourseModule, CourseNode, EvidenceChunk, SourceManifest, VerifiedDiagnosis } from "@/lib/types";

export type CitationDiagnosis = Pick<VerifiedDiagnosis,
  "diagnosis_type" | "target_prereq_id" | "citation_verified" | "source_span" | "verification_failure_reason"
> & {
  evidence_id: string | null;
  verification_checks?: VerifiedDiagnosis["verification_checks"];
};

const verificationChecks = [
  "current_node_exists",
  "evidence_id_whitelist",
  "evidence_scope_check",
  "source_quote_aligned",
  "student_quote_aligned",
  "target_prereq_whitelist",
] as const;

function EvidenceCard({ evidence, diagnosis, prerequisite }: {
  evidence: EvidenceChunk;
  diagnosis?: CitationDiagnosis;
  prerequisite?: string;
}) {
  const span = diagnosis?.citation_verified === true && evidence.evidence_id === diagnosis.evidence_id
    ? diagnosis.source_span : null;
  const { text } = evidence;

  return (
    <article className="evidence-card">
      {prerequisite && <p className="prerequisite-evidence">Prerequisite evidence · {prerequisite}</p>}
      <span className="evidence-id">{evidence.evidence_id}</span>
      <p className="evidence-text">{span && span.start >= 0 && span.start < span.end && span.end <= text.length
        ? <>{text.slice(0, span.start)}<mark>{text.slice(span.start, span.end)}</mark>{text.slice(span.end)}</>
        : text}</p>
      <p className="source-ref">Source · {evidence.source_ref}</p>
    </article>
  );
}

export function EvidenceAuditPanel({ course, node, diagnosis, manifest, model }: {
  course: CourseModule;
  node: CourseNode;
  diagnosis?: CitationDiagnosis;
  manifest: SourceManifest;
  model: string;
}) {
  const prerequisite = diagnosis?.diagnosis_type === "PREREQUISITE_GAP"
    ? course.nodes.find(candidate => candidate.id === diagnosis.target_prereq_id) : undefined;
  const citedEvidence = prerequisite?.evidences.find(evidence => evidence.evidence_id === diagnosis?.evidence_id);

  return (
    <aside className="panel evidence-panel" aria-labelledby="evidence-heading">
      <div className="panel-heading">
        <BookOpen size={18} aria-hidden="true" />
        <h2 id="evidence-heading">Source evidence</h2>
      </div>
      <p className="panel-description">{node.title}</p>
      {diagnosis?.citation_verified === false && (
        <div className="notice" role="status">
          <strong>Citation unverified — highlight withheld</strong>
          {diagnosis.verification_failure_reason && <p>{diagnosis.verification_failure_reason}</p>}
        </div>
      )}
      <div className="evidence-list">
        {citedEvidence && <EvidenceCard evidence={citedEvidence} diagnosis={diagnosis} prerequisite={prerequisite?.title} />}
        {node.evidences.map(evidence => <EvidenceCard key={evidence.evidence_id} evidence={evidence} diagnosis={diagnosis} />)}
      </div>
      <section className="glossary" aria-labelledby="glossary-heading">
        <h3 id="glossary-heading">English–Chinese glossary</h3>
        <dl>
          {node.esl_terms.map(term => (
            <div key={term.term}>
              <dt>{term.term}</dt>
              <dd>{term.plain_en}</dd>
              <dd lang="zh">{term.zh_gloss}</dd>
            </div>
          ))}
        </dl>
      </section>
      <details className="audit-drawer">
        <summary>
          <ShieldCheck size={18} aria-hidden="true" />
          <span>Verification Audit &amp; Provenance</span>
          <ChevronDown size={16} className="disclosure-chevron" aria-hidden="true" />
        </summary>
        <div className="drawer-content">
          <h4>Deterministic checks</h4>
          <dl className="audit-checks">
            {verificationChecks.map(check => {
              const passed = diagnosis?.verification_checks?.[check];
              return (
                <div key={check}>
                  <dt>{check}</dt>
                  <dd data-result={passed}>{passed === undefined ? "Unavailable" : passed ? "Pass" : "Fail"}</dd>
                </div>
              );
            })}
          </dl>
          <h4>AI runtime</h4>
          <p>{model} · JSON Object mode + Zod validation</p>
          <h4>Source manifest</h4>
          <p>{manifest.title} <span className="muted">({manifest.module_id})</span></p>
          {manifest.sources.map(source => (
            <dl className="source-details" key={source.source_id}>
              <dt>Title</dt><dd>{source.title}</dd>
              <dt>Authors</dt><dd>{source.authors.join(", ")}</dd>
              <dt>License</dt><dd>{source.license}</dd>
              <dt>Attribution notice</dt><dd>{source.attribution_notice}</dd>
              <dt>Third-party copyright audit</dt><dd>{source.third_party_copyright_audit}</dd>
              <dt>Source ID</dt><dd>{source.source_id}</dd>
              <dt>Source URL</dt><dd>{source.url}</dd>
              <dt>Human review</dt>
              <dd>{source.verified_at ? <time dateTime={source.verified_at}>{source.verified_at}</time> : "Pending"}</dd>
            </dl>
          ))}
        </div>
      </details>
    </aside>
  );
}
