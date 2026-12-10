"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { NextResponse } from "next/server";
import { ArrowRight, ChevronDown, FlaskConical, GitBranch, History, Keyboard, Lock, Send, Square, Volume2 } from "lucide-react";
import { buildStudyReportMarkdown } from "@/lib/export-report";
import { ConceptDagPanel, StatusPill } from "./ConceptDagPanel";
import { EvidenceAuditPanel } from "./EvidenceAuditPanel";

type Payload<T> = Awaited<T> extends infer Result
  ? Result extends NextResponse<infer Body> ? Body : never
  : never;
type ModulesResponse = Payload<ReturnType<typeof import("@/app/api/modules/route").GET>>;
type ReadyHealth = { ok: true; db: "ready"; llm_configured: boolean; model: string; timestamp: string };
type DiagnoseResponse = Extract<Payload<ReturnType<typeof import("@/app/api/diagnose/route").POST>>, { attemptId: string }>;
type RetestResponse = Extract<Payload<ReturnType<typeof import("@/app/api/retest/route").POST>>, { retestId: string }>;
type Pending = { kind: "diagnose" | "retest"; key: string };

const samples: Partial<Record<string, string>> = {
  "base-case": "In sum(n), I think all recursive calls reuse the same stack frame and overwrite n. When the base case returns zero, the previous values of n are gone, so the waiting calls cannot add their own values.",
  memoization: "Memoization cannot help recursive Fibonacci because calls from different branches are different subproblems, even when they have the same argument. Each branch must compute fib(3) independently.",
  "threshold-depolarization": "I think crossing threshold starts a spike, but a stimulus twice as strong pushes the same neuron to produce a spike twice as tall.",
  "refractory-period": "During the absolute refractory period, I think a stronger stimulus can force the inactivated sodium channels to reopen and trigger another spike straight away.",
};

async function request<T>(url: string, body?: object, signal = AbortSignal.timeout(45_000)): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal,
      ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error(signal.aborted
      ? "The request timed out. Try again."
      : "Could not reach RootTrace. Check your connection and try again.");
  }
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
      ? payload.error : undefined;
    if (response.status === 400) throw new Error(message ?? "The request was invalid. Check your input.");
    if (response.status === 429) throw new Error(message ?? "Rate limit reached. Try again later.");
    if (response.status === 404) throw new Error(message ?? "This attempt could not be found in your session.");
    throw new Error("The server could not complete the request. Try again.");
  }
  return response.json();
}

function submitShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
}

