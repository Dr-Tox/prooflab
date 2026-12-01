import { useEffect, useRef, useState } from "react";
import { analyze, initialize } from "./engine";
import { checkWithLocalMl } from "./mlEngine";
import {
  captureCaret,
  restoreCaret,
  applyDomTransaction,
  normalizeEditorLines,
  type Caret,
} from "./editorTransactions";
import { grammarRules } from "./grammar";
import { EngineDiagnosticsPanel } from "./EngineDiagnosticsPanel";
import type { EngineDiagnostics, InitializationStatus } from "./diagnostics";
import {
  applyCorrection,
  correctionEdits,
  defaults,
  enabled,
  exportDictionary,
  parseDictionary,
  scientificRules,
  contextualRules,
  seedWords,
  type Category,
  type Issue,
  type Profile,
  type Settings,
} from "./model";
import { loadLocal, saveLocalState, readLocal, writeLocal } from "./storage";
import {
  newStylePair,
  importStylePairs,
  mergeStylePairs,
  exportStylePairs,
  styleIssues,
  type StylePair,
  type StyleSection,
} from "./personalStyle";
const categories: Category[] = [
  "Grammar",
  "Spelling",
  "Punctuation",
  "Style",
  "Scientific",
];
const example =
  "The the results suggest that hepatotoxicity may occur in exposed cells. In order to compare groups, we measured 10mg of the sample. PFAS and pfas were evaluated. This is a usefull observation.";
