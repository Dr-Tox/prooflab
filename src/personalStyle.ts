import type { Issue } from "./model";
export interface StylePair {
  id: string;
  original: string;
  preferred: string;
  section: "All" | "Introduction" | "Methods" | "Results" | "Discussion";
  enabled: boolean;
}
export type StyleSection = StylePair["section"];
const sections = ["All", "Introduction", "Methods", "Results", "Discussion"];
function validate(raw: unknown): StylePair {
  if (!raw || typeof raw !== "object") throw Error("Invalid style example.");
  const x = raw as Record<string, unknown>,
    original = String(x.original ?? "").trim(),
    preferred = String(x.preferred ?? "").trim(),
    section = String(x.section ?? "All");
  if (
    !original ||
    !preferred ||
    original === preferred ||
    original.length > 500 ||
    preferred.length > 500 ||
    /[\u0000-\u001f\u007f]/.test(original + preferred)
  )
    throw Error("Use two different single-line phrases (1–500 characters).");
  if (!sections.includes(section)) throw Error("Invalid manuscript section.");
  return {
    id: crypto.randomUUID(),
    original,
    preferred,
    section: section as StyleSection,
    enabled: true,
  };
}
export function newStylePair(
  original: string,
  preferred: string,
  section: StyleSection = "All",
) {
  return validate({ original, preferred, section });
}
function parseCsv(input: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  const s = input.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((v) => v.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (quoted) throw Error("Unclosed CSV quotation mark.");
  row.push(cell);
  if (row.some((v) => v.trim())) rows.push(row);
  const header = rows.shift()?.map((x) => x.trim().toLowerCase());
  if (!header || !["original", "preferred"].every((x) => header.includes(x)))
    throw Error("CSV needs original,preferred headers (optional: section).");
  return rows.map((values) =>
    Object.fromEntries(header.map((key, i) => [key, values[i] ?? ""])),
  );
}
export function importStylePairs(
  content: string,
  format: "csv" | "json",
): StylePair[] {
  if (content.length > 1_000_000) throw Error("Style file must be under 1 MB.");
  const data: unknown =
    format === "json" ? JSON.parse(content) : parseCsv(content);
  if (!Array.isArray(data) || data.length > 500)
    throw Error("Import must contain at most 500 pairs.");
  return data.map(validate);
}
export function mergeStylePairs(
  existing: StylePair[],
  incoming: StylePair[],
): StylePair[] {
  const map = new Map(
    existing.map((x) => [x.original.toLowerCase() + "|" + x.section, x]),
  );
  for (const item of incoming)
    map.set(item.original.toLowerCase() + "|" + item.section, item);
  if (map.size > 500)
    throw Error("Style library supports at most 500 examples.");
  return [...map.values()];
}
export function exportStylePairs(
  pairs: StylePair[],
  format: "csv" | "json",
): string {
  if (format === "json")
    return JSON.stringify(
      pairs.map(({ original, preferred, section }) => ({
        original,
        preferred,
        section,
      })),
      null,
      2,
    );
  const q = (s: string) => '"' + s.replace(/"/g, '""') + '"';
  return [
    "original,preferred,section",
    ...pairs.map((p) => [p.original, p.preferred, p.section].map(q).join(",")),
  ].join("\r\n");
}
export function styleIssues(
  text: string,
  pairs: StylePair[],
  section: StyleSection = "All",
): Issue[] {
  const out: Issue[] = [],
    used: Array<[number, number]> = [];
  for (const p of pairs) {
    if (!p.enabled || (p.section !== "All" && p.section !== section)) continue;
    const hay = text.toLowerCase(),
      needle = p.original.toLowerCase();
    let pos = 0;
    while (pos < text.length) {
      const i = hay.indexOf(needle, pos);
      if (i < 0) break;
      const end = i + p.original.length;
      pos = end;
      if (
        (i > 0 && /[\p{L}\p{N}_]/u.test(text[i - 1])) ||
        (end < text.length && /[\p{L}\p{N}_]/u.test(text[end])) ||
        used.some(([a, b]) => i < b && end > a)
      )
        continue;
      used.push([i, end]);
      out.push({
        id: "style-" + p.id + "-" + i,
        rule: "PersonalStyle:" + p.id,
        category: "Style",
        start: i,
        end,
        original: text.slice(i, end),
        replacements: [p.preferred],
        explanation:
          "Your saved writing preference. Verify scientific meaning and context before accepting.",
        confidence: "medium",
      });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
