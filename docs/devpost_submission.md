# RootTrace — Devpost Submission Kit (Ryze Hacks 2026)

> **Division**: Undergraduate (ages 19–22)  
> **Primary Track (Opt-in)**: Best AI in Education Project  
> **Secondary Alignment**: Accessible Education & Best Design  
> **Submission ID**: `[PASTE YOUR RYZE-XXXXXX HERE]`

**Live Demo URL** <https://roottrace-9iqy.onrender.com>

**GitHub Repo URL** <https://github.com/mkcabrera566-lgtm/roottrace>

Judges, the demo runs on Render Free. The first load after inactivity may take about 30–50 seconds to wake up.

---

## Tagline (≤ 120 chars)
Prerequisite-grounded diagnostic teach-back studio that traces student misconceptions back to verified source evidence.

## Inspiration
When studying concept-dense undergraduate courses like Recursion & Dynamic Programming or Cellular Neurobiology, students routinely fall into the *illusion of competence*: they read lecture notes, recognize the terminology, and assume they understand the mechanism—until an exam question reveals a hidden prerequisite gap. Generic AI tutors make this worse by giving unstructured chat answers, hallucinating textbook references, or correcting surface symptoms without identifying *which earlier concept* caused the breakdown.

We built **RootTrace** to turn passive reading into an evidence-verified diagnostic loop: **Teach-Back → Grounded Diagnosis → Prerequisite Backtracking → Locked-Rubric Transfer Re-Test**.

