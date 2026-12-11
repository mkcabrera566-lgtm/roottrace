"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { NextResponse } from "next/server";
import { ArrowRight, ChevronDown, FlaskConical, GitBranch, History, Keyboard, Lock, Send, Square, Volume2 } from "lucide-react";
import { buildStudyReportMarkdown } from "@/lib/export-report";
import { SAMPLE_MISCONCEPTIONS, UI_COPY, type UiLang } from "@/lib/i18n";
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

type ErrorKey = keyof (typeof UI_COPY)["en"]["errors"];
type FormError = RequestError | { min: number; max: number };

class RequestError extends Error {
  constructor(readonly key: ErrorKey, serverMessage?: string) {
    super(serverMessage ?? UI_COPY.en.errors[key]);
  }

  localized(lang: UiLang) {
    return lang === "en" ? this.message : UI_COPY.zh.errors[this.key];
  }
}

function formErrorText(error: FormError, lang: UiLang) {
  return error instanceof RequestError
    ? error.localized(lang)
    : UI_COPY[lang].characterRange(error.min, error.max);
}

async function request<T>(url: string, body?: object, signal = AbortSignal.timeout(45_000)): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      signal,
      ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new RequestError(signal.aborted ? "timeout" : "connection");
  }
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const message = payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
      ? payload.error : undefined;
    if (response.status === 400) throw new RequestError("invalidRequest", message);
    if (response.status === 429) throw new RequestError("rateLimit", message);
    if (response.status === 404) throw new RequestError("attemptMissing", message);
    throw new RequestError("server");
  }
  return response.json().catch(() => { throw new RequestError("server"); });
}

function submitShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
}

