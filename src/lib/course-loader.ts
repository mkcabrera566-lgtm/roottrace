import courseJson from "../../content/modules/cs-recursion-dp.json";
import manifestJson from "../../content/source_manifest.json";
import {
  CourseModuleSchema,
  SourceManifestSchema,
  type CourseModule,
  type EvidenceChunk,
  type SourceManifest,
} from "./types";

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

function validateCourse(module: CourseModule, manifest: SourceManifest): void {
  if (module.module_id !== manifest.module_id || module.title !== manifest.title) {
    throw new Error(`Source manifest does not match course module: ${module.module_id}`);
  }

  const nodes = new Map(module.nodes.map((node) => [node.id, node]));
  if (nodes.size !== module.nodes.length) {
    throw new Error(`Duplicate node ID in course module: ${module.module_id}`);
  }
  for (const node of module.nodes) {
    // Strictly decreasing levels along prerequisite edges rule out cycles.
    for (const prerequisiteId of node.prereq_ids) {
      const prerequisite = nodes.get(prerequisiteId);
      if (!prerequisite || prerequisite.level >= node.level) {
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
}

const course = CourseModuleSchema.parse(courseJson);
const manifest = SourceManifestSchema.parse(manifestJson);
validateCourse(course, manifest);

const modules = Object.freeze([course]);

export function getCourseModule(moduleId: string): CourseModule | undefined {
  return modules.find((module) => module.module_id === moduleId);
}

export function getSourceManifest(): SourceManifest {
  return manifest;
}

export function listModules(): readonly CourseModule[] {
  return modules;
}
