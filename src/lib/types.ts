import { z } from "zod";

const nonEmptyString = z.string().min(1);

export const EvidenceChunkSchema = z.object({
  evidence_id: nonEmptyString,
  node_id: nonEmptyString,
  text: nonEmptyString,
  source_ref: nonEmptyString,
}).readonly();
export type EvidenceChunk = z.infer<typeof EvidenceChunkSchema>;

const EslTermSchema = z.object({
  term: nonEmptyString,
  plain_en: nonEmptyString,
  zh_gloss: nonEmptyString,
}).readonly();

export const CourseNodeSchema = z.object({
  id: nonEmptyString,
  title: nonEmptyString,
  summary: nonEmptyString,
  level: z.number().int().min(0).max(5),
  prereq_ids: z.array(nonEmptyString).readonly(),
  evidences: z.array(EvidenceChunkSchema).min(2).max(3).readonly(),
  esl_terms: z.array(EslTermSchema).min(2).max(3).readonly(),
}).readonly();
export type CourseNode = z.infer<typeof CourseNodeSchema>;

export const CourseModuleSchema = z.object({
  module_id: nonEmptyString,
  title: nonEmptyString,
  nodes: z.array(CourseNodeSchema).min(1).readonly(),
}).readonly();
export type CourseModule = z.infer<typeof CourseModuleSchema>;

const SourceSchema = z.object({
  source_id: nonEmptyString,
  title: nonEmptyString,
  authors: z.array(nonEmptyString).min(1).readonly(),
  url: nonEmptyString,
  license: nonEmptyString,
  attribution_notice: nonEmptyString,
  third_party_copyright_audit: nonEmptyString,
  verified_at: z.string().datetime({ offset: true }).nullable(),
}).readonly();

export const SourceManifestSchema = z.object({
  module_id: nonEmptyString,
  title: nonEmptyString,
  sources: z.array(SourceSchema).min(1).readonly(),
}).readonly();
export type SourceManifest = z.infer<typeof SourceManifestSchema>;

export const DiagnosisTypeSchema = z.enum([
  "PREREQUISITE_GAP",
  "CONCEPT_CONFUSION",
  "VERIFIED_EXPLANATION",
  "UNVERIFIED",
]);
export type DiagnosisType = z.infer<typeof DiagnosisTypeSchema>;

export const RawDiagnosisSchema = z.object({
  diagnosis_type: DiagnosisTypeSchema,
  summary: z.string(),
  evidence_id: z.string(),
  source_quote: z.string(),
  student_quote: z.string(),
  target_prereq_id: z.string().nullable(),
  retest_question: z.string(),
  retest_rubric: z.string(),
});
export type RawDiagnosis = z.infer<typeof RawDiagnosisSchema>;

const SpanSchema = z.object({
  start: z.number().int().nonnegative(),
  end: z.number().int().nonnegative(),
}).refine(({ start, end }) => start <= end, {
  message: "Span end must be greater than or equal to start",
  path: ["end"],
});

export const VerifiedDiagnosisSchema = RawDiagnosisSchema.extend({
  citation_verified: z.boolean(),
  source_span: SpanSchema.nullable(),
  student_span: SpanSchema.nullable(),
  verification_failure_reason: z.string().nullable(),
  verification_checks: z.record(z.string(), z.boolean()),
});
export type VerifiedDiagnosis = z.infer<typeof VerifiedDiagnosisSchema>;

export const RetestVerdictSchema = z.enum(["FIXED", "NEEDS_REVIEW", "UNVERIFIED"]);
export type RetestVerdict = z.infer<typeof RetestVerdictSchema>;

export const RawRetestSchema = z.object({
  verdict: RetestVerdictSchema,
  evidence_quote: z.string(),
  feedback: z.string(),
});
export type RawRetest = z.infer<typeof RawRetestSchema>;
