import { describe, expect, it } from "vitest";
import {
  exportStylePairs,
  importStylePairs,
  mergeStylePairs,
  newStylePair,
  styleIssues,
} from "./personalStyle";

describe("personal scientific writing style", () => {
  it("detects exact phrases with safe word boundaries and no substring false positives", () => {
    const p = newStylePair("It is important to note that", "Notably");
    expect(
      styleIssues("It is important to note that the result was unchanged.", [
        p,
      ]),
    ).toHaveLength(1);
    expect(styleIssues("PreIt is important to note that", [p])).toHaveLength(0);
    expect(styleIssues("An unrelated result.", [p])).toHaveLength(0);
  });
  it("respects sections and disabled examples", () => {
    const p = newStylePair(
      "The obtained results",
      "These results",
      "Discussion",
    );
    expect(styleIssues("The obtained results", [p], "Methods")).toHaveLength(0);
    expect(styleIssues("The obtained results", [p], "Discussion")).toHaveLength(
      1,
    );
    expect(
      styleIssues(
        "The obtained results",
        [{ ...p, enabled: false }],
        "Discussion",
      ),
    ).toHaveLength(0);
  });
  it("imports quoted CSV and JSON, and deduplicates examples", () => {
    const a = newStylePair("It was found that", "We found that");
    const b = newStylePair("The results, however", "However, the results");
    const csv = exportStylePairs([a, b], "csv");
    expect(importStylePairs(csv, "csv").map((p) => p.preferred)).toEqual([
      a.preferred,
      b.preferred,
    ]);
    expect(
      importStylePairs(exportStylePairs([a], "json"), "json"),
    ).toHaveLength(1);
    expect(
      mergeStylePairs([a], [newStylePair(a.original, "Our findings show")]),
    ).toHaveLength(1);
  });
  it("rejects malformed or unsafe input", () => {
    expect(() => importStylePairs("wrong,headers\na,b", "csv")).toThrow();
    expect(() => newStylePair("Same", "Same")).toThrow();
    expect(() => newStylePair("Line\nbreak", "Alternative")).toThrow();
    expect(() => importStylePairs('[{"original":"x"}]', "json")).toThrow();
  });
});