function ReadAloudButton({ text }: { text: string }) {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const activeUtterance = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    setSupported(Boolean(window.speechSynthesis) && typeof window.SpeechSynthesisUtterance === "function");
  }, []);

  useEffect(() => {
    setSpeaking(false);
    return () => {
      if (activeUtterance.current) {
        activeUtterance.current = null;
        window.speechSynthesis.cancel();
      }
    };
  }, [text]);

  function toggleSpeech() {
    const synth = window.speechSynthesis;
    if (activeUtterance.current) {
      activeUtterance.current = null;
      synth.cancel();
      setSpeaking(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en";
    function finish() {
      if (activeUtterance.current !== utterance) return;
      activeUtterance.current = null;
      setSpeaking(false);
    }
    utterance.onend = finish;
    utterance.onerror = finish;
    activeUtterance.current = utterance;
    setSpeaking(true);
    synth.speak(utterance);
  }

  if (!supported) return null;
  return (
    <button type="button" className="button" aria-label="Read aloud (Listen or Stop)" aria-pressed={speaking}
      onClick={toggleSpeech}>
      {speaking ? <Square size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
      {speaking ? "Stop" : "Listen"}
    </button>
  );
}

export function RootTraceWorkspace() {
  const [data, setData] = useState<ModulesResponse>();
  const [health, setHealth] = useState<ReadyHealth | null>();
  const [loadError, setLoadError] = useState("");
  const [loadVersion, setLoadVersion] = useState(0);
  const [historyError, setHistoryError] = useState("");
  const [readable, setReadable] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState<string>();
  const [selectedNodes, setSelectedNodes] = useState<Record<string, string>>({});
  const [teachDrafts, setTeachDrafts] = useState<Record<string, string>>({});
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [diagnoses, setDiagnoses] = useState<Record<string, DiagnoseResponse & { teachBack: string }>>({});
  const [grades, setGrades] = useState<Record<string, RetestResponse>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<Pending>();
  const requestInFlight = useRef(false);
  const shortcutsTrigger = useRef<HTMLButtonElement>(null);
  const studyHeading = useRef<HTMLHeadingElement>(null);
  const teachInput = useRef<HTMLTextAreaElement>(null);
  const [focusTarget, setFocusTarget] = useState<"study" | "teach-back">();

  useEffect(() => {
    let active = true;
    request<ModulesResponse>("/api/modules").then(result => {
      if (active) setData(result);
    }).catch((error: Error) => {
      if (active) setLoadError(error.message);
    });
    return () => { active = false; };
  }, [loadVersion]);

  useEffect(() => {
    let active = true;
    async function checkHealth() {
      const result = await request<ReadyHealth>("/api/health", undefined, AbortSignal.timeout(10_000))
        .catch(() => null);
      if (active) setHealth(result);
    }
    void checkHealth();
    const interval = window.setInterval(checkHealth, 60_000);
    return () => { active = false; window.clearInterval(interval); };
  }, []);

  useEffect(() => {
    if (focusTarget === "study") studyHeading.current?.focus();
    if (focusTarget === "teach-back") teachInput.current?.focus();
    if (focusTarget) setFocusTarget(undefined);
  }, [focusTarget]);

  useEffect(() => {
    if (!showShortcuts) return;

    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      setShowShortcuts(false);
      shortcutsTrigger.current?.focus();
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showShortcuts]);

  const course = data?.modules.find(module => module.module_id === (selectedModuleId ?? data.manifest.module_id))
    ?? data?.modules[0];
  const manifest = course && data?.manifests[course.module_id];
  const hasModuleHistory = data?.history.some(attempt => attempt.module_id === course?.module_id) ?? false;
  const node = course?.nodes.find(candidate => candidate.id === selectedNodes[course.module_id])
    ?? course?.nodes.find(candidate => candidate.id === "base-case") ?? course?.nodes[0];
  const liveDiagnosis = node ? diagnoses[node.id] : undefined;
  const savedAttempt = data?.history.find(attempt => attempt.module_id === course?.module_id && attempt.node_id === node?.id);
  const diagnosis = liveDiagnosis?.diagnosis ?? (savedAttempt && {
    ...savedAttempt,
    summary: null,
    source_span: savedAttempt.source_span_start !== null && savedAttempt.source_span_end !== null
      ? { start: savedAttempt.source_span_start, end: savedAttempt.source_span_end } : null,
  });
  const diagnosisSummary = diagnosis?.summary?.trim();
  const unverified = diagnosis?.diagnosis_type === "UNVERIFIED";
  const attemptId = liveDiagnosis?.attemptId ?? savedAttempt?.id;
  const savedGrade = attemptId === savedAttempt?.id ? savedAttempt?.retests[0] : undefined;
  const liveGrade = attemptId ? grades[attemptId] : undefined;
  const grade = liveGrade?.retest ?? savedGrade;
  const verifiedAnswerQuote = liveGrade
    ? (liveGrade.retest.quote_verified ? liveGrade.retest.evidence_quote : "")
    : (savedGrade?.verdict !== "UNVERIFIED" ? savedGrade?.evidence_quote : "");
  const gapTarget = diagnosis?.diagnosis_type === "PREREQUISITE_GAP"
    ? course?.nodes.find(candidate => candidate.id === diagnosis.target_prereq_id) : undefined;
  const teachText = node ? teachDrafts[node.id] ?? savedAttempt?.teach_back_text ?? "" : "";
  const answerText = attemptId ? answerDrafts[attemptId] ?? "" : "";
  const beforeText = liveGrade?.comparison.beforeTeachBack ?? liveDiagnosis?.teachBack ?? savedAttempt?.teach_back_text;
  const afterText = liveGrade?.comparison.afterAnswer ?? savedGrade?.answer_text;
  const model = liveDiagnosis?.audit.model ?? health?.model ?? "qwen-plus";
  const liveLabel = health === undefined ? "Checking service" : !health?.ok ? "Service unavailable"
    : health.llm_configured ? "Live AI configured" : "AI key missing";

  function selectNode(nodeId: string, focus?: "study" | "teach-back") {
    if (!course) return;
    setSelectedNodes(current => ({ ...current, [course.module_id]: nodeId }));
    if (focus) setFocusTarget(focus);
  }

  function loadSample() {
    const sampleNode = node && samples[node.id] ? node : course?.nodes.find(candidate => samples[candidate.id]);
    if (!sampleNode) return;
    const sample = samples[sampleNode.id];
    if (!sample) return;
    setTeachDrafts(drafts => ({ ...drafts, [sampleNode.id]: sample }));
    setErrors(current => ({ ...current, [sampleNode.id]: "" }));
    selectNode(sampleNode.id, "teach-back");
  }

  function exportStudyReport() {
    if (!data || !course || !manifest || !hasModuleHistory) return;
    const markdown = buildStudyReportMarkdown({ course, history: data.history, manifest });
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `roottrace-${course.module_id}-report.md`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  async function refreshHistory() {
    try {
      setData(await request<ModulesResponse>("/api/modules"));
      setHistoryError("");
    } catch {
      setHistoryError("Session history could not be refreshed.");
    }
  }

  async function submitAttempt(event: FormEvent<HTMLFormElement>, kind: Pending["kind"]) {
    event.preventDefault();
    if (!node || !course || requestInFlight.current) return;
    const key = kind === "diagnose" ? node.id : attemptId;
    if (!key) return;
    const input = (kind === "diagnose" ? teachText : answerText).trim();
    const [min, max] = kind === "diagnose" ? [10, 1200] : [5, 800];
    if (input.length < min || input.length > max) {
      setErrors(current => ({ ...current, [key]: `Enter ${min}–${max} characters, excluding surrounding whitespace.` }));
      return;
    }
    requestInFlight.current = true;
    setPending({ kind, key });
    setErrors(current => ({ ...current, [key]: "" }));
    try {
      if (kind === "diagnose") {
        const result = await request<DiagnoseResponse>("/api/diagnose", {
          moduleId: course.module_id, nodeId: node.id, teachBackText: input,
        });
        setDiagnoses(current => ({ ...current, [key]: { ...result, teachBack: input } }));
      } else {
        const result = await request<RetestResponse>("/api/retest", { attemptId: key, answerText: input });
        setGrades(current => ({ ...current, [key]: result }));
      }
      await refreshHistory();
    } catch (error) {
      const message = error instanceof Error ? error.message : "The request failed. Try again.";
      setErrors(current => ({ ...current, [key]: message }));
    } finally {
      requestInFlight.current = false;
      setPending(undefined);
    }
  }

  const nodeStates = useMemo(() => {
    const states = { ...data?.nodeStates };
    for (const [id, result] of Object.entries(diagnoses)) {
      states[id] = grades[result.attemptId]?.retest.verdict
        ?? data?.history.find(attempt => attempt.id === result.attemptId)?.retests[0]?.verdict
        ?? result.diagnosis.diagnosis_type;
    }
    for (const attempt of data?.history ?? []) {
      const result = grades[attempt.id];
      if (result && !diagnoses[attempt.node_id]
        && data?.history.find(item => item.module_id === attempt.module_id && item.node_id === attempt.node_id)?.id === attempt.id) {
        states[attempt.node_id] = result.retest.verdict;
      }
    }
    return states;
  }, [data, diagnoses, grades]);

  return (
    <div className={readable ? "workspace readable-mode" : "workspace"}>
      <header className="site-header">
        <div className="header-inner">
          <div className="brand">
            <span className="brand-icon"><GitBranch size={22} aria-hidden="true" /></span>
            <div><h1>RootTrace</h1><p>Diagnostic teach-back studio</p></div>
          </div>
          <div className="header-actions">
            {data && course && (
              <label className="module-switcher">
                <span>Course module</span>
                <select className="button toolbar-button" value={course.module_id}
                  onChange={event => setSelectedModuleId(event.target.value)}>
                  {data.modules.map(module => <option key={module.module_id} value={module.module_id}>{module.title}</option>)}
                </select>
              </label>
            )}
            <button type="button" className="button toolbar-button" aria-pressed={readable}
              onClick={() => setReadable(value => !value)}>Readable Mode</button>
            <button type="button" className="button toolbar-button" ref={shortcutsTrigger}
              aria-expanded={showShortcuts} aria-controls="keyboard-shortcuts"
              onClick={() => setShowShortcuts(value => !value)}>
              <Keyboard size={17} aria-hidden="true" /> Keyboard Shortcuts
            </button>
            <span className="health-pill" data-live={Boolean(health?.ok && health.llm_configured)} role="status">{liveLabel}</span>
          </div>
          <div className="shortcut-popover" id="keyboard-shortcuts" hidden={!showShortcuts}>
            <p><kbd>Tab</kbd> and <kbd>Enter</kbd> to select a concept in the Node Navigator.</p>
            <p><kbd>Ctrl</kbd> + <kbd>Enter</kbd> to submit either form. On Mac, use <kbd>⌘</kbd> + <kbd>Enter</kbd>.</p>
          </div>
        </div>
      </header>
      {data && course && node && manifest ? (
        <div className="workspace-grid">
          <ConceptDagPanel key={course.module_id} course={course} nodeStates={nodeStates} currentNodeId={node.id}
            gapTargetId={gapTarget?.id} onSelect={selectNode} />
          <div className="study-pane">
            <section className="panel study-card" aria-labelledby="study-heading">
              <div className="study-meta">
                <span className="level-tag">Level {node.level}</span>
                <StatusPill status={nodeStates[node.id] ?? "UNVISITED"} />
                <ReadAloudButton key={`${course.module_id}/${node.id}`}
                  text={!unverified && diagnosisSummary ? diagnosisSummary : `${node.title}. ${node.summary}`} />
              </div>
              <h2 id="study-heading" ref={studyHeading} tabIndex={-1}>{node.title}</h2>
              <p>{node.summary}</p>
              {node.prereq_ids.length > 0 && (
                <div className="prereq-list">
                  <span>Prerequisites</span>
                  {node.prereq_ids.map(id => (
                    <button key={id} type="button" className="button chip" onClick={() => selectNode(id, "study")}>
                      {course.nodes.find(candidate => candidate.id === id)?.title ?? id}<ArrowRight size={15} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="panel form-card" aria-labelledby="teach-back-heading">
              <h2 id="teach-back-heading">Teach-back</h2>
              <form onSubmit={event => void submitAttempt(event, "diagnose")}>
                <label htmlFor="teach-back">Explain this concept in your own words.</label>
                <textarea id="teach-back" ref={teachInput} value={teachText} onKeyDown={submitShortcut}
                  onChange={event => setTeachDrafts(current => ({ ...current, [node.id]: event.target.value }))}
                  minLength={10} maxLength={1200} required aria-describedby="teach-count"
                  placeholder="How does it work? Try explaining what happens in a concrete example." />
                <div className="field-meta" id="teach-count"><span>10–1,200 characters</span><span>{teachText.length} / 1200</span></div>
                {errors[node.id] && <p className="notice" role="alert">{errors[node.id]}</p>}
                <div className="form-actions">
                  <button className="button primary" type="submit" disabled={Boolean(pending)} aria-keyshortcuts="Control+Enter Meta+Enter">
                    <Send size={16} aria-hidden="true" /> Run diagnosis
                  </button>
                  <button className="button sample-button" type="button" onClick={loadSample}>
                    <FlaskConical size={16} aria-hidden="true" /> Load Sample Misconception (Live AI Test)
                  </button>
                </div>
                {pending?.kind === "diagnose" && pending.key === node.id &&
                  <p className="progress-text" role="status">Running live diagnosis…</p>}
              </form>
            </section>

            {diagnosis && (
              <section className="panel result-card" aria-labelledby="diagnosis-heading" aria-live="polite">
                <div className="section-heading">
                  <h2 id="diagnosis-heading">Grounded diagnosis</h2>
                  <StatusPill status={diagnosis.diagnosis_type} />
                </div>
                {unverified || !diagnosisSummary ? (
                  <>
                    <p>{diagnosis.verification_failure_reason?.trim() || (unverified
                      ? "RootTrace couldn’t verify this diagnosis."
                      : "A diagnosis summary is unavailable for this attempt.")}</p>
                    <p>Your draft is preserved above — you can edit and retry.</p>
                  </>
                ) : <p>{diagnosisSummary}</p>}
                {diagnosis.citation_verified && diagnosis.student_quote && (
                  <blockquote><span className="quote-label">Your explanation</span>{diagnosis.student_quote}</blockquote>
                )}
                {diagnosis.evidence_id && <span className="evidence-id">{diagnosis.evidence_id}</span>}
                {gapTarget && (
                  <button type="button" className="button backtrack" onClick={() => selectNode(gapTarget.id, "study")}>
                    Backtrack to Prerequisite: {gapTarget.title} <span aria-hidden="true">→</span>
                  </button>
                )}
              </section>
            )}

            {diagnosis?.retest_question && attemptId && (
              <section className="panel form-card" aria-labelledby="retest-heading">
                <div className="section-heading">
                  <h2 id="retest-heading">Transfer re-test</h2>
                  <span className="level-tag"><Lock size={13} aria-hidden="true" /> Locked question</span>
                </div>
                <p className="retest-question" id="retest-question">{diagnosis.retest_question}</p>
                <form onSubmit={event => void submitAttempt(event, "retest")}>
                  <label htmlFor="retest-answer">Your answer</label>
                  <textarea id="retest-answer" value={answerText} onKeyDown={submitShortcut}
                    onChange={event => setAnswerDrafts(current => ({ ...current, [attemptId]: event.target.value }))}
                    minLength={5} maxLength={800} required aria-describedby="retest-question answer-count" />
                  <div className="field-meta" id="answer-count"><span>5–800 characters</span><span>{answerText.length} / 800</span></div>
                  {errors[attemptId] && <p className="notice" role="alert">{errors[attemptId]}</p>}
                  <button className="button primary" type="submit" disabled={Boolean(pending)} aria-keyshortcuts="Control+Enter Meta+Enter">
                    <Send size={16} aria-hidden="true" /> Submit re-test
                  </button>
                  {pending?.kind === "retest" && pending.key === attemptId &&
                    <p className="progress-text" role="status">Grading your answer…</p>}
                </form>
                {grade && (
                  <div className="grade" aria-live="polite">
                    <StatusPill status={grade.verdict} />
                    <p>{grade.feedback}</p>
                    {verifiedAnswerQuote && <blockquote><span className="quote-label">Verified answer quote</span>{verifiedAnswerQuote}</blockquote>}
                  </div>
                )}
              </section>
            )}

            <section className="panel comparison-card" aria-labelledby="comparison-heading">
              <div className="section-heading">
                <h2 id="comparison-heading">Before / After</h2>
                <button type="button" className="button" disabled={!hasModuleHistory} onClick={exportStudyReport}>
                  Export Study Report (.md)
                </button>
              </div>
              {diagnosis && beforeText ? (
                <div className="comparison-grid">
                  <div><h3>Initial Teach-Back</h3><StatusPill status={diagnosis.diagnosis_type} /><p>{beforeText}</p></div>
                  <div><h3>Transfer Re-Test Answer</h3>
                    {grade && <StatusPill status={grade.verdict} />}
                    <p>{afterText ?? "Awaiting a re-test answer."}</p>
                  </div>
                </div>
              ) : <p>Submit a teach-back to start your comparison.</p>}
              <details className="history" open>
                <summary><History size={17} aria-hidden="true" /> Recent session history
                  <ChevronDown size={16} className="disclosure-chevron" aria-hidden="true" />
                </summary>
                {historyError && <p className="notice" role="status">{historyError}</p>}
                {data.history.length === 0 ? <p>No attempts yet.</p> : (
                  <ul>
                    {data.history.map(attempt => (
                      <li key={attempt.id}>
                        <strong>{data.modules.find(module => module.module_id === attempt.module_id)
                          ?.nodes.find(candidate => candidate.id === attempt.node_id)?.title ?? attempt.node_id}</strong>
                        <div className="history-status">
                          <StatusPill status={attempt.diagnosis_type} />
                          {attempt.retests[0] && <><span aria-label="then">→</span><StatusPill status={attempt.retests[0].verdict} /></>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            </section>
          </div>
          <EvidenceAuditPanel course={course} node={node} diagnosis={diagnosis} manifest={manifest} model={model} />
        </div>
      ) : (
        <div className="workspace-grid loading-layout">
          <section className="panel form-card">
            {loadError ? <>
              <p role="alert">{loadError}</p>
              <button className="button primary" type="button" onClick={() => {
                setLoadError("");
                setLoadVersion(version => version + 1);
              }}>Retry loading workspace</button>
            </> : <p role="status">{data ? "No course modules are available." : "Loading workspace…"}</p>}
          </section>
        </div>
      )}
    </div>
  );
}
