"use client";

import { BookOpen, ChevronDown, ShieldCheck } from "lucide-react";
import { UI_COPY, type UiLang } from "@/lib/i18n";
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

function EvidenceCard({ evidence, diagnosis, prerequisite, lang }: {
  evidence: EvidenceChunk;
  diagnosis?: CitationDiagnosis;
  prerequisite?: string;
  lang: UiLang;
}) {
  const copy = UI_COPY[lang].audit;
  const span = diagnosis?.citation_verified === true && evidence.evidence_id === diagnosis.evidence_id
    ? diagnosis.source_span : null;
  const { text } = evidence;

  return (
    <article className="evidence-card">
      {prerequisite && <p className="prerequisite-evidence">{copy.prerequisiteEvidence} · <span lang="en">{prerequisite}</span></p>}
      <span className="evidence-id">{evidence.evidence_id}</span>
      <p className="evidence-text" lang="en">{span && span.start >= 0 && span.start < span.end && span.end <= text.length
        ? <>{text.slice(0, span.start)}<mark>{text.slice(span.start, span.end)}</mark>{text.slice(span.end)}</>
        : text}</p>
      <p className="source-ref">{copy.source} · {evidence.source_ref}</p>
    </article>
  );
}

export function EvidenceAuditPanel({ course, node, diagnosis, manifest, model, lang = "en" }: {
  course: CourseModule;
  node: CourseNode;
  diagnosis?: CitationDiagnosis;
  manifest: SourceManifest;
  model: string;
  lang?: UiLang;
}) {
  const { audit: copy, checks } = UI_COPY[lang];
  const prerequisite = diagnosis?.diagnosis_type === "PREREQUISITE_GAP"
    ? course.nodes.find(candidate => candidate.id === diagnosis.target_prereq_id) : undefined;
  const citedEvidence = prerequisite?.evidences.find(evidence => evidence.evidence_id === diagnosis?.evidence_id);

  return (
    <aside className="panel evidence-panel" aria-labelledby="evidence-heading">
      <div className="panel-heading">
        <BookOpen size={18} aria-hidden="true" />
        <h2 id="evidence-heading">{copy.evidence}</h2>
      </div>
      <p className="panel-description" lang="en">{node.title}</p>
      {diagnosis?.citation_verified === false && (
        <div className="notice" role="status">
          <strong>{copy.citationUnverified}</strong>
          {diagnosis.verification_failure_reason && <p lang="en">{diagnosis.verification_failure_reason}</p>}
        </div>
      )}
      <div className="evidence-list">
        {citedEvidence && <EvidenceCard evidence={citedEvidence} diagnosis={diagnosis} prerequisite={prerequisite?.title} lang={lang} />}
        {node.evidences.map(evidence => <EvidenceCard key={evidence.evidence_id} evidence={evidence} diagnosis={diagnosis} lang={lang} />)}
      </div>
      <section className="glossary" aria-labelledby="glossary-heading">
        <h3 id="glossary-heading">{copy.glossary}</h3>
        <dl>
          {node.esl_terms.map(term => (
            <div key={term.term}>
              <dt lang="en">{term.term}</dt>
              <dd lang="en">{term.plain_en}</dd>
              <dd lang="zh-CN">{term.zh_gloss}</dd>
            </div>
          ))}
        </dl>
      </section>
      <details className="audit-drawer">
        <summary>
          <ShieldCheck size={18} aria-hidden="true" />
          <span>{copy.title}</span>
          <ChevronDown size={16} className="disclosure-chevron" aria-hidden="true" />
        </summary>
        <div className="drawer-content">
          <h4>{copy.checks}</h4>
          <dl className="audit-checks">
            {verificationChecks.map(check => {
              const passed = diagnosis?.verification_checks?.[check];
              return (
                <div key={check}>
                  <dt>{checks[check]}</dt>
                  <dd data-result={passed}>{passed === undefined ? copy.unavailable : passed ? copy.pass : copy.fail}</dd>
                </div>
              );
            })}
          </dl>
          <h4>{copy.runtime}</h4>
          <p>{model} · {copy.validation}</p>
          <h4>{copy.manifest}</h4>
          <p lang="en">{manifest.title} <span className="muted">({manifest.module_id})</span></p>
          {manifest.sources.map(source => (
            <dl className="source-details" key={source.source_id}>
              <dt>{copy.sourceTitle}</dt><dd lang="en">{source.title}</dd>
              <dt>{copy.authors}</dt><dd lang="en">{source.authors.join(", ")}</dd>
              <dt>{copy.license}</dt><dd>{source.license}</dd>
              <dt>{copy.attribution}</dt><dd lang="en">{source.attribution_notice}</dd>
              <dt>{copy.copyright}</dt><dd lang="en">{source.third_party_copyright_audit}</dd>
              <dt>{copy.sourceId}</dt><dd>{source.source_id}</dd>
              <dt>{copy.sourceUrl}</dt><dd>{source.url}</dd>
              <dt>{copy.review}</dt>
              <dd>{source.verified_at ? <time dateTime={source.verified_at}>{source.verified_at}</time> : copy.pending}</dd>
            </dl>
          ))}
        </div>
      </details>
    </aside>
  );
}
