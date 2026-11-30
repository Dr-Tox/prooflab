import { it, expect } from "vitest";
import { safeMlIssues, type ModelTokenPrediction } from "./mlPolicy";
import { issue } from "./model";
const prediction = (
  text: string,
  target: string,
  replacement: string,
  score = 0.999,
): ModelTokenPrediction => ({
  entity: "$REPLACE_" + replacement,
  score,
  start: text.indexOf(target),
  end: text.indexOf(target) + target.length,
});
it("accepts one minimal high-confidence ordinary grammar replacement", () => {
  const s = "The cells was exposed.";
  const result = safeMlIssues(s, [prediction(s, "was", "were")], 5);
  expect(result).toHaveLength(1);
  expect(result[0].original).toBe("was");
  expect(result[0].replacements).toEqual(["were"]);
  expect(result[0].revision).toBe(5);
});
it("requires high confidence, valid word boundaries and stable offsets", () => {
  const s = "The cells was exposed.";
  expect(safeMlIssues(s, [prediction(s, "was", "were", 0.8)], 1)).toEqual([]);
  expect(
    safeMlIssues(
      s,
      [{ entity: "$REPLACE_were", score: 1, start: -1, end: 2 }],
      1,
    ),
  ).toEqual([]);
  expect(
    safeMlIssues(
      "Microbeads",
      [{ entity: "$REPLACE_microbe", score: 1, start: 0, end: 5 }],
      1,
    ),
  ).toEqual([]);
});
it("never changes digits, identifiers, negation, scientific meaning markers", () => {
  const s = "PFAS may not cause toxicity at p53.";
  for (const target of ["PFAS", "may", "not", "cause", "p53"]) {
    const r = target === "cause" ? "not" : "were";
    if (target === "cause") {
      expect(safeMlIssues(s, [prediction(s, target, r)], 1)).toEqual([]);
    } else expect(safeMlIssues(s, [prediction(s, target, r)], 1)).toEqual([]);
  }
});
it("leaves existing Harper findings authoritative at overlapping spans", () => {
  const s = "The cells was exposed.";
  const native = issue("Bounded agreement", "Grammar", 10, 13, s, ["were"], "");
  expect(safeMlIssues(s, [prediction(s, "was", "were")], 2, [native])).toEqual(
    [],
  );
});
