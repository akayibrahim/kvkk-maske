import { Vault, foldLabel } from "./vault.ts";
import { scan, PLACEHOLDER_PATTERN, type Known, type Finding, type Confidence } from "./detectors.ts";

// KVKK art. 6 special-category data: not masked (it would destroy the meaning of the text) but reported;
// with the "block" policy the text is flagged so that it is not sent out.
// Keys are the English category names; the patterns match Turkish text.
const SPECIAL_CATEGORIES: Record<string, RegExp> = {
  health: /(?<!\p{L})(tanı(?:sı|sına|ları|yla|ya|nın)?(?!\p{L})|teşhis|hastalı[kğ]|reçete|ilaç|ameliyat|tedavi|kanser|diyabet|tansiyon|psikiyatr|depresyon|gebelik|hamile|engelli|hiv|epikriz|muayene|kan grubu|sağlık raporu)/u,
  religion: /(?<!\p{L})(dini inanc|mezhep|din değiştir|dini görüş)/u,
  "political opinion": /(?<!\p{L})(parti üyeliğ|siyasi görüş|siyasi düşünce)/u,
  "union membership": /(?<!\p{L})(sendika)/u,
  "criminal record": /(?<!\p{L})(sabıka|mahkûmiyet|mahkumiyet|ceza kaydı|adli sicil)/u,
  "biometric/genetic": /(?<!\p{L})(parmak izi|biyometrik|genetik|dna)/u,
  "sex life": /(?<!\p{L})(cinsel)/u,
};

export type Policy = {
  /** Per label: labels listed in "keep" are not masked. By default everything is masked. */
  keep?: string[];
  /** What to do when special-category data is suspected. Default "warn". */
  specialCategory?: "warn" | "block";
  /** Mask postal addresses (Mah./Cad./Sok./No:/postal code/district-province, or a line after "Adres:").
   *  Off by default: it changes what the model sees, and address detection is best effort. */
  address?: boolean;
};

export type Match = { placeholder: string; label: string; start: number; end: number; confidence: Confidence };

export type Report = {
  hidden: number; // number of distinct values
  labels: Record<string, number>; // label → number of distinct values
  placeholders: string[];
  suspicious: Record<string, number>; // not masked, but worth attention
  specialCategories: string[];
  summary: string;
};

export type MaskResult = {
  text: string;
  report: Report;
  /** True if the policy is "block" and special-category data is suspected: do not send the text out. */
  blocked: boolean;
  /** Positions in the original text; contain no values. For highlighting in a local UI. */
  matches: Match[];
};

export type MaskOptions = { vault?: Vault; known?: Known[]; policy?: Policy };

function nonOverlapping(findings: Finding[]): Finding[] {
  const sorted = [...findings].sort((a, b) => b.priority - a.priority || b.end - b.start - (a.end - a.start) || a.start - b.start);
  const accepted: Finding[] = [];
  for (const f of sorted) {
    if (!accepted.some((k) => f.start < k.end && k.start < f.end)) accepted.push(f);
  }
  return accepted.sort((a, b) => a.start - b.start);
}

// [singular, plural] used in the summary sentence.
const LABEL_NAME: Record<string, [string, string]> = {
  PERSON: ["name", "names"], TCKN: ["Turkish ID number", "Turkish ID numbers"], VKN: ["tax number", "tax numbers"],
  IBAN: ["IBAN", "IBANs"], CARD: ["card number", "card numbers"], EMAIL: ["email", "emails"], PHONE: ["phone", "phones"],
  PASSPORT: ["passport number", "passport numbers"], BIRTH_DATE: ["birth date", "birth dates"], PLATE: ["plate", "plates"], ADDRESS: ["address", "addresses"],
  TEXT: ["placeholder-like text", "placeholder-like texts"],
};

const plural = (n: number, singular: string) => (n === 1 ? singular : `${singular}s`);

