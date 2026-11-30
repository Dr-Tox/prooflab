import { LocalLinter } from "harper.js";
import { binary } from "harper.js/binary";
import { env, pipeline } from "@huggingface/transformers";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { Proofreader } from "../../src/proofreader";
import { defaults, seedWords, applyCorrection, type Issue } from "../../src/model";
import { safeMlIssues, type ModelTokenPrediction } from "../../src/mlPolicy";

type C = { id: string; group: string; text: string; expected: string; target: string; kind: "positive" | "control"; targetStart?: number };
type P = { entity: string; score: number; index?: number; word?: string };
const cases: C[] = JSON.parse(readFileSync("benchmark/ml-comparison/cases.json", "utf8"));
const revision = 42, settings = defaults();
const linter = new LocalLinter({ binary }), proofreader = new Proofreader(linter);
await proofreader.initialize();
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = resolve("dist/ml-models") + "/";
const tLoad = performance.now();
const model = await pipeline("token-classification", "prooflab-gec", { device: "cpu", dtype: "q8" });
const modelLoadMs = performance.now() - tLoad;
function spans(sentence: string, base: number, tokens: P[]): ModelTokenPrediction[] {
  const out: ModelTokenPrediction[] = [];
  let cursor = 0;
  for (const token of tokens) {
    const part = token.word?.trim();
    if (!part) continue;
    const pos = sentence.indexOf(part, cursor);
    if (pos < 0) return [];
    cursor = pos + part.length;
    if (!token.entity.startsWith("$REPLACE_")) continue;
    out.push({ entity: token.entity, score: token.score, start: base + pos, end: base + pos + part.length });
  }
  return out;
}
function scores(c: C, issues: Issue[]) {
  const actionable = issues.filter((i) => i.replacements.length > 0);
  const at = c.target ? (c.targetStart ?? c.text.indexOf(c.target)) : -1;
  if (c.target && (at < 0 || c.text.slice(at, at + c.target.length) !== c.target)) throw Error("Invalid reference target for " + c.id);
  return {
    detected: at >= 0 && issues.some((i) => i.start < at + c.target.length && i.end > at),
    correctSingleEdit: c.kind === "positive" && actionable.some((i) =>
      i.replacements.some((r) => {
        try { return applyCorrection(c.text, i, r, revision) === c.expected; }
        catch { return false; }
      })),
    actionable: actionable.length,
    reviewOnly: issues.length - actionable.length,
    findings: issues.map((i) => ({ rule: i.rule, original: i.original, start: i.start, end: i.end, replacements: i.replacements })),
  };
}
const rows = [];
for (const c of cases) {
  const t0 = performance.now();
  const base = await proofreader.analyze(c.text, settings, seedWords, revision);
  const baseMs = performance.now() - t0;
  const t1 = performance.now();
  const proposals: ModelTokenPrediction[] = [];
  let checked = 0;
  for (const sentence of new Intl.Segmenter("en", { granularity: "sentence" }).segment(c.text)) {
    const fragment = sentence.segment;
    if (!fragment.trim() || fragment.length > 240 || fragment.length < 8) continue;
    if (++checked > 120) break;
    const predictions = (await model(fragment)) as unknown as P[];
    proposals.push(...spans(fragment, sentence.index, predictions));
  }
  const ml = safeMlIssues(c.text, proposals, revision, base, seedWords, settings.ignoredWords);
  const mlMs = performance.now() - t1;
  const b = scores(c, base), h = scores(c, [...base, ...ml]), extra = scores(c, ml);
  rows.push({ id: c.id, group: c.group, kind: c.kind, text: c.text, expected: c.expected,
    baseMs: +baseMs.toFixed(2), mlMs: +mlMs.toFixed(2), base: b, hybrid: h, ml: extra,
    rawMlReplacementPredictions: proposals.length });
  console.log("CASE", c.id, c.group,
    "base:", b.detected ? "found" : "missed", b.correctSingleEdit ? "fixed" : "unfixed",
    "hybrid:", h.detected ? "found" : "missed", h.correctSingleEdit ? "fixed" : "unfixed",
    "ML extras:", extra.actionable);
}
await linter.dispose();
const positives = rows.filter((r) => r.kind === "positive");
const controls = rows.filter((r) => r.kind === "control");
function summarise(key: "base" | "hybrid") {
  const tp = positives.filter((r) => r[key].detected).length;
  const correct = positives.filter((r) => r[key].correctSingleEdit).length;
  const fp = controls.filter((r) => r[key].actionable > 0).length;
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp / positives.length;
  return { positiveCases: positives.length, controlCases: controls.length, detected: tp,
    exactCorrectSingleEdit: correct, falsePositiveControlCases: fp,
    controlFPR: +(fp / controls.length).toFixed(4),
    detectionPrecision: +precision.toFixed(4), detectionRecall: +recall.toFixed(4),
    detectionF1: precision + recall ? +(2 * precision * recall / (precision + recall)).toFixed(4) : 0 };
}
function pct(values: number[], q: number) {
  const a = [...values].sort((x, y) => x - y);
  return a[Math.max(0, Math.min(a.length - 1, Math.ceil(a.length * q) - 1))];
}
const summary = {
  design: "40 independently authored synthetic grammar errors + 30 correct scientific controls. Not blinded to possible model training exposure.",
  baseline: "v3.1 classic engine: unchanged source and Harper 3.0.0, ML disabled",
  comparator: "v3.2 beta: same engine with opt-in local GECToR plus safeMlIssues",
  modelLoadMs: +modelLoadMs.toFixed(2),
  classic: summarise("base"), hybrid: summarise("hybrid"),
  incremental: {
    additionalActionable: rows.reduce((s, r) => s + r.ml.actionable, 0),
    newDetections: positives.filter((r) => !r.base.detected && r.hybrid.detected).length,
    newExactCorrections: positives.filter((r) => !r.base.correctSingleEdit && r.hybrid.correctSingleEdit).length,
    newFalsePositiveControls: controls.filter((r) => r.base.actionable === 0 && r.hybrid.actionable > 0).length,
    replacementPredictionsBeforeFiltering: rows.reduce((s, r) => s + r.rawMlReplacementPredictions, 0),
    medianBaselineMs: +pct(rows.map((r) => r.baseMs), 0.5).toFixed(2),
    medianAdditionalMlMs: +pct(rows.map((r) => r.mlMs), 0.5).toFixed(2),
    p95AdditionalMlMs: +pct(rows.map((r) => r.mlMs), 0.95).toFixed(2),
  },
  rows,
};
mkdirSync("benchmark/ml-comparison/reports", { recursive: true });
writeFileSync("benchmark/ml-comparison/reports/compare.json", JSON.stringify(summary, null, 2) + "\n");
console.log("BENCHMARK_SUMMARY", JSON.stringify({
  classic: summary.classic, hybrid: summary.hybrid, incremental: summary.incremental, modelLoadMs: summary.modelLoadMs,
}));