function download(name: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/plain;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function App() {
  const [text, setTextState] = useState(""),
    [settings, setSettingsState] = useState<Settings>(defaults),
    [words, setWordsState] = useState<string[]>(seedWords),
    [loaded, setLoaded] = useState(false),
    [rules, setRules] = useState<Record<string, string>>({}),
    [config, setConfig] = useState<Record<string, boolean | null>>({}),
    [issues, setIssues] = useState<Issue[]>([]),
    [mlIssues, setMlIssues] = useState<Issue[]>([]),
    [stylePairs, setStylePairs] = useState<StylePair[]>([]),
    [styleOriginal, setStyleOriginal] = useState(""),
    [stylePreferred, setStylePreferred] = useState(""),
    [styleSection, setStyleSection] = useState<StyleSection>("All"),
    [documentSection, setDocumentSection] = useState<StyleSection>("All"),
    [mlChecking, setMlChecking] = useState(false),
    [autoMl, setAutoMl] = useState(false),
    [darkMode, setDarkMode] = useState(
      () => localStorage.getItem("prooflab-theme") !== "light",
    ),
    [mlStatus, setMlStatus] = useState(""),
    [analysisRevision, setAnalysisRevision] = useState(0),
    [diagnostics, setDiagnostics] = useState<EngineDiagnostics>(),
    [enginePhase, setEnginePhase] =
      useState<InitializationStatus>("initializing"),
    [analysisError, setAnalysisError] = useState(""),
    [mappingFailureCount, setMappingFailureCount] = useState(0),
    [ignored, setIgnored] = useState<string[]>([]),
    [selected, setSelected] = useState<string | null>(null),
    [filter, setFilter] = useState("All"),
    [tab, setTab] = useState("Editor"),
    [focusMode, setFocusMode] = useState(false),
    [mobileReview, setMobileReview] = useState(false),
    [status, setStatus] = useState("Loading local engine…"),
    [notice, setNotice] = useState(""),
    [query, setQuery] = useState(""),
    [newWord, setNewWord] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [ruleQuery, setRuleQuery] = useState(""),
    [busy, setBusy] = useState(true),
    [offlineReady, setOfflineReady] = useState(false),
    [storageStatus, setStorageStatus] = useState("Loading local preferences…");
  const editor = useRef<HTMLDivElement>(null),
    history = useRef<{ text: string; html: string; caret?: Caret }[]>([]),
    revision = useRef(0),
    storageQueue = useRef(Promise.resolve()),
    storageRevision = useRef(0),
    mlInFlight = useRef(false),
    mlAttemptedRevision = useRef<number | null>(null);
  function invalidate() {
    ++revision.current;
    setAnalysisRevision(revision.current);
    setIssues([]);
    setMlIssues([]);
    setMlStatus("");
    setIgnored([]);
    setSelected(null);
  }
  function setText(value: string) {
    invalidate();
    setTextState(value);
  }
  function markStoragePending() {
    // Invalidate an old completion before scheduling the state/effect update.
    ++storageRevision.current;
    setStorageStatus("Saving locally…");
  }
  function setSettings(action: Settings | ((s: Settings) => Settings)) {
    invalidate();
    markStoragePending();
    setSettingsState(action);
  }
  function setWords(action: string[] | ((words: string[]) => string[])) {
    invalidate();
    markStoragePending();
    setWordsState(action);
  }
  const persist = (task: () => Promise<unknown>) => {
    const r = ++storageRevision.current;
    setStorageStatus("Saving locally…");
    storageQueue.current = storageQueue.current
      .then(task)
      .then(() => {
        if (r === storageRevision.current)
          setStorageStatus("Local changes saved.");
      })
      .catch(() => {
        setStorageStatus("Local changes could not be saved.");
        setNotice("Local storage failed. Your changes remain in this session.");
      });
  };
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.ready.then(() => setOfflineReady(true));
    }
  }, []);
  useEffect(() => {
    loadLocal()
      .then(async (data) => {
        setSettings(data.settings);
        setWords(data.words);
        const savedPairs = await readLocal<StylePair[]>("personal-style-pairs");
        if (Array.isArray(savedPairs)) {
          const verified: StylePair[] = [];
          for (const item of savedPairs.slice(0, 500)) {
            try {
              verified.push({
                ...newStylePair(item.original, item.preferred, item.section),
                id: item.id,
                enabled: item.enabled !== false,
              });
            } catch {
              /* Ignore invalid saved entries. */
            }
          }
          setStylePairs(verified);
        }
        if (data.settings.saveDocument) {
          const saved = await readLocal<string>("document");
          if (saved) {
            setText(saved);
            if (editor.current) editor.current.textContent = saved;
          }
        }
        setLoaded(true);
      })
      .catch(() => {
        setLoaded(true);
        setNotice("Local storage is unavailable. Settings cannot be saved.");
      });
    initialize()
      .then((r) => {
        setRules(r.metadata!.rules);
        setConfig(r.metadata!.config);
        setEnginePhase("ready");
        if (import.meta.env.DEV) setDiagnostics(r.diagnostics);
      })
      .catch(() => {
        setEnginePhase("failed");
        setStatus("Harper could not load. Reload to retry.");
      });
  }, []);
  useEffect(() => {
    document.body.classList.toggle("prooflab-dark", darkMode);
    localStorage.setItem("prooflab-theme", darkMode ? "dark" : "light");
    return () => document.body.classList.remove("prooflab-dark");
  }, [darkMode]);
  useEffect(() => {
    if (!focusMode) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFocusMode(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [focusMode]);
  useEffect(() => {
    if (!loaded) return;
    persist(() => writeLocal("personal-style-pairs", stylePairs));
  }, [stylePairs, loaded]);
  const documentToSave = settings.saveDocument ? text : null;
  useEffect(() => {
    if (!loaded) return;
    persist(() => saveLocalState(settings, words, documentToSave));
  }, [settings, words, documentToSave, loaded]);
  useEffect(() => {
    if (!loaded) return;
    const r = revision.current;
    setBusy(true);
    setIssues([]);
    setAnalysisError("");
    setMappingFailureCount(0);
    if (import.meta.env.DEV) setDiagnostics(undefined);
    const timer = setTimeout(() => {
      analyze(text, settings, words, r)
        .then((result) => {
          if (r !== revision.current || result.superseded) return;
          setIssues(result.issues!);
          setMappingFailureCount(result.mappingFailureCount ?? 0);
          if (import.meta.env.DEV) setDiagnostics(result.diagnostics);
          setBusy(false);
          setStatus("Harper · running on your device");
        })
        .catch(() => {
          if (r === revision.current) {
            setBusy(false);
            setAnalysisError("Proofreading failed. Reload to retry.");
            setStatus("Proofreading failed. Reload to retry.");
          }
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [text, settings, words, loaded, analysisRevision]);
  const future = useRef<{ text: string; html: string; caret?: Caret }[]>([]);
  function snapshot() {
    future.current = [];
    history.current.push({
      text,
      html: editor.current?.innerHTML ?? text,
      caret: editor.current ? captureCaret(editor.current) : undefined,
    });
    if (history.current.length > 100) history.current.shift();
  }
  function changeText(value: string) {
    snapshot();
    if (editor.current) editor.current.textContent = value;
    setText(value);
    setIgnored([]);
    setSelected(null);
  }
  function insertPlainText(value: string) {
    const el = editor.current;
    if (!el) return;
    el.focus();
    const selection = getSelection();
    if (!selection) return;
    let range: Range;
    if (
      selection.rangeCount &&
      el.contains(selection.getRangeAt(0).commonAncestorContainer)
    ) {
      range = selection.getRangeAt(0);
    } else {
      range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
    }
    range.deleteContents();
    const node = document.createTextNode(value);
    range.insertNode(node);
    // Chromium needs a trailing BR to place a caret after a terminal newline.
    // BR has no textContent, so the canonical plain-text offsets stay unchanged.
    if (el.textContent?.endsWith("\n") && el.lastChild?.nodeName !== "BR") {
      el.appendChild(document.createElement("br"));
    }
    range.setStart(node, value.length);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    setText(el.textContent ?? "");
    setIgnored([]);
    setSelected(null);
  }
  function undo() {
    const old = history.current.pop();
    if (!old) return;
    future.current.push({
      text,
      html: editor.current?.innerHTML ?? text,
      caret: editor.current ? captureCaret(editor.current) : undefined,
    });
    if (editor.current) editor.current.innerHTML = old.html;
    setText(old.text);
    if (editor.current) restoreCaret(editor.current, old.caret);
    setIgnored([]);
    setNotice("Change undone.");
  }
  function redo() {
    const next = future.current.pop();
    if (!next) return;
    history.current.push({
      text,
      html: editor.current?.innerHTML ?? text,
      caret: editor.current ? captureCaret(editor.current) : undefined,
    });
    if (editor.current) editor.current.innerHTML = next.html;
    setText(next.text);
    if (editor.current) restoreCaret(editor.current, next.caret);
    setIgnored([]);
    setSelected(null);
    setNotice("Change redone.");
  }
  function accept(i: Issue, replacement: string) {
    try {
      const el = editor.current!;
      if (el.textContent !== text)
        throw Error("Editor changed. Recheck before applying a correction.");
      const edits = correctionEdits(text, i, replacement, revision.current);
      const value = applyCorrection(text, i, replacement, revision.current);
      const oldHtml = el.innerHTML;
      snapshot();
      try {
        applyDomTransaction(el, edits);
      } catch (error) {
        el.innerHTML = oldHtml;
        history.current.pop();
        throw error;
      }
      setText(value);
      setIgnored([]);
      setSelected(null);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  async function runLocalMl() {
    const current = revision.current;
    if (!text.trim() || mlInFlight.current) return;
    mlInFlight.current = true;
    mlAttemptedRevision.current = current;
    setMlChecking(true);
    setMlIssues([]);
    setMlStatus(
      "Loading local model and checking text… First use downloads about 130 MB.",
    );
    try {
      const result = await checkWithLocalMl(
        text,
        current,
        issues,
        words,
        settings.ignoredWords,
      );
      if (current !== revision.current) return;
      setMlIssues(result.issues);
      setMlStatus(
        `Local ML checked ${result.checked} sentences; ${result.issues.length} additional suggestions. Harper remains active.`,
      );
    } catch (error) {
      if (current === revision.current) {
        setMlStatus((error as Error).message);
        setAutoMl(false);
      }
    } finally {
      mlInFlight.current = false;
      setMlChecking(false);
    }
  }
  useEffect(() => {
    if (
      !autoMl ||
      !loaded ||
      !text.trim() ||
      busy ||
      mlChecking ||
      mlAttemptedRevision.current === revision.current
    )
      return;
    const timer = window.setTimeout(() => void runLocalMl(), 1400);
    return () => window.clearTimeout(timer);
  }, [autoMl, text, analysisRevision, busy, mlChecking, loaded]);
  function update(patch: Partial<Settings>) {
    setSettings((s) => ({ ...s, ...patch }));
  }
  function addWord(w: string) {
    const word = w.trim();
    if (!word || word.length > 100 || /[\r\n\u0000-\u001f]/.test(word)) {
      setNotice("Enter a term of 1–100 characters.");
      return;
    }
    setWords((v) => [...new Set([...v, word])]);
    setNewWord("");
  }
  const personalIssues = styleIssues(text, stylePairs, documentSection).filter(
    (candidate) =>
      ![...issues, ...mlIssues].some(
        (existing) =>
          candidate.start < existing.end && candidate.end > existing.start,
      ),
  );
  const active = [...issues, ...mlIssues, ...personalIssues]
      .sort((a, b) => a.start - b.start)
      .filter((i) => !ignored.includes(i.id)),
    visible = active.filter((i) => filter === "All" || i.category === filter),
    chosen = active.find((i) => i.id === selected);
  const marks: React.ReactNode[] = [];
  let cursor = 0;
  for (const i of active) {
    if (i.start < cursor) continue;
    marks.push(text.slice(cursor, i.start));
    marks.push(
      <button
        className={`mark ${i.category.toLowerCase()} ${selected === i.id ? "selected" : ""}`}
        key={i.id}
        title={i.explanation}
        onClick={() => {
          setFilter("All");
          setSelected(i.id);
          setFocusMode(false);
          setMobileReview(true);
        }}
      >
        {text.slice(i.start, i.end) || "▏"}
      </button>,
    );
    cursor = i.end;
  }
  marks.push(text.slice(cursor));
  return (
    <>
      <header>
        <div className="header-inner">
          <a
            className="brand"
            href="#"
            onClick={(e) => {
              e.preventDefault();
              setTab("Editor");
            }}
          >
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />
            ProofLab<span>Scientific writing assistant · v3.2 beta</span>
          </a>
          <span className="privacy-pill">
            <span className="dot" />
            {import.meta.env.VITE_RELEASE_CHANNEL === "rc-v3"
              ? "v3 RC · local only"
              : "Private by design"}
          </span>
        </div>
      </header>
      <main spellCheck={false}>
        <div className="intro">
          <div>
            <h1>Your manuscript, refined.</h1>
            <p>Scientific proofreading. Entirely on your device.</p>
          </div>
          <button className="quiet" onClick={() => setTab("Privacy")}>
            ◈ Privacy &amp; offline use
          </button>
        </div>
        <nav aria-label="Main navigation">
          {[
            "Editor",
            "My Writing Style",
            "Dictionary",
            "Settings",
            "Privacy",
          ].map((t) => (
            <button
              key={t}
              className={tab === t ? "nav-active" : ""}
              aria-current={tab === t ? "page" : undefined}
              onClick={() => setTab(t)}
            >
              {t === "Editor"
                ? "▤ "
                : t === "My Writing Style"
                  ? "✎ "
                  : t === "Dictionary"
                    ? "▧ "
                    : t === "Settings"
                      ? "⚙ "
                      : "◈ "}
              {t}
            </button>
          ))}
        </nav>
        {notice && (
          <div role="status" className="notice">
            {notice}
            <button
              aria-label="Dismiss notification"
              onClick={() => setNotice("")}
            >
              ×
            </button>
          </div>
        )}
        <div hidden={tab !== "Editor"}>
          <div className="workspace-top">
            <div>
              <span className="dot" /> Local workspace{" "}
              <span className="muted">/ Untitled document</span>
            </div>
            <label>
              Writing profile{" "}
              <select
                aria-label="Writing profile"
                value={settings.profile}
                onChange={(e) => update({ profile: e.target.value as Profile })}
              >
                {[
                  "General English",
                  "Academic English",
                  "Scientific Writing",
                ].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="workspace-controls">
            <label className="section-picker">
              Manuscript section{" "}
              <select
                aria-label="Manuscript section"
                value={documentSection}
                onChange={(e) =>
                  setDocumentSection(e.target.value as StyleSection)
                }
              >
                {(
                  [
                    "All",
                    "Introduction",
                    "Methods",
                    "Results",
                    "Discussion",
                  ] as const
                ).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="theme-toggle"
              aria-pressed={darkMode}
              onClick={() => setDarkMode((v) => !v)}
            >
              {darkMode ? "☀ Light theme" : "☾ Dark theme"}
            </button>
            <button
              type="button"
              className="auto-ml-toggle"
              aria-pressed={autoMl}
              onClick={() => {
                setAutoMl((v) => !v);
                setMlStatus("");
                if (autoMl) setMlIssues([]);
              }}
              aria-label={`Automatic local ML ${autoMl ? "on" : "off"}`}
            >
              <span
                className={`ml-indicator ${autoMl ? "ml-on" : ""}`}
                aria-hidden="true"
              />{" "}
              ML auto: {autoMl ? "ON" : "OFF"}
            </button>
            <p className="proofreading-status" role="status">
              <span className="dot" />
              {enginePhase === "ready" && busy ? "Checking locally…" : status}
            </p>
            <button
              className="ml-toggle"
              type="button"
              disabled={mlChecking || !text.trim()}
              onClick={() => void runLocalMl()}
              title="Optional local ML: first use downloads about 130 MB of same-origin assets. Manuscripts never leave this device."
            >
              {mlChecking ? "ML checking…" : "Check with local ML"}
            </button>
            <span className="muted">ML optional · ~130 MB first use</span>
            {mlStatus && (
              <span className="muted" role="status">
                {mlStatus}
              </span>
            )}
            <button
              className="focus-toggle"
              aria-pressed={focusMode}
              aria-controls="proofreading-panel"
              onClick={() => setFocusMode((value) => !value)}
            >
              {focusMode ? "Show suggestions" : "Focus mode"}
            </button>
            <div className="mobile-switch" aria-label="Workspace view">
              <button
                aria-pressed={!mobileReview}
                aria-controls="manuscript-panel"
                onClick={() => setMobileReview(false)}
              >
                Manuscript
              </button>
              <button
                aria-pressed={mobileReview}
                aria-controls="proofreading-panel"
                onClick={() => setMobileReview(true)}
              >
                Suggestions <span className="count">{active.length}</span>
              </button>
            </div>
          </div>
          <div
            className={`workspace ${focusMode ? "focus-mode" : ""} ${mobileReview ? "mobile-review" : ""}`}
          >
            <section
              className="card editor-card"
              id="manuscript-panel"
              aria-label="Manuscript editor"
            >
              <div className="card-heading">
                <div>
                  <h2>Document editor</h2>
                  <p>Write, paste, or format your manuscript.</p>
                </div>
                <button className="quiet" onClick={() => changeText(example)}>
                  Try an example
                </button>
              </div>
              <div className="toolbar">
                <div>
                  <button
                    aria-label="Bold"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      snapshot();
                      document.execCommand("bold");
                    }}
                  >
                    <b>B</b>
                  </button>
                  <button
                    aria-label="Italic"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      snapshot();
                      document.execCommand("italic");
                    }}
                  >
                    <i>I</i>
                  </button>
                  <span className="separator" />
                  <button onClick={undo}>↶ Undo</button>
                  <button onClick={redo}>↷ Redo</button>
                </div>
                <div>
                  <button
                    onClick={() =>
                      navigator.clipboard
                        .writeText(text)
                        .then(() => setNotice("Corrected text copied."))
                        .catch(() =>
                          setNotice(
                            "Clipboard access unavailable. Select and copy text manually.",
                          ),
                        )
                    }
                  >
                    Copy text
                  </button>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Clear this document? You can undo this action.",
                        )
                      )
                        changeText("");
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div
                ref={editor}
                className="document"
                role="textbox"
                aria-label="Document text"
                aria-multiline="true"
                contentEditable={loaded}
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                suppressContentEditableWarning
                data-placeholder="Begin writing, or paste your research here…"
                onBeforeInput={(e) => {
                  snapshot();
                  if (
                    (e.nativeEvent as InputEvent).inputType ===
                    "insertParagraph"
                  ) {
                    e.preventDefault();
                    insertPlainText("\n");
                  }
                }}
                onInput={(e) => {
                  normalizeEditorLines(e.currentTarget);
                  setText(e.currentTarget.textContent ?? "");
                  setIgnored([]);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    snapshot();
                    insertPlainText("\n");
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
                    e.preventDefault();
                    if (e.shiftKey) redo();
                    else undo();
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
                    e.preventDefault();
                    redo();
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  snapshot();
                  editor.current?.focus();
                  insertPlainText(e.dataTransfer.getData("text/plain"));
                }}
                onPaste={(e) => {
                  e.preventDefault();
                  snapshot();
                  insertPlainText(e.clipboardData.getData("text/plain"));
                }}
              />
              <div className="document-footer">
                <span>
                  {text.trim() ? text.trim().split(/\s+/u).length : 0} words{" "}
                  <span className="separator" /> {Array.from(text).length}{" "}
                  characters
                </span>
                <span>
                  Stored{" "}
                  {settings.saveDocument
                    ? "locally with consent"
                    : "in memory only"}
                </span>
              </div>
              {text && (
                <div className="review">
                  <h3>
                    Highlighted review <span>Click an issue to inspect it</span>
                  </h3>
                  <div className="marked-text">{marks}</div>
                </div>
              )}
            </section>
            <aside
              className="card analysis"
              id="proofreading-panel"
              aria-label="Proofreading suggestions"
            >
              <div className="card-heading">
                <div>
                  <h2>
                    Writing insights{" "}
                    <span className="count">{active.length}</span>
                  </h2>
                  <p>
                    {busy
                      ? "Analysis in progress"
                      : `${active.filter((i) => i.replacements.length > 0).length} with suggestions · ${active.filter((i) => !i.replacements.length).length} review-only`}
                  </p>
                </div>
              </div>
              <div className="filters" aria-label="Issue filters">
                {["All", ...categories].map((c) => (
                  <button
                    key={c}
                    className={filter === c ? "filter-active" : ""}
                    aria-pressed={filter === c}
                    onClick={() => setFilter(c)}
                  >
                    {c}
                    {c === "All"
                      ? ` ${active.length}`
                      : ` ${active.filter((i) => i.category === c).length}`}
                  </button>
                ))}
              </div>
              {!enabled(
                "SpellCheck",
                settings,
                config.SpellCheck !== false,
              ) && (
                <p className="engine-warning">
                  Spelling checking is disabled in Settings.
                </p>
              )}
              {mappingFailureCount > 0 && (
                <p className="engine-warning" role="alert">
                  Some engine findings could not be mapped safely. Review the
                  text manually.
                </p>
              )}
              <div className="issue-list">
                {analysisError ? (
                  <div className="empty" role="alert">
                    <h3>Proofreading unavailable</h3>
                    <p>{analysisError}</p>
                  </div>
                ) : !text ? (
                  <div className="empty">
                    <div className="empty-symbol">✓</div>
                    <h3>Your next draft starts here</h3>
                    <p>
                      Write or paste your text. Suggestions will appear here,
                      privately.
                    </p>
                    <button
                      className="primary"
                      onClick={() => changeText(example)}
                    >
                      Explore with an example
                    </button>
                  </div>
                ) : busy ? (
                  <p className="empty">Analyzing on your device…</p>
                ) : !visible.length ? (
                  <div className="empty">
                    <h3>
                      {mappingFailureCount > 0
                        ? "Some suggestions could not be displayed safely"
                        : active.length > 0
                          ? `No ${filter.toLowerCase()} issues in this filter`
                          : issues.length > 0
                            ? "All detected issues are dismissed for this document revision"
                            : "No issues detected by the enabled rules"}
                    </h3>
                    <p>
                      ProofLab cannot guarantee error-free or scientifically
                      correct writing.
                    </p>
                  </div>
                ) : (
                  visible.map((i) => (
                    <article
                      key={i.id}
                      className={`issue issue-${i.replacements.length ? i.category.toLowerCase() : "review"} ${chosen?.id === i.id ? "issue-selected" : ""}`}
                    >
                      <button
                        className="issue-title"
                        aria-expanded={selected === i.id || visible.length < 4}
                        onClick={() =>
                          setSelected(selected === i.id ? null : i.id)
                        }
                      >
                        <span
                          className={`category ${i.category.toLowerCase()}`}
                        >
                          {i.category}
                        </span>
                        <strong>{i.original || "Missing punctuation"}</strong>
                        <span className="finding-kind">
                          {i.replacements.length ? "Correction" : "Review only"}
                        </span>
                      </button>
                      {(selected === i.id || visible.length < 4) && (
                        <div className="issue-detail">
                          <p>{i.explanation}</p>
                          <details className="rule-details">
                            <summary>Rule details</summary>
                            <small>{i.rule}</small>
                            {i.sources && i.sources.length > 1 && (
                              <small> · {i.sources.join(", ")}</small>
                            )}
                          </details>
                          {i.alternativesConflict && (
                            <p className="manual">
                              Overlapping rules proposed different alternatives.
                              The higher-priority suggestion is shown; review in
                              context.
                            </p>
                          )}
                          <div className="replacements">
                            {i.replacements.map((r, j) => (
                              <button
                                key={j}
                                className="replacement"
                                onClick={() => accept(i, r)}
                              >
                                {r || "Remove"} <span>↵</span>
                                <span
                                  className="accept-label"
                                  aria-hidden="true"
                                >
                                  Accept
                                </span>
                              </button>
                            ))}
                          </div>
                          {!i.replacements.length && (
                            <p className="manual">
                              Manual review · edit in the document
                            </p>
                          )}
                          <div className="issue-actions">
                            <button
                              onClick={() => setIgnored((v) => [...v, i.id])}
                            >
                              Dismiss once
                            </button>
                            <button
                              onClick={() =>
                                update({
                                  ignoredRules: [
                                    ...settings.ignoredRules,
                                    i.rule,
                                  ],
                                })
                              }
                            >
                              Ignore rule
                            </button>
                            {i.category === "Spelling" && (
                              <>
                                <button onClick={() => addWord(i.original)}>
                                  Add term
                                </button>
                                <button
                                  onClick={() =>
                                    update({
                                      ignoredWords: [
                                        ...settings.ignoredWords,
                                        i.original,
                                      ],
                                    })
                                  }
                                >
                                  Ignore word
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </article>
                  ))
                )}
              </div>
            </aside>
          </div>
          {import.meta.env.DEV && (
            <EngineDiagnosticsPanel
              report={diagnostics}
              initializationStatus={enginePhase}
              busy={busy}
              error={analysisError}
              visibleCount={visible.length}
            />
          )}
          <div className="footnote">
            <span>◈ Your research never leaves this browser.</span>
            <span>
              Suggestions support your judgment. They do not replace it.
            </span>
          </div>
        </div>
        {tab === "My Writing Style" && (
          <section className="card management" aria-label="My Writing Style">
            <div className="card-heading">
              <div>
                <h2>My Writing Style</h2>
                <p>
                  Teach ProofLab your preferred scientific phrasing with
                  original → preferred pairs. Exact phrase matches only; no ML
                  retraining. All examples stay on this device.
                </p>
              </div>
              <span className="count">{stylePairs.length} pairs</span>
            </div>
            <div className="management-body style-library">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    setStylePairs(
                      mergeStylePairs(stylePairs, [
                        newStylePair(
                          styleOriginal,
                          stylePreferred,
                          styleSection,
                        ),
                      ]),
                    );
                    setStyleOriginal("");
                    setStylePreferred("");
                    setNotice("Style example added locally.");
                  } catch (err) {
                    setNotice((err as Error).message);
                  }
                }}
              >
                <label>
                  Original phrase
                  <textarea
                    aria-label="Original style phrase"
                    value={styleOriginal}
                    onChange={(e) => setStyleOriginal(e.target.value)}
                    maxLength={500}
                    rows={3}
                    required
                  />
                </label>
                <label>
                  Preferred phrasing
                  <textarea
                    aria-label="Preferred style phrase"
                    value={stylePreferred}
                    onChange={(e) => setStylePreferred(e.target.value)}
                    maxLength={500}
                    rows={3}
                    required
                  />
                </label>
                <label>
                  Applicable section{" "}
                  <select
                    aria-label="Style example section"
                    value={styleSection}
                    onChange={(e) =>
                      setStyleSection(e.target.value as StyleSection)
                    }
                  >
                    {(
                      [
                        "All",
                        "Introduction",
                        "Methods",
                        "Results",
                        "Discussion",
                      ] as const
                    ).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <button className="primary" type="submit">
                  Add Style Example
                </button>
              </form>
              <div className="dictionary-tools">
                <label className="file-button">
                  Import CSV / JSON
                  <input
                    aria-label="Import style pairs"
                    type="file"
                    accept=".csv,.json"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        if (file.size > 1_000_000)
                          throw Error("Style file must be under 1 MB.");
                        const incoming = importStylePairs(
                          await file.text(),
                          file.name.toLowerCase().endsWith(".json")
                            ? "json"
                            : "csv",
                        );
                        const merged = mergeStylePairs(stylePairs, incoming);
                        setStylePairs(merged);
                        setNotice(
                          "Imported " +
                            incoming.length +
                            " style pairs; duplicates replaced.",
                        );
                      } catch (err) {
                        setNotice((err as Error).message);
                      }
                      e.target.value = "";
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    download(
                      "prooflab-writing-style.csv",
                      exportStylePairs(stylePairs, "csv"),
                    )
                  }
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    download(
                      "prooflab-writing-style.json",
                      exportStylePairs(stylePairs, "json"),
                    )
                  }
                >
                  Export JSON
                </button>
              </div>
              <p className="muted">
                Use the Manuscript section selector in Editor to apply
                section-specific preferences. Review each suggestion before
                accepting: style changes can alter scientific meaning.
              </p>
              <div className="style-pairs">
                {stylePairs.map((pair) => (
                  <div className="style-pair" key={pair.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={pair.enabled}
                        onChange={(e) =>
                          setStylePairs((v) =>
                            v.map((p) =>
                              p.id === pair.id
                                ? { ...p, enabled: e.target.checked }
                                : p,
                            ),
                          )
                        }
                      />{" "}
                      Enabled · {pair.section}
                    </label>
                    <p>
                      <strong>Original:</strong> {pair.original}
                    </p>
                    <p>
                      <strong>Preferred:</strong> {pair.preferred}
                    </p>
                    <button
                      type="button"
                      aria-label={"Remove style example " + pair.original}
                      onClick={() =>
                        setStylePairs((v) => v.filter((p) => p.id !== pair.id))
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
        {tab === "Dictionary" && (
          <section className="card management">
            <div className="card-heading">
              <div>
                <h2>Scientific dictionary</h2>
                <p>
                  Accepted terms are case-sensitive and saved only on this
                  device.
                </p>
              </div>
              <span className="count">{words.length} terms</span>
            </div>
            <div className="management-body">
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  addWord(newWord);
                }}
              >
                <input
                  aria-label="New dictionary term"
                  placeholder="Add a scientific term, e.g. PFHxA"
                  value={newWord}
                  onChange={(e) => setNewWord(e.target.value)}
                />
                <button className="primary">Add term</button>
              </form>
              <div className="dictionary-tools">
                <input
                  aria-label="Search dictionary"
                  placeholder="Search dictionary…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <label className="file-button">
                  Import TXT / JSON
                  <input
                    aria-label="Import dictionary"
                    type="file"
                    accept=".txt,.json"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        if (file.size > 1000000)
                          throw Error("Dictionary must be smaller than 1 MB.");
                        const added = parseDictionary(
                          await file.text(),
                          file.name.toLowerCase().endsWith(".json")
                            ? "json"
                            : "txt",
                        );
                        setWords((v) => [...new Set([...v, ...added])]);
                        setNotice(`Imported ${added.length} terms.`);
                      } catch (err) {
                        setNotice((err as Error).message);
                      }
                      e.target.value = "";
                    }}
                  />
                </label>
                {(["txt", "json"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() =>
                      download(
                        `prooflab-dictionary.${f}`,
                        exportDictionary(words, f),
                      )
                    }
                  >
                    Export {f.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="word-grid">
                {words
                  .filter((w) => w.toLowerCase().includes(query.toLowerCase()))
                  .sort()
                  .map((w) => (
                    <div className="word" key={w}>
                      <code>{w}</code>
                      <button
                        aria-label={`Remove ${w}`}
                        onClick={() =>
                          setWords((v) => v.filter((x) => x !== w))
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </section>
        )}
        {tab === "Settings" && (
          <section className="card management">
            <div className="card-heading">
              <div>
                <h2>Make ProofLab work for you</h2>
                <p>
                  Profiles set defaults. Individual overrides take precedence.
                </p>
              </div>
              <button
                onClick={() => {
                  if (
                    confirm(
                      "Restore default settings? Your dictionary will be kept. Saved document content will be deleted.",
                    )
                  ) {
                    setSettings(defaults());
                    setIgnored([]);
                  }
                }}
              >
                Restore defaults
              </button>
            </div>
            <div className="management-body settings-grid">
              <div>
                <h3>Writing preferences</h3>
                <label className="setting">
                  Profile
                  <select
                    value={settings.profile}
                    onChange={(e) =>
                      update({ profile: e.target.value as Profile })
                    }
                  >
                    {[
                      "General English",
                      "Academic English",
                      "Scientific Writing",
                    ].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <label className="setting">
                  English dialect
                  <select
                    value={settings.dialect}
                    onChange={(e) =>
                      update({ dialect: e.target.value as "US" | "UK" })
                    }
                  >
                    <option value="US">US English</option>
                    <option value="UK">UK English</option>
                  </select>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={settings.siSpace}
                    onChange={(e) => update({ siSpace: e.target.checked })}
                  />
                  Check spacing before selected SI units
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={settings.saveDocument}
                    onChange={(e) => update({ saveDocument: e.target.checked })}
                  />
                  I consent to save this document on this device
                </label>
                <p className="muted">
                  Wait for “Local changes saved” before closing this tab.
                  Turning off local saving deletes the saved copy. Formatting is
                  session-only. Shared browser profiles can read locally saved
                  data.
                </p>
                <p role="status" aria-live="polite">
                  {storageStatus}
                </p>
                <label className="setting">
                  SI separator
                  <select
                    aria-label="SI separator"
                    value={settings.siSpaceCharacter}
                    onChange={(e) =>
                      update({
                        siSpaceCharacter: e.target.value as "space" | "nbsp",
                      })
                    }
                  >
                    <option value="space">Ordinary space</option>
                    <option value="nbsp">Nonbreaking space</option>
                  </select>
                </label>
                <label className="setting">
                  Volume notation
                  <select
                    aria-label="Volume notation"
                    value={settings.unitNotation}
                    onChange={(e) =>
                      update({
                        unitNotation: e.target.value as "preserve" | "mL",
                        overrides: {
                          ...settings.overrides,
                          "Unit consistency": e.target.value === "mL",
                        },
                      })
                    }
                  >
                    <option value="preserve">
                      Preserve journal convention
                    </option>
                    <option value="mL">Prefer mL</option>
                  </select>
                </label>
                <h3>Preferred terminology</h3>
                <p className="muted">
                  Literal, case-sensitive matches; suggestions require manual
                  edits.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (from.trim() && to.trim()) {
                      update({
                        substitutions: [
                          ...settings.substitutions,
                          { from: from.trim(), to: to.trim() },
                        ],
                      });
                      setFrom("");
                      setTo("");
                    }
                  }}
                >
                  <input
                    aria-label="Original terminology"
                    placeholder="Original term"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                  <input
                    aria-label="Preferred terminology"
                    placeholder="Preferred term"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                  <button className="primary">Add preference</button>
                </form>
                {settings.substitutions.map((s, i) => (
                  <p key={i}>
                    {s.from} → {s.to}{" "}
                    <button
                      onClick={() =>
                        update({
                          substitutions: settings.substitutions.filter(
                            (_, j) => i !== j,
                          ),
                        })
                      }
                    >
                      Remove
                    </button>
                  </p>
                ))}
                <h3>Ignored words</h3>
                {settings.ignoredWords.map((w) => (
                  <p key={w}>
                    {w}{" "}
                    <button
                      onClick={() =>
                        update({
                          ignoredWords: settings.ignoredWords.filter(
                            (x) => x !== w,
                          ),
                        })
                      }
                    >
                      Restore
                    </button>
                  </p>
                ))}
                <h3>Ignored rules</h3>
                {settings.ignoredRules.map((r) => (
                  <p key={r}>
                    {r}{" "}
                    <button
                      onClick={() =>
                        update({
                          ignoredRules: settings.ignoredRules.filter(
                            (x) => x !== r,
                          ),
                        })
                      }
                    >
                      Restore
                    </button>
                  </p>
                ))}
              </div>
              <div>
                <h3>Rule controls</h3>
                <input
                  aria-label="Search rules"
                  placeholder="Search all available rules…"
                  value={ruleQuery}
                  onChange={(e) => setRuleQuery(e.target.value)}
                />
                <div className="rules-list">
                  {Object.entries({
                    ...grammarRules,
                    ...contextualRules,
                    ...scientificRules,
                    ...rules,
                  })
                    .filter(([r]) =>
                      r.toLowerCase().includes(ruleQuery.toLowerCase()),
                    )
                    .map(([r, d]) => (
                      <label className="rule" key={r}>
                        <input
                          type="checkbox"
                          checked={enabled(r, settings, config[r] !== false)}
                          onChange={(e) =>
                            setSettings((s) => ({
                              ...s,
                              ignoredRules: s.ignoredRules.filter(
                                (v) => v !== r,
                              ),
                              overrides: {
                                ...s.overrides,
                                [r]: e.target.checked,
                              },
                            }))
                          }
                        />
                        <span>
                          <strong>{r}</strong>
                          <small>{d}</small>
                        </span>
                      </label>
                    ))}
                </div>
              </div>
            </div>
          </section>
        )}
        {tab === "Privacy" && (
          <section className="card management privacy-copy">
            <p className="eyebrow">PRIVATE BY DESIGN</p>
            <h2>Your work stays with you.</h2>
            <p>
              ProofLab checks English using Harper WebAssembly in a local
              browser worker. Optional GECToR ML runs on this device when
              enabled. No accounts, analytics, remote proofreading, or cloud
              synchronization are used.
            </p>
            <h3>What is stored?</h3>
            <p>
              Your dictionary, ignored words, rule choices, and preferences stay
              in IndexedDB. Document text stays in memory unless you explicitly
              enable local saving in Settings. Turning saving off deletes the
              stored copy. Clear the dictionary and settings through your
              browser’s site-data controls.
            </p>
            <h3>What uses the network?</h3>
            <p>
              The static host receives requests for application files, including
              the bundled grammar engine. Document text is never included in
              requests. A Content Security Policy restricts connections to this
              origin. After the service worker finishes caching, proofreading
              works offline. Installation availability depends on your browser.
            </p>
            <h3>Scientific judgment stays yours</h3>
            <p>
              ProofLab does not validate results, chemical identities, gene
              names, conclusions, or causality. Numeric expressions and likely
              scientific identifiers are protected from replacement suggestions.
              These conservative patterns cannot recognize every scientific
              identifier. Review every correction.
            </p>
            <h3>Scope and limitations</h3>
            <p>
              Local storage is not encrypted. Browser extensions, a compromised
              device, or a compromised application host can access your text.
              Same-origin restrictions are not an independent firewall. Browser
              tests exercise representative flows; they cannot prove the absence
              of every possible data leak. See PRIVACY.md in the repository for
              the full threat model.
            </p>
            <p>
              <a
                href={`${import.meta.env.BASE_URL}licenses/THIRD_PARTY_LICENSES.txt`}
              >
                Bundled third-party licenses
              </a>
            </p>
          </section>
        )}
        <footer>
          <span>
            ProofLab <span className="muted">/ Precision, privately.</span>
          </span>
          <span>
            {offlineReady
              ? "Offline ready · No tracking"
              : "Local-first · No accounts · No tracking"}
          </span>
        </footer>
      </main>
    </>
  );
}