## What it does
1. **Immutable Prerequisite Concept DAGs (CS & Biology)**: Ships with two human-structured, 6-node prerequisite concept graphs (*Recursion, Call Stack & Dynamic Programming* and *Membrane Potential, Action Potentials & Synaptic Transmission*), each backed by 12 discrete `evidence_id` chunks and an explicit `CC BY 4.0` provenance manifest (`content/source_manifest.json`).
2. **Teach-Back & Grounded Diagnosis**: Students explain a concept in their own words. RootTrace calls an OpenAI-compatible LLM (`qwen-plus` in JSON Object mode) constrained strictly to the current node and its direct prerequisites.
3. **6-Level Deterministic Evidence Verifier (Zero Hallucinated Citations)**: Before anything is highlighted or routed, deterministic server-side TypeScript code verifies:
   - `current_node_exists`
   - `evidence_id_whitelist` (must match an indexed chunk in the read-only course graph)
   - `evidence_scope_check` (must belong to the current node, or to the targeted direct prerequisite on `PREREQUISITE_GAP`)
   - `source_quote_aligned` (normalized character-span alignment producing exact `[start, end]` offsets for `<mark>` highlighting)
   - `student_quote_aligned` (verifies the quoted student phrase actually appears in the student's teach-back)
   - `target_prereq_whitelist` (prerequisite routing strictly whitelisted to the immutable DAG; the LLM can never invent or mutate edges)
   - Any check failure deterministically downgrades the result to `UNVERIFIED`, withholds highlights, preserves the user's draft, and exposes the exact reason in the **Verification Audit & Provenance** drawer.
4. **Prerequisite Backtracking & Transfer Re-Test**: When a `PREREQUISITE_GAP` is verified, the Concept Map highlights the exact prerequisite edge and offers one-click backtracking. Students then answer a **locked transfer re-test question** graded against a stored rubric, producing a side-by-side **Before / After** comparison persisted in SQLite/libSQL.
5. **Accessible by Default**: Full keyboard-only navigation (synchronized Node Navigator list, `Ctrl+Enter` form submit, `Escape` popover dismissal with focus restoration), WCAG AA **Readable Mode** (enlarged typography, wider line-height & letter-spacing, high-contrast surfaces), **English–Chinese ESL glossary**, and zero-cost browser-native **Web Speech Read-Aloud** (`Listen / Stop`).
   - **EN / 中文 Bilingual Accessibility Mode.** RootTrace defaults to English so judges can start immediately. The one-click header toggle switches the UI, sample misconceptions, and new AI diagnosis and re-test feedback to Simplified Chinese. Web Speech Read-Aloud switches from `en-US` to `zh-CN`. Verified citations retain their verbatim English textbook `<mark>` highlights and must still pass all six P0–3 deterministic checks.

## How we built it
- **Full-Stack Framework**: Next.js 15 (App Router), React 19, TypeScript (strict mode), Tailwind CSS v4.
- **Interactive Concept Graph**: `@xyflow/react` with deterministic layered coordinates + synchronized accessible keyboard list.
- **Data & Persistence**: Drizzle ORM + `@libsql/client` (local SQLite file in development, Render Free Web Service with Turso Free Tier in production) with anonymous HTTP-only cookie sessions and atomic SQLite quota reservation (20 calls/session/day, 30 req/IP/hour).
- **LLM & Verification Pipeline**: Server-only OpenAI-compatible JSON Object client (`qwen-plus`) + Zod schema validation + `AbortController` timeout + bounded 1-retry recovery + deterministic 6-check verifier (`src/lib/verifier.ts`).
- **89/89 Vitest tests** passed, covering database configuration normalization, span alignment, Kahn DAG cycle detection, all 6 verification failure modes, LLM timeout/malformed-JSON recovery, and in-memory SQLite API route integration tests.

## Challenges we ran into
- **LLM routing vs. evidence scope mismatch**: During live smoke testing, the model sometimes cited prerequisite evidence while labeling the issue as `CONCEPT_CONFUSION`. Instead of loosening our verifier, we tightened the system prompt's explicit routing contract so the verifier's 6/6 checks remained 100% strict.
- **Strict quote matching brittleness**: Naive substring matching broke on smart quotes and whitespace differences. We built a deterministic normalized character-index mapper (`alignSpan`) that preserves exact original offsets for `<mark>` highlighting while rejecting trivial short needles.
- **Canvas accessibility**: Graph canvases can trap keyboard-only users, so we paired React Flow with a synchronized native-button Node Navigator and verified full Tab/Enter/Escape workflows in a real browser.

## Accomplishments that we're proud of
- Zero fake/static AI mocks: every diagnosis, `<mark>` highlight, and re-test verdict runs live against a real LLM and passes through our deterministic 6-check verifier.
- Full transparency: judges can open the **Verification Audit & Provenance** drawer on any diagnosis to inspect all 6 deterministic pass/fail checks, runtime model mode, and `CC BY 4.0` content attribution.
- **89/89 Vitest tests** passed. In production, `/api/health` returned 200 with `db: "ready"`, and `/api/modules` returned 200 with two six-node modules. The live CS teach-back returned `PREREQUISITE_GAP` for `call-stack` with all six deterministic checks passing. `/api/diagnose` and `/api/retest` both returned 200, the re-test returned `quote_verified: true`, and session history persisted in Turso.

## Honest AI Tool Disclosure (Ryze Hacks 2026 Rules)
- **Development Assistance**: We used **Gemini** (architecture, design review, verification oversight) and **OpenAI Codex CLI** (`gpt-6.2-sol`, `gpt-6.2-astra`) as AI coding assistants during the official hackathon window (after Dec 10, 2026 16:00 BJT). All architecture decisions, deterministic verification logic, tests, and code were reviewed, executed, and verified by our team.
- **Runtime AI Service**: RootTrace calls an OpenAI-compatible LLM (`qwen-plus` via DashScope, JSON Object mode) strictly on the server for teach-back diagnosis and transfer re-test grading. All structured outputs are validated locally with Zod and verified deterministically before display.

## What's next
- Adding instructor-uploaded custom course modules with human-in-the-loop DAG edge review.
- Expanding to additional STEM tracks (Linear Algebra, Organic Chemistry) with verified open-license `source_manifest.json` bundles.
