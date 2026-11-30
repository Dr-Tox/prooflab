import { issue, type Issue } from "./model";
import { createScientificPolicy } from "./policy";

export interface ModelTokenPrediction {
  entity: string;
  score: number;
  start: number;
  end: number;
}

const protectedWords =
  /^(?:not|no|never|may|might|can|cannot|could|should|would|must|shall|will|suggest|suggests|suggested|significant|insignificant)$/i;
const word = /^\p{L}{1,35}$/u;
const around = /[\p{L}\p{N}_]/u;

/**
 * The model is not authoritative. Convert only simple, high-probability single-token
 * replacements into the existing document-revision-checked Issue format.
 * Long changes, punctuation, insertions, deletions, scientific tokens and uncertain
 * GECToR transformations remain unsupported, never guessed or auto-applied.
 */
export function safeMlIssues(
  text: string,
  predictions: ModelTokenPrediction[],
  revision: number,
  existing: Issue[] = [],
  words: string[] = [],
  ignoredWords: string[] = [],
): Issue[] {
  const policy = createScientificPolicy(text, words, ignoredWords);
  const out: Issue[] = [];
  for (const p of predictions) {
    if (
      !Number.isInteger(p.start) ||
      !Number.isInteger(p.end) ||
      p.start < 0 ||
      p.end > text.length ||
      p.start >= p.end ||
      !Number.isFinite(p.score) ||
      p.score < 0.95
    )
      continue;
    const original = text.slice(p.start, p.end);
    if (
      !word.test(original) ||
      protectedWords.test(original) ||
      around.test(text[p.start - 1] ?? "") ||
      around.test(text[p.end] ?? "") ||
      /[A-Z]/.test(original.slice(1))
    )
      continue;
    const label = p.entity.replace(/^B-/, "");
    const replacement = label.startsWith("$REPLACE_")
      ? label.slice("$REPLACE_".length)
      : undefined;
    if (
      !replacement ||
      !word.test(replacement) ||
      protectedWords.test(replacement) ||
      original === replacement ||
      Math.abs(original.length - replacement.length) > 8
    )
      continue;
    if (
      existing.some((i) => p.start < i.end && p.end > i.start) ||
      out.some((i) => p.start < i.end && p.end > i.start)
    )
      continue;
    const candidate = {
      ...issue(
        "Local ML grammar",
        "Grammar",
        p.start,
        p.end,
        text,
        [replacement],
        "Local ML suggests a minimal grammar edit. Verify its scientific meaning.",
      ),
      revision,
      confidence: "medium" as const,
    };
    const decision = policy(candidate);
    if (decision.issue?.replacements.length) out.push(decision.issue);
  }
  return out;
}
