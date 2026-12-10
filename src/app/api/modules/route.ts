import { desc, eq, inArray, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { attempts, retests } from "@/db/schema";
import { getSourceManifest, listModules, listSourceManifests } from "@/lib/course-loader";
import { attachSessionCookie, getOrCreateSession } from "@/lib/session";
import type { DiagnosisType, RetestVerdict } from "@/lib/types";

type NodeState = "UNVISITED" | DiagnosisType | RetestVerdict;
const historyLimit = 20;

export async function GET(request: Request) {
  const { sessionId, isNew } = await getOrCreateSession(request);
  const modules = listModules();
  const rankedAttempts = db.select({
    id: attempts.id,
    nodeRank: sql<number>`row_number() over (partition by ${attempts.module_id}, ${attempts.node_id}
      order by ${attempts.created_at} desc, rowid desc)`.as("node_rank"),
    sessionRank: sql<number>`row_number() over (order by ${attempts.created_at} desc, rowid desc)`.as("session_rank"),
  }).from(attempts).where(eq(attempts.session_id, sessionId)).as("ranked_attempts");

  // Older attempts can still determine a node's status after they leave recent history.
  const selected = await db.select({ attempt: attempts, nodeRank: rankedAttempts.nodeRank,
    sessionRank: rankedAttempts.sessionRank })
    .from(rankedAttempts).innerJoin(attempts, eq(attempts.id, rankedAttempts.id))
    .where(sql`${rankedAttempts.nodeRank} = 1 OR ${rankedAttempts.sessionRank} <= ${historyLimit}`)
    .orderBy(sql`${rankedAttempts.sessionRank}`);
  const grades = selected.length === 0 ? [] : await db.select().from(retests)
    .where(inArray(retests.attempt_id, selected.map(({ attempt }) => attempt.id)))
    .orderBy(desc(retests.created_at), sql`rowid DESC`);

  const gradesByAttempt = new Map<string, (typeof grades)>();
  for (const grade of grades) {
    const group = gradesByAttempt.get(grade.attempt_id);
    if (group) group.push(grade);
    else gradesByAttempt.set(grade.attempt_id, [grade]);
  }

  const nodeStates: Record<string, NodeState> = Object.fromEntries(
    modules.flatMap(module => module.nodes.map(node => [node.id, "UNVISITED"])),
  );
  for (const { attempt, nodeRank } of selected) {
    if (nodeRank === 1 && modules.some(module => module.module_id === attempt.module_id
      && module.nodes.some(node => node.id === attempt.node_id))) {
      nodeStates[attempt.node_id] = gradesByAttempt.get(attempt.id)?.[0]?.verdict ?? attempt.diagnosis_type;
    }
  }

  const history = selected.filter(({ sessionRank }) => sessionRank <= historyLimit)
    .map(({ attempt }) => ({ ...attempt, retests: gradesByAttempt.get(attempt.id) ?? [] }));
  const response = NextResponse.json({
    modules, manifest: getSourceManifest(), manifests: listSourceManifests(), sessionId, nodeStates, history,
  }, {
    headers: { "Cache-Control": "private, no-store" },
  });
  if (isNew) attachSessionCookie(response, sessionId);
  return response;
}