function ReadAloudButton({ text, lang }: { text: string; lang: UiLang }) {
  const copy = UI_COPY[lang].workspace;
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
  }, [text, lang]);

  function toggleSpeech() {
    const synth = window.speechSynthesis;
    if (activeUtterance.current) {
      activeUtterance.current = null;
      synth.cancel();
      setSpeaking(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "zh" ? "zh-CN" : "en-US";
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
    <button type="button" className="button" aria-label={copy.readAloud} aria-pressed={speaking}
      onClick={toggleSpeech}>
      {speaking ? <Square size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
      {speaking ? copy.stop : copy.listen}
    </button>
  );
}

export function RootTraceWorkspace() {
  const [languagePreference, setLanguagePreference] = useState<UiLang>();
  const lang = languagePreference ?? "en";
  const { workspace: copy, errors: errorCopy } = UI_COPY[lang];
  const samples = SAMPLE_MISCONCEPTIONS[lang];
  const [data, setData] = useState<ModulesResponse>();
  const [health, setHealth] = useState<ReadyHealth | null>();
  const [loadError, setLoadError] = useState<RequestError>();
  const [loadVersion, setLoadVersion] = useState(0);
  const [historyError, setHistoryError] = useState(false);
  const [readable, setReadable] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [selectedModuleId, setSelectedModuleId] = useState<string>();
  const [selectedNodes, setSelectedNodes] = useState<Record<string, string>>({});
  const [teachDrafts, setTeachDrafts] = useState<Record<string, string>>({});
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [diagnoses, setDiagnoses] = useState<Record<string, DiagnoseResponse & { teachBack: string }>>({});
  const [grades, setGrades] = useState<Record<string, RetestResponse>>({});
  const [errors, setErrors] = useState<Partial<Record<string, FormError>>>({});
  const [pending, setPending] = useState<Pending>();
  const requestInFlight = useRef(false);
  const shortcutsTrigger = useRef<HTMLButtonElement>(null);
  const studyHeading = useRef<HTMLHeadingElement>(null);
  const teachInput = useRef<HTMLTextAreaElement>(null);
  const [focusTarget, setFocusTarget] = useState<"study" | "teach-back">();

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("roottrace_lang");
      if (saved === "en" || saved === "zh") setLanguagePreference(current => current ?? saved);
    } catch {
      // The toggle still works for this visit if browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!languagePreference) return;
    try {
      window.localStorage.setItem("roottrace_lang", languagePreference);
    } catch {
      // Browser storage may be disabled.
    }
  }, [languagePreference]);

  useEffect(() => {
    let active = true;
    request<ModulesResponse>("/api/modules").then(result => {
      if (active) setData(result);
    }).catch((error: unknown) => {
      if (active) setLoadError(error instanceof RequestError ? error : new RequestError("requestFailed"));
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
  const workspaceReady = data && course && node && manifest;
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
  const liveLabel = health === undefined ? copy.checkingService : !health?.ok ? copy.serviceUnavailable
    : health.llm_configured ? copy.liveConfigured : copy.keyMissing;
  const teachError = node && errors[node.id];
  const answerError = attemptId && errors[attemptId];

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
    setErrors(current => ({ ...current, [sampleNode.id]: undefined }));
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
      setHistoryError(false);
    } catch {
      setHistoryError(true);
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
      setErrors(current => ({ ...current, [key]: { min, max } }));
      return;
    }
    requestInFlight.current = true;
    setPending({ kind, key });
    setErrors(current => ({ ...current, [key]: undefined }));
    try {
      if (kind === "diagnose") {
        const result = await request<DiagnoseResponse>("/api/diagnose", {
          moduleId: course.module_id, nodeId: node.id, teachBackText: input, lang,
        });
        setDiagnoses(current => ({ ...current, [key]: { ...result, teachBack: input } }));
      } else {
        const result = await request<RetestResponse>("/api/retest", { attemptId: key, answerText: input, lang });
        setGrades(current => ({ ...current, [key]: result }));
      }
      await refreshHistory();
    } catch (error) {
      const formError = error instanceof RequestError ? error : new RequestError("requestFailed");
      setErrors(current => ({ ...current, [key]: formError }));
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
    <div className={readable ? "workspace readable-mode" : "workspace"} lang={lang === "zh" ? "zh-CN" : "en"}>
      <a className="skip-link" href="#main-content">{copy.skipToMain}</a>
      <header className="site-header">
        <div className="header-inner">
          <div className="brand">
            <span className="brand-icon"><GitBranch size={22} aria-hidden="true" /></span>
            <div><h1>RootTrace</h1><p>{copy.tagline}</p></div>
          </div>
          <div className="header-actions">
            {data && course && (
              <label className="module-switcher">
                <span>{copy.module}</span>
                <select className="button toolbar-button" value={course.module_id}
                  onChange={event => setSelectedModuleId(event.target.value)}>
                  {data.modules.map(module => <option key={module.module_id} value={module.module_id} lang="en">{module.title}</option>)}
                </select>
              </label>
            )}
            <button type="button" className="button toolbar-button" aria-pressed={lang === "zh"}
              aria-label={copy.languageToggle} onClick={() => setLanguagePreference(lang === "en" ? "zh" : "en")}>
              <span lang="en">EN</span> / <span lang="zh-CN">中文</span>
            </button>
            <button type="button" className="button toolbar-button" aria-pressed={readable}
              onClick={() => setReadable(value => !value)}>{copy.readableMode}</button>
            <button type="button" className="button toolbar-button" ref={shortcutsTrigger}
              aria-expanded={showShortcuts} aria-controls="keyboard-shortcuts"
              onClick={() => setShowShortcuts(value => !value)}>
              <Keyboard size={17} aria-hidden="true" /> {copy.shortcuts}
            </button>
            <span className="health-pill" data-live={Boolean(health?.ok && health.llm_configured)} role="status">{liveLabel}</span>
          </div>
          <div className="shortcut-popover" id="keyboard-shortcuts" hidden={!showShortcuts}>
            <p><kbd>Tab</kbd>{copy.shortcutAnd}<kbd>Enter</kbd>{copy.shortcutNavigate}</p>
            <p><kbd>Ctrl</kbd> + <kbd>Enter</kbd>{copy.shortcutSubmit}<kbd>⌘</kbd> + <kbd>Enter</kbd>{copy.shortcutEnd}</p>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className={workspaceReady ? "workspace-grid" : "workspace-grid loading-layout"}>
        {workspaceReady ? <>
          <ConceptDagPanel key={course.module_id} course={course} nodeStates={nodeStates} currentNodeId={node.id}
            gapTargetId={gapTarget?.id} onSelect={selectNode} lang={lang} />
          <div className="study-pane">
            <section className="panel study-card" aria-labelledby="study-heading">
              <div className="study-meta">
                <span className="level-tag">{copy.level} {node.level}</span>
                <StatusPill status={nodeStates[node.id] ?? "UNVISITED"} lang={lang} />
                <ReadAloudButton key={`${course.module_id}/${node.id}`} lang={lang}
                  text={!unverified && diagnosisSummary ? diagnosisSummary : `${node.title}. ${node.summary}`} />
              </div>
              <h2 id="study-heading" ref={studyHeading} tabIndex={-1} lang="en">{node.title}</h2>
              <p lang="en">{node.summary}</p>
              {node.prereq_ids.length > 0 && (
                <div className="prereq-list">
                  <span>{copy.prerequisites}</span>
                  {node.prereq_ids.map(id => (
                    <button key={id} type="button" className="button chip" onClick={() => selectNode(id, "study")}>
                      <span lang="en">{course.nodes.find(candidate => candidate.id === id)?.title ?? id}</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="panel form-card" aria-labelledby="teach-back-heading">
              <h2 id="teach-back-heading">{copy.teachBack}</h2>
              <form onSubmit={event => void submitAttempt(event, "diagnose")}>
                <label htmlFor="teach-back">{copy.teachLabel}</label>
                <textarea id="teach-back" ref={teachInput} value={teachText} onKeyDown={submitShortcut}
                  onChange={event => setTeachDrafts(current => ({ ...current, [node.id]: event.target.value }))}
                  minLength={10} maxLength={1200} required aria-describedby="teach-count"
                  placeholder={copy.teachHint} />
                <div className="field-meta" id="teach-count"><span>{copy.teachCount}</span><span>{teachText.length} / 1200</span></div>
                {teachError && <p className="notice" role="alert">{formErrorText(teachError, lang)}</p>}
                <div className="form-actions">
                  <button className="button primary" type="submit" disabled={Boolean(pending)} aria-keyshortcuts="Control+Enter Meta+Enter">
                    <Send size={16} aria-hidden="true" /> {copy.runDiagnosis}
                  </button>
                  <button className="button sample-button" type="button" onClick={loadSample}>
                    <FlaskConical size={16} aria-hidden="true" /> {copy.loadSample}
                  </button>
                </div>
                {pending?.kind === "diagnose" && pending.key === node.id &&
                  <p className="progress-text" role="status">{copy.diagnosing}</p>}
              </form>
            </section>

            {diagnosis && (
              <section className="panel result-card" aria-labelledby="diagnosis-heading" aria-live="polite">
                <div className="section-heading">
                  <h2 id="diagnosis-heading">{copy.diagnosis}</h2>
                  <StatusPill status={diagnosis.diagnosis_type} lang={lang} />
                </div>
                {unverified || !diagnosisSummary ? (
                  <>
                    <p>{(lang === "en" && diagnosis.verification_failure_reason?.trim()) || (unverified
                      ? errorCopy.diagnosisUnverified : errorCopy.summaryUnavailable)}</p>
                    <p>{copy.draftPreserved}</p>
                  </>
                ) : <p>{diagnosisSummary}</p>}
                {diagnosis.citation_verified && diagnosis.student_quote && (
                  <blockquote><span className="quote-label">{copy.yourExplanation}</span>{diagnosis.student_quote}</blockquote>
                )}
                {diagnosis.evidence_id && <span className="evidence-id">{diagnosis.evidence_id}</span>}
                {gapTarget && (
                  <button type="button" className="button backtrack" onClick={() => selectNode(gapTarget.id, "study")}>
                    <span>{copy.backtrack} <span lang="en">{gapTarget.title}</span></span>
                    <span aria-hidden="true">→</span>
                  </button>
                )}
              </section>
            )}

            {diagnosis?.retest_question && attemptId && (
              <section className="panel form-card" aria-labelledby="retest-heading">
                <div className="section-heading">
                  <h2 id="retest-heading">{copy.retest}</h2>
                  <span className="level-tag"><Lock size={13} aria-hidden="true" /> {copy.lockedQuestion}</span>
                </div>
                <p className="retest-question" id="retest-question">{diagnosis.retest_question}</p>
                <form onSubmit={event => void submitAttempt(event, "retest")}>
                  <label htmlFor="retest-answer">{copy.answerLabel}</label>
                  <textarea id="retest-answer" value={answerText} onKeyDown={submitShortcut}
                    onChange={event => setAnswerDrafts(current => ({ ...current, [attemptId]: event.target.value }))}
                    minLength={5} maxLength={800} required aria-describedby="retest-question answer-count" />
                  <div className="field-meta" id="answer-count"><span>{copy.answerCount}</span><span>{answerText.length} / 800</span></div>
                  {answerError && <p className="notice" role="alert">{formErrorText(answerError, lang)}</p>}
                  <button className="button primary" type="submit" disabled={Boolean(pending)} aria-keyshortcuts="Control+Enter Meta+Enter">
                    <Send size={16} aria-hidden="true" /> {copy.submitRetest}
                  </button>
                  {pending?.kind === "retest" && pending.key === attemptId &&
                    <p className="progress-text" role="status">{copy.grading}</p>}
                </form>
                {grade && (
                  <div className="grade" aria-live="polite">
                    <StatusPill status={grade.verdict} lang={lang} />
                    <p>{lang === "zh" && liveGrade?.retest.llm_error ? errorCopy.gradingUnavailable : grade.feedback}</p>
                    {verifiedAnswerQuote && <blockquote><span className="quote-label">{copy.verifiedAnswer}</span>{verifiedAnswerQuote}</blockquote>}
                  </div>
                )}
              </section>
            )}

            <section className="panel comparison-card" aria-labelledby="comparison-heading">
              <div className="section-heading">
                <h2 id="comparison-heading">{copy.comparison}</h2>
                <button type="button" className="button" disabled={!hasModuleHistory} onClick={exportStudyReport}>
                  {copy.exportReport}
                </button>
              </div>
              {diagnosis && beforeText ? (
                <div className="comparison-grid">
                  <div><h3>{copy.initialTeachBack}</h3><StatusPill status={diagnosis.diagnosis_type} lang={lang} /><p>{beforeText}</p></div>
                  <div><h3>{copy.retestAnswer}</h3>
                    {grade && <StatusPill status={grade.verdict} lang={lang} />}
                    <p>{afterText ?? copy.awaitingAnswer}</p>
                  </div>
                </div>
              ) : <p>{copy.startComparison}</p>}
              <details className="history" open>
                <summary><History size={17} aria-hidden="true" /> {copy.history}
                  <ChevronDown size={16} className="disclosure-chevron" aria-hidden="true" />
                </summary>
                {historyError && <p className="notice" role="status">{errorCopy.historyRefresh}</p>}
                {data.history.length === 0 ? <p>{copy.noAttempts}</p> : (
                  <ul>
                    {data.history.map(attempt => (
                      <li key={attempt.id}>
                        <strong lang="en">{data.modules.find(module => module.module_id === attempt.module_id)
                          ?.nodes.find(candidate => candidate.id === attempt.node_id)?.title ?? attempt.node_id}</strong>
                        <div className="history-status">
                          <StatusPill status={attempt.diagnosis_type} lang={lang} />
                          {attempt.retests[0] && <><span aria-label={copy.then}>→</span><StatusPill status={attempt.retests[0].verdict} lang={lang} /></>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            </section>
          </div>
          <EvidenceAuditPanel course={course} node={node} diagnosis={diagnosis} manifest={manifest} model={model} lang={lang} />
        </> : (
          <section className="panel form-card">
            {loadError ? <>
              <p role="alert">{loadError.localized(lang)}</p>
              <button className="button primary" type="button" onClick={() => {
                setLoadError(undefined);
                setLoadVersion(version => version + 1);
              }}>{copy.retryLoading}</button>
            </> : <p role="status">{data ? copy.noModules : copy.loading}</p>}
          </section>
        )}
      </main>
    </div>
  );
}
