# RootTrace

**Live Demo** [roottrace-9iqy.onrender.com](https://roottrace-9iqy.onrender.com)

**GitHub Repository** [mkcabrera566-lgtm/roottrace](https://github.com/mkcabrera566-lgtm/roottrace)

Judges, the demo runs on Render Free. The first load after inactivity may take about 30–50 seconds to wake up.

RootTrace is a **Prerequisite-Grounded Diagnostic Teach-Back Studio** for **Ryze Hacks 2026**, in the **AI in Education / Undergraduate Division**. Learners explain a concept in their own words, trace a diagnosed gap to a prerequisite, and try a transfer question after revisiting the material.

## How it works

- **Two validated six-node prerequisite DAGs.** Use the course selector to switch between **Recursion, Call Stack & Dynamic Programming** (CS) and **Membrane Potential, Action Potentials & Synaptic Transmission** (Biology).
- **P0–3 six-level deterministic evidence verifier.** Local checks verify the current node, evidence ID, evidence scope, source quote, student quote, and prerequisite target. Failed verification withholds citation highlighting and surfaces the reason in the audit panel.
- **Prerequisite backtracking and locked-rubric transfer re-test.** A verified prerequisite gap links to the prerequisite concept. Re-test grading uses the question and rubric saved with the diagnosis.
- **Before/after comparison.** The workspace displays the initial teach-back alongside the transfer answer and its verdict.
- **Verified Study Report export.** Download a Markdown report of the selected module’s recent session attempts, citation verification results, and transfer re-tests directly from the browser.
- **Keyboard-first navigation and Readable Mode.** Use the Node Navigator and keyboard form shortcuts. Readable Mode increases text size, spacing, and contrast.
- **Browser-native read-aloud.** In supported browsers, use **Listen** and **Stop** to hear the current concept or its verified diagnosis summary through the Web Speech API.
- **EN / 中文 Bilingual Accessibility Mode.** RootTrace defaults to English so judges can start immediately. The one-click header toggle switches the UI, sample misconceptions, and new AI diagnosis and re-test feedback to Simplified Chinese. Web Speech Read-Aloud switches from `en-US` to `zh-CN`. Verbatim English textbook `<mark>` highlights still require all six P0–3 deterministic checks to pass.

## AI tool disclosure

The team used **Gemini and Codex for coding assistance during the hackathon window**. At runtime, an OpenAI-compatible model returns proposals in **JSON Object** mode. The server applies local Zod validation and deterministic evidence verification before displaying verified citations. The example configuration uses DashScope `qwen-plus`.

## Content provenance

Both modules include original RootTrace course notes under CC BY 4.0. The provenance audit records zero incorporated third-party text, figures, code, or translations. The Biology notes were drafted with Codex and are pending human review. [Source manifest](content/source_manifest.json) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## Local development

1. Run `npm install`.
2. Copy `.env.example` to `.env.local` and set `LLM_API_KEY` for live diagnosis and re-tests. Keep `DATABASE_URL=file:./data/roottrace.db` to use local SQLite via libSQL.
3. Run `npm run dev` and open `http://localhost:3000`.
4. Run `npm test` to verify **89/89 Vitest tests** pass and `npm run build` for the production build.

## Deploy on Render Free with Turso Free Tier

The live demo uses the Render Free Web Service defined in [`render.yaml`](render.yaml), Turso Free Tier for libSQL, and DashScope `qwen-plus`. Set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` from Turso and `LLM_API_KEY` from DashScope in Render. The service uses `/api/health` for its health check.

## Deploy on Vercel with Turso Free Tier

1. Create a libSQL database on the Turso Free Tier. With the Turso CLI, run `turso db create roottrace`, `turso db show roottrace --url`, and `turso db tokens create roottrace` to get the database URL and a write-capable token. [Turso quickstart](https://docs.turso.tech/quickstart)
2. Import the repository into Vercel using the Next.js preset. Set `DATABASE_URL` to the Turso `libsql://` URL and `DATABASE_AUTH_TOKEN` to the token. Also set the server-side `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` for a provider that supports JSON Object mode. See [`.env.example`](.env.example) and [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables).
3. Deploy and run `npm run verify:deploy -- <url>` to check database readiness, LLM configuration, module counts, and the `nosniff` response header. Submit a teach-back to verify the model connection.