// Custom labels from `known` are lower-cased as given: Turkish rules only if the label has Turkish letters
// ("MÜŞTERİ" → "müşteri"), plain rules otherwise ("CLIENT" → "client", not "clıent").
const lowerLabel = (l: string) => (/[İıŞşĞğÜüÖöÇç]/.test(l) ? l.toLocaleLowerCase("tr") : l.toLowerCase());

/** How a label count is written in summary sentences: "3 names", "1 IBAN", "2 müşteri". */
export function describeCount(label: string, n: number): string {
  const names = LABEL_NAME[label];
  return `${n} ${names ? names[n === 1 ? 0 : 1] : lowerLabel(label)}`;
}

function summarize(labels: Record<string, number>, suspicious: Record<string, number>, special: string[]): string {
  const parts = Object.entries(labels).map(([l, n]) => describeCount(l, n));
  let s = parts.length ? `${parts.join(", ")} hidden.` : "No personal data found to hide.";
  const sus = Object.entries(suspicious).map(([kind, n]) => `${n} ${plural(n, kind)}`);
  if (sus.length) s += ` Left unverified: ${sus.join(", ")}.`;
  if (special.length) s += ` Possible special-category data: ${special.join(", ")}.`;
  return s;
}

/** Masks the text. If no vault is given a new in-memory vault is created (keep the result to unmask later). */
export function mask(text: string, options: MaskOptions = {}): MaskResult & { vault: Vault } {
  const vault = options.vault ?? new Vault();
  const keep = new Set(options.policy?.keep ?? []);
  const { findings, suspects } = scan(text, options.known, { address: options.policy?.address });
  const selected = nonOverlapping(findings).filter((f) => !keep.has(f.label));

  let output = "";
  let cursor = 0;
  const matches: Match[] = [];
  const labelSets = new Map<string, Set<string>>();
  for (const f of selected) {
    const ph = vault.placeholder(f.label, f.normal, text.slice(f.start, f.end));
    output += text.slice(cursor, f.start) + ph;
    cursor = f.end;
    matches.push({ placeholder: ph, label: f.label, start: f.start, end: f.end, confidence: f.confidence });
    if (!labelSets.has(f.label)) labelSets.set(f.label, new Set());
    labelSets.get(f.label)!.add(ph);
  }
  output += text.slice(cursor);

  const suspicious: Record<string, number> = {};
  for (const s of suspects) {
    if (selected.some((f) => s.start < f.end && f.start < s.end)) continue; // part of another finding
    suspicious[s.kind] = (suspicious[s.kind] ?? 0) + 1;
  }

  const loutput = output.toLocaleLowerCase("tr");
  const specialCategories = Object.entries(SPECIAL_CATEGORIES).filter(([, re]) => re.test(loutput)).map(([k]) => k);

  const labels = Object.fromEntries([...labelSets].map(([l, s]) => [l, s.size]));
  const placeholders = [...new Set(matches.map((m) => m.placeholder))];
  return {
    text: output,
    vault,
    blocked: options.policy?.specialCategory === "block" && specialCategories.length > 0,
    matches,
    report: {
      hidden: placeholders.length,
      labels,
      placeholders,
      suspicious,
      specialCategories,
      summary: summarize(labels, suspicious, specialCategories),
    },
  };
}

export type UnmaskResult = { text: string; unknown: string[] };

/** Turns the placeholders in the model's output back into real values, locally.
 *  Also recognises mangled spellings such as "[PERSON_1]'e", "[person_1]", "[PERSON 1]". */
export function unmask(text: string, vault: Vault): UnmaskResult {
  const unknown: string[] = [];
  const result = text.replace(PLACEHOLDER_PATTERN, (whole, label: string, no: string) => {
    const v = vault.resolve(label, Number(no)) ?? vault.resolve(foldLabel(label), Number(no));
    if (v === undefined) {
      unknown.push(whole);
      return whole;
    }
    return v;
  });
  return { text: result, unknown };
}
