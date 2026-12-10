import biologyJson from "../../content/modules/bio-action-potential.json";
import recursionJson from "../../content/modules/cs-recursion-dp.json";
import manifestJson from "../../content/source_manifest.json";
import {
  CourseModuleSchema,
  SourceManifestSchema,
  type CourseModule,
  type SourceManifest,
} from "./types";
import { buildEvidenceIndex, validateCourseDag } from "./verifier";

export { buildEvidenceIndex } from "./verifier";

function loadCourse(courseJson: unknown, provenanceJson: unknown) {
  // The schemas freeze objects and arrays at every level as they parse.
  const module = CourseModuleSchema.parse(courseJson);
  const manifest = SourceManifestSchema.parse(provenanceJson);
  if (module.module_id !== manifest.module_id || module.title !== manifest.title) {
    throw new Error(`Source manifest does not match course module: ${module.module_id}`);
  }

  const dag = validateCourseDag(module);
  if (!dag.valid) {
    throw new Error(`Invalid DAG in ${module.module_id}: ${dag.errors.join("; ")}`);
  }
  const levels = new Map(module.nodes.map(node => [node.id, node.level]));
  for (const node of module.nodes) {
    // Strictly decreasing levels along prerequisite edges rule out cycles.
    for (const prerequisiteId of node.prereq_ids) {
      const prerequisiteLevel = levels.get(prerequisiteId);
      if (prerequisiteLevel === undefined || prerequisiteLevel >= node.level) {
        throw new Error(`Invalid prerequisite ${prerequisiteId} for node ${node.id}`);
      }
    }
  }

  const sourceIds = new Set(manifest.sources.map((source) => source.source_id));
  if (sourceIds.size !== manifest.sources.length) {
    throw new Error(`Duplicate source ID in manifest: ${manifest.module_id}`);
  }
  for (const evidence of buildEvidenceIndex(module).values()) {
    if (!sourceIds.has(evidence.source_ref)) {
      throw new Error(`Unknown source reference for evidence: ${evidence.evidence_id}`);
    }
  }
  return { module, manifest };
}

const courses = [
  loadCourse(recursionJson, manifestJson["cs-recursion-dp"]),
  loadCourse(biologyJson, manifestJson["bio-action-potential"]),
] as const;
const modules = Object.freeze(courses.map(({ module }) => module));
const manifests: Readonly<Partial<Record<string, SourceManifest>>> = Object.freeze(
  Object.fromEntries(courses.map(({ manifest }) => [manifest.module_id, manifest])),
);

export function getCourseModule(moduleId: string): CourseModule | undefined {
  return modules.find((module) => module.module_id === moduleId);
}

export function getSourceManifest(): SourceManifest;
export function getSourceManifest(moduleId?: string): SourceManifest | undefined;
export function getSourceManifest(moduleId?: string): SourceManifest | undefined {
  if (moduleId === undefined) return courses[0].manifest;
  return Object.hasOwn(manifests, moduleId) ? manifests[moduleId] : undefined;
}

export function listSourceManifests() {
  return manifests;
}

export function listModules(): readonly CourseModule[] {
  return modules;
}
