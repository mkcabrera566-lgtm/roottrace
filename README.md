# RootTrace

RootTrace is a **Prerequisite-Grounded Diagnostic Teach-Back Studio** for **Ryze Hacks 2026**, in the **AI in Education / Undergraduate Division**. Learners explain a CS concept in their own words, trace a diagnosed gap to a prerequisite, and try a transfer question after revisiting the material.

## How it works

- **Immutable six-node CS prerequisite DAG.** The fixed course map covers recursion, the call stack, and dynamic programming.
- **P0–3 six-level deterministic evidence verifier.** Local checks verify the current node, evidence ID, evidence scope, source quote, student quote, and prerequisite target. Failed verification withholds citation highlighting and surfaces the reason in the audit panel.
- **Prerequisite backtracking and locked-rubric transfer re-test.** A verified prerequisite gap links to the prerequisite concept. Re-test grading uses the question and rubric saved with the diagnosis.
- **Before/after comparison.** The workspace displays the initial teach-back alongside the transfer answer and its verdict.
- **Keyboard-first navigation and Readable Mode.** Use the Node Navigator and keyboard form shortcuts. Readable Mode increases text size, spacing, and contrast.

## AI tool disclosure

The team used **Gemini and Codex for coding assistance during the hackathon window**. At runtime, an OpenAI-compatible model returns proposals in **JSON Object** mode. The server applies local Zod validation and deterministic evidence verification before displaying verified citations. The example configuration uses DashScope `qwen-plus`.

## Content provenance

The RootTrace team wrote the CS notes, evidence passages, worked examples, and glossary entries for this module and licenses them under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The provenance audit records zero incorporated third-party text, figures, code, or translations in the course content. See the [source manifest](content/source_manifest.json).

## Local development

1. Run `npm install`.
2. Copy `.env.example` to `.env.local` and set `LLM_API_KEY` for live diagnosis and re-tests. Keep `DATABASE_URL=file:./data/roottrace.db` to use local SQLite via libSQL.
3. Run `npm run dev` and open `http://localhost:3000`.
4. Run `npm test` for the test suite and `npm run build` for the production build.

## Deploy on Vercel with Turso Free Tier

1. Create a libSQL database on the Turso Free Tier. With the Turso CLI, run `turso db create roottrace`, `turso db show roottrace --url`, and `turso db tokens create roottrace` to get the database URL and a write-capable token. [Turso quickstart](https://docs.turso.tech/quickstart)
2. Import the repository into Vercel using the Next.js preset. Set `DATABASE_URL` to the Turso `libsql://` URL and `DATABASE_AUTH_TOKEN` to the token. Also set the server-side `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` for a provider that supports JSON Object mode. See [`.env.example`](.env.example) and [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables).
3. Deploy and open `/api/health` on the deployment. The app initializes its tables and reports `db: "ready"` when the database is reachable. Submit a teach-back to verify the model connection.
