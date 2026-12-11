# RootTrace — ≤3-Minute Demo Video Recording Script (Target: 2:45)

**Live Demo URL** <https://roottrace-9iqy.onrender.com>

**GitHub Repo URL** <https://github.com/mkcabrera566-lgtm/roottrace>

> **Recording Setup**: 1920×1080 or 1440×900 browser window, clean fresh session (clear `roottrace_sid` cookie before recording so nodes start `Unvisited`), microphone clear, zero cuts or fake mocks — 100% real live AI responses.

---

## 0:00 – 0:25 | The Problem & Hook (25s)
- **Visual**: Show RootTrace home screen at `Base Cases & Recursive Progress` (3-pane workspace: Concept Map on left, Teach-Back in center, Source Evidence on right).
- **Narration**:
  > "Students studying dense STEM courses often think they understand a topic because they recognize the notes—until an exam exposes a hidden prerequisite gap. Generic AI chatbots just give unstructured replies and often hallucinate citations. This is **RootTrace**: a prerequisite-grounded diagnostic teach-back studio that traces misconceptions back to verified source evidence and proves mastery with a locked transfer re-test."

## 0:25 – 1:05 | Live AI Diagnosis + 6-Level Deterministic Verification (40s)
- **Visual**:
  1. Click **`Load Sample Misconception (Live AI Test)`** on `Base Cases & Recursive Progress` (student wrongly thinks recursive calls reuse one stack frame and overwrite `n`).
  2. Click **`Run diagnosis`** (live call to DashScope `qwen-plus`).
  3. Point to the result appearing across all 3 panes:
     - **Left Pane**: Red animated arrow from `Activation Records & The Call Stack → Base Cases & Recursive Progress`.
     - **Center Pane**: `Prerequisite gap` badge + verified student quote + **`Backtrack to Prerequisite: Activation Records & The Call Stack`** button.
     - **Right Pane**: Yellow `<mark>` highlight on exact prerequisite evidence `cs-call-stack-e1`.
  4. Open **Verification Audit & Provenance** drawer showing **6/6 green `Pass`** + `CC BY 4.0` Source Manifest.
- **Narration**:
  > "Watch what happens when a student explains base cases with a hidden call-stack misconception. RootTrace doesn't just chat back—it runs a real LLM diagnosis and then passes it through a 6-level deterministic server verifier: checking the evidence ID whitelist, prerequisite scope, exact quote alignment in both the textbook and the student's answer, and the immutable DAG whitelist. Every check passes, the exact prerequisite passage is highlighted, and the concept map traces the gap straight back to Call Stack."

## 1:05 – 1:45 | Transfer Re-Test & Before / After Proof (40s)
- **Visual**:
  1. Scroll smoothly to **Transfer re-test** (`Locked question` generated from the diagnosis).
  2. Paste/type an accurate answer explaining 3 distinct stack frames (`n = 3, 2, 1`) and click **`Submit re-test`**.
  3. Show the live **`Fixed`** verdict, verified answer quote, and the **Before / After** comparison card (`Prerequisite gap → Fixed`) + Concept Map node turning emerald **`Fixed`**.
- **Narration**:
  > "Next, instead of passive reading, the student answers a locked transfer question graded against a stored rubric. RootTrace verifies the student's answer quote, marks the concept Fixed, and records a side-by-side Before and After comparison so students can see exactly what misconception they resolved."

## 1:45 – 2:20 | Accessibility + Cross-Subject Generalization (35s)
- **Visual**:
  1. Toggle **`Readable Mode`** in the header (typography and contrast visibly expand), then toggle back.
  2. Click **`EN / 中文`** in the header to enable **Bilingual Accessibility Mode**. Point to the Simplified Chinese UI, the verbatim English textbook `<mark>` highlight, and the audit’s **6/6 P0–3 checks**. Play Web Speech Read-Aloud briefly (`zh-CN` in Chinese mode, `en-US` in English mode), then stop it and switch back to English.
  3. Open **`Keyboard Shortcuts`**, dismiss with `Escape`, and use `Tab` / `Enter` on the **Node Navigator**.
  4. Switch the Course Module dropdown/switcher to **Biology: Membrane Potential, Action Potentials & Synaptic Transmission** to show the second verified 6-node DAG.
- **Narration**:
  > "Judges can start in English. One click switches the interface, sample misconceptions, new AI diagnosis and re-test feedback, and Read-Aloud to Simplified Chinese. The highlighted textbook quote stays verbatim in English and still passes all six deterministic checks. Readable Mode and keyboard navigation work here and in our second module, Cellular Neurobiology."

## 2:20 – 2:45 | Architecture, Testing & Closing (25s)
- **Visual**: Briefly show the `Verification Audit & Provenance` drawer or the terminal summary showing **89/89 Vitest tests** passing.
- **Narration**:
  > "We built RootTrace during Ryze Hacks 2026 with Next.js 15, TypeScript, and Drizzle/libSQL. All 89 Vitest tests pass. Our submission lists the AI tools we used and documents the CC BY 4.0 course content. Thank you!"
