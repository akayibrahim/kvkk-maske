// Detectors find spans in the original text; mask.ts does the replacement in a single pass.
// Rule: a value whose checksum passes is masked. If the checksum fails but a context word sits
// right before it (TC, IBAN, VKN...), it is masked anyway: over-masking is cheaper than leaking.
import { digits, isValidTckn, isValidVkn, isValidIban, isValidLuhn } from "./validators.ts";
import { FIRST_NAME_SET, AMBIGUOUS_NAMES, CUES_BEFORE, CUES_AFTER, NOT_A_NAME } from "./names.ts";
import { address } from "./address.ts";

export type Confidence = "checksum" | "context" | "pattern" | "list" | "dictionary" | "cue" | "repeat";

export type Finding = {
  start: number;
  end: number;
  label: string;
  normal: string; // so that different spellings of the same value land on the same placeholder
  priority: number;
  confidence: Confidence;
};

export type Suspect = { kind: string; start: number; end: number };

export type Known = { value: string; label?: string };

export type ScanResult = { findings: Finding[]; suspects: Suspect[] };

export type ScanOptions = { address?: boolean };

const lower = (s: string) => s.toLocaleLowerCase("tr");
// HTML mails can have non-breaking spaces (U+00A0, U+202F) between words.
const SPACE = /^[ \t\u00A0\u202F]+$/;
const DOT_SPACE = /^\.?[ \t\u00A0\u202F]+$/;

function before(text: string, start: number, window = 40): string {
  return lower(text.slice(Math.max(0, start - window), start));
}

// --- Ready-made text that looks like a placeholder: it goes into the vault too, so unmasking does not mix them up ---
export const PLACEHOLDER_PATTERN = /\[\s*([\p{L}-]+(?:_[\p{L}-]+)*)[_\s-]?(\d+)\s*\]/gu;

function placeholderLike(text: string): Finding[] {
  return [...text.matchAll(PLACEHOLDER_PATTERN)].map((m) => ({
    start: m.index!, end: m.index! + m[0].length, label: "TEXT", normal: m[0], priority: 110, confidence: "pattern" as Confidence,
  }));
}

// --- The user's own list (customer names, companies, people) ---
function knownValues(text: string, list: Known[]): Finding[] {
  const ltext = lower(text); // Turkish lower-casing preserves length
  const out: Finding[] = [];
  for (const k of list) {
    const needle = lower(k.value.trim());
    if (needle.length < 2) continue;
    for (let i = ltext.indexOf(needle); i >= 0; i = ltext.indexOf(needle, i + 1)) {
      const prev = text[i - 1], next = text[i + needle.length];
      if ((prev && /[\p{L}\p{N}]/u.test(prev)) || (next && /[\p{L}\p{N}]/u.test(next))) continue;
      out.push({ start: i, end: i + needle.length, label: k.label ?? "PERSON", normal: needle, priority: 100, confidence: "list" });
    }
  }
  return out;
}

function email(text: string): Finding[] {
  const re = /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu;
  return [...text.matchAll(re)].map((m) => ({
    start: m.index!, end: m.index! + m[0].length, label: "EMAIL", normal: lower(m[0]), priority: 90, confidence: "pattern" as Confidence,
  }));
}

function iban(text: string): Finding[] {
  const out: Finding[] = [];
  // TR IBAN: TR + 24 digits (spaces between groups allowed). Masked even if the checksum fails: nothing else has this shape.
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])TR\s?\d{2}(?:\s?\d){22}(?!\p{N})/giu)) {
    const n = m[0].replace(/\s/g, "").toUpperCase();
    out.push({ start: m.index!, end: m.index! + m[0].length, label: "IBAN", normal: n, priority: 85, confidence: isValidIban(n) ? "checksum" : "pattern" });
  }
  // Foreign IBAN: only if the checksum passes. Retries by trimming an over-captured tail.
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])(?!TR)[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){10,30}/gu)) {
    let raw = m[0];
    while (raw.replace(/\s/g, "").length >= 15) {
      const n = raw.replace(/\s/g, "");
      if (isValidIban(n)) {
        out.push({ start: m.index!, end: m.index! + raw.length, label: "IBAN", normal: n, priority: 85, confidence: "checksum" });
        break;
      }
      raw = raw.slice(0, -1).trimEnd();
    }
  }
  return out;
}

// A random window passes Luhn with 10% probability; the most common length wins.
const CARD_LENGTH_ORDER = [16, 15, 19, 13, 14, 17, 18];

function card(text: string): Finding[] {
  const out: Finding[] = [];
  for (const m of text.matchAll(/(?<!\p{N})\d(?:[ -]?\d){12,40}(?!\p{N})/gu)) {
    // A neighbouring number ("34 <card>", "<card> 12") can inflate the match: try 13–19 digit
    // sub-windows on group boundaries; among those passing Luhn, pick the most common card length.
    const groups = [...m[0].matchAll(/\d+/g)].map((g) => ({ start: m.index! + g.index!, s: g[0] }));
    let best: { start: number; end: number; n: string } | undefined;
    for (let a = 0; a < groups.length; a++) {
      let n = "";
      for (let b = a; b < groups.length; b++) {
        n += groups[b].s;
        if (n.length > 19) break;
        if (n.length >= 13 && isValidLuhn(n) && (!best || CARD_LENGTH_ORDER.indexOf(n.length) < CARD_LENGTH_ORDER.indexOf(best.n.length))) {
          best = { start: groups[a].start, end: groups[b].start + groups[b].s.length, n };
        }
      }
    }
    if (best) {
      out.push({ start: best.start, end: best.end, label: "CARD", normal: best.n, priority: 80, confidence: "checksum" });
      continue;
    }
    const n = digits(m[0]);
    if (/(?<!\p{L})(kart\p{L}*|card|visa|master\p{L}*|amex|troy)(?!\p{L})/u.test(before(text, m.index!)) && n.length >= 15 && n.length <= 19) {
      out.push({ start: m.index!, end: m.index! + m[0].length, label: "CARD", normal: n, priority: 80, confidence: "context" });
    }
  }
  return out;
}

function tckn(text: string, suspects: Suspect[]): Finding[] {
  const out: Finding[] = [];
  for (const m of text.matchAll(/(?<!\p{N})[1-9]\d{10}(?!\p{N})/gu)) {
    const start = m.index!, end = start + 11;
    if (isValidTckn(m[0])) {
      out.push({ start, end, label: "TCKN", normal: m[0], priority: 75, confidence: "checksum" });
    } else if (/(?<!\p{L})(t\.?\s?c\.?|kimlik|tckn)(?!\p{L})/u.test(before(text, start, 30))) {
      out.push({ start, end, label: "TCKN", normal: m[0], priority: 75, confidence: "context" });
    } else {
      suspects.push({ kind: "11-digit number", start, end });
    }
  }
  return out;
}

function phone(text: string): Finding[] {
  const out: Finding[] = [];
  const re = /(?<![\p{N}+])(\+?\s?90[\s.-]?|0[\s.-]?)?\(?([2-5]\d{2})\)?[\s.-]?(\d{3})[\s.-]?(\d{2})[\s.-]?(\d{2})(?!\p{N})/gu;
  for (const m of text.matchAll(re)) {
    const hasPrefix = Boolean(m[1]);
    const context = /(?<!\p{L})(tel|telefon\p{L}*|gsm|cep|faks|fax|ara(?:y\p{L}*|ma\p{L}*)?)(?!\p{L})/u.test(before(text, m.index!, 25));
    // 10 digits without a prefix: a phone if mobile (5xx) or if there is context; otherwise it may be a VKN, leave it.
    if (!hasPrefix && m[2][0] !== "5" && !context) continue;
    const n = m[2] + m[3] + m[4] + m[5];
    out.push({ start: m.index!, end: m.index! + m[0].length, label: "PHONE", normal: n, priority: 70, confidence: hasPrefix || context ? "pattern" : "context" });
  }
  return out;
}

function vkn(text: string): Finding[] {
  const out: Finding[] = [];
  for (const m of text.matchAll(/(?<!\p{N})\d{10}(?!\p{N})/gu)) {
    const context = /(?<!\p{L})(vkn|vergi\s*(kimlik\s*)?(no|numarası)|v\.\s?d\.?|vd|vergi dairesi)(?!\p{L})/u.test(before(text, m.index!, 50));
    if (!context) continue;
    out.push({ start: m.index!, end: m.index! + 10, label: "VKN", normal: m[0], priority: 65, confidence: isValidVkn(m[0]) ? "checksum" : "context" });
  }
  return out;
}

function passport(text: string): Finding[] {
  const out: Finding[] = [];
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])[A-Z]\d{8}(?![\p{L}\p{N}])/gu)) {
    if (!/(?<!\p{L})(pasaport\p{L}*|passport)(?!\p{L})/u.test(before(text, m.index!, 40))) continue;
    out.push({ start: m.index!, end: m.index! + m[0].length, label: "PASSPORT", normal: m[0], priority: 60, confidence: "context" });
  }
  return out;
}

function birthDate(text: string): Finding[] {
  const out: Finding[] = [];
  const re = /(doğum\s*tarihi|doğum|d\.\s?t\.)\s*[:\-]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/giu;
  for (const m of text.matchAll(re)) {
    const start = m.index! + m[0].length - m[2].length;
    out.push({ start, end: start + m[2].length, label: "BIRTH_DATE", normal: m[2].replace(/[/-]/g, "."), priority: 55, confidence: "context" });
  }
  return out;
}

// Units and abbreviations that look like a plate's letter group.
const UNITS = new Set(["TL", "KG", "GB", "MB", "TB", "KM", "CM", "MM", "ML", "LT", "USD", "EUR", "TRY", "KDV", "ÖTV", "AD", "ADT", "GR", "M", "X", "CC"]);

function plate(text: string): Finding[] {
  const out: Finding[] = [];
  const re = /(?<![\p{L}\p{N}])(0[1-9]|[1-7]\d|8[01])\s?([A-Z]{1,3})\s?(\d{2,5})(?![\p{L}\p{N}])/gu;
  for (const m of text.matchAll(re)) {
    const [, , letters, number] = m;
    if (UNITS.has(letters)) continue;
    const valid = (letters.length === 1 && number.length >= 4) || (letters.length === 2 && number.length >= 3 && number.length <= 4) || (letters.length === 3 && number.length <= 3);
    if (!valid) continue;
    out.push({ start: m.index!, end: m.index! + m[0].length, label: "PLATE", normal: m[0].replace(/\s/g, ""), priority: 50, confidence: "pattern" });
  }
  return out;
}

// --- Person names: cue words + first-name dictionary. Not NER; best effort. ---
type Token = { s: string; k: string; start: number; end: number };

const isCapitalised = (s: string) => {
  const c = s[0];
  return c === c.toLocaleUpperCase("tr") && c !== c.toLocaleLowerCase("tr");
};

function people(text: string): Finding[] {
  const j: Token[] = [...text.matchAll(/\p{L}+/gu)].map((m) => ({
    s: m[0], k: lower(m[0]), start: m.index!, end: m.index! + m[0].length,
  }));
  const between = (a: Token, b: Token) => text.slice(a.end, b.start);
  const adjacent = (i: number) => i + 1 < j.length && SPACE.test(between(j[i], j[i + 1]));
  const namePart = (t: Token) => isCapitalised(t.s) && t.s.length >= 2 && !NOT_A_NAME.has(t.k);
  const out: Finding[] = [];
  const add = (i: number, last: number, confidence: Confidence) => {
    const start = j[i].start, end = j[last].end;
    const normal = j.slice(i, last + 1).map((t) => t.k).join(" ");
    out.push({ start, end, label: "PERSON", normal, priority: 40, confidence });
  };
  // collect at most 3 name parts starting at i
  const collect = (i: number): number => {
    let last = i;
    while (last - i < 2 && adjacent(last) && namePart(j[last + 1])) last++;
    return last;
  };

  for (let i = 0; i < j.length; i++) {
    const t = j[i];
    // 1) "Sayın Ahmet Yılmaz", "Av. Elif Kaya", "Prof. Dr. ..."
    if (CUES_BEFORE.has(t.k)) {
      let k = i;
      while (k + 1 < j.length && CUES_BEFORE.has(j[k + 1].k) && DOT_SPACE.test(between(j[k], j[k + 1]))) k++;
      if (k + 1 < j.length && DOT_SPACE.test(between(j[k], j[k + 1])) && namePart(j[k + 1])) {
        const last = collect(k + 1);
        add(k + 1, last, "cue");
        i = last;
        continue;
      }
    }
    // 2) "Yılmaz Bey", "Ayşe Hanım"
    if (namePart(t)) {
      let last = i;
      // The two-word form ("Ayşe Kaya Hanım") only if the first word is a known first name: not "Merhaba Zeynep Hanım".
      if (FIRST_NAME_SET.has(t.k) && adjacent(i) && namePart(j[i + 1]) && adjacent(i + 1) && CUES_AFTER.has(j[i + 2]?.k)) last = i + 1;
      if (adjacent(last) && CUES_AFTER.has(j[last + 1].k)) {
        add(i, last, "cue");
        i = last + 1;
        continue;
      }
    }
    // 3) A first name from the dictionary (+ surname). Ambiguous names only with a capitalised surname next to them.
    if (namePart(t) && FIRST_NAME_SET.has(t.k)) {
      const last = collect(i);
      if (AMBIGUOUS_NAMES.has(t.k) && last === i) continue;
      add(i, last, "dictionary");
      i = last;
    }
  }
  return out;
}

// --- Names from context: form field ("Ad Soyad: X"), greeting ("Merhaba X", "Dear X"), signature ("Saygılarımla,\nX") ---
const FORM_FIELD = /(?<!\p{L})(ad(?:ı)?\s+soyad(?:ı)?|ad(?:ı)?|soyad(?:ı)?|isim|ismi|name|full name|contact name|müşteri(?:\s+adı)?|yetkili(?:\s+kişi)?|gönderen|alıcı|hasta(?:\s+adı)?|danışan|veli|öğrenci)\s*:\s*/gu;
const GREETING = /(?<!\p{L})(merhaba|selam|sevgili|dear|hi|hello|hey)[ \t\u00A0]+/gu;
const SIGNATURE = /(?<!\p{L})(saygılarımla|teşekkürler|teşekkür ederim|iyi çalışmalar|sevgilerimle|regards|best regards|kind regards|best|thanks|cheers)[,.!]?[ \t\u00A0]*\r?\n[ \t\u00A0]*/gu;
const NAME_TOKEN = /^(\p{Lu}[\p{Ll}'’-]*\p{Ll}|\p{Lu}{2,})/u;

/** Take at most 3 capitalised words starting at idx as a name. */
function takeNames(text: string, idx: number): { end: number; normal: string } | null {
  let i = idx, end = -1;
  const words: string[] = [];
  while (words.length < 3) {
    const m = text.slice(i).match(NAME_TOKEN);
    if (!m) break;
    const k = lower(m[0]);
    if (NOT_A_NAME.has(k) || CUES_AFTER.has(k)) break;
    if (/^[ \t\u00A0]*:/.test(text.slice(i + m[0].length))) break; // "E-posta:" is the label of the next field
    words.push(k);
    end = i + m[0].length;
    const space = text.slice(end).match(/^[ \t\u00A0\u202F]+/);
    if (!space) break;
    i = end + space[0].length;
  }
  return words.length ? { end, normal: words.join(" ") } : null;
}

function namesFromContext(text: string): Finding[] {
  const ltext = lower(text); // length is preserved; the patterns are written in lower case
  const out: Finding[] = [];
  for (const re of [FORM_FIELD, GREETING, SIGNATURE]) {
    for (const m of ltext.matchAll(re)) {
      const start = m.index! + m[0].length;
      const a = takeNames(text, start);
      if (a) out.push({ start, end: a.end, label: "PERSON", normal: a.normal, priority: 45, confidence: "cue" });
    }
  }
  return out;
}

const ORGANISATION = /(?<!\p{L})(ltd|şti|a\.?ş|inc|llc|gmbh|corp|bank\p{L}*|team|ekib\p{L}*|destek|support|bilgilendir\p{L}*|payments?|pay|google|github|microsoft|apple|amazon|linkedin|no-?reply|notifications?|bildirim\p{L}*|store|mağaza\p{L}*|hizmet\p{L}*|services?|cloud|platform\p{L}*|akademi|academy|news|bülten|newsletter|info|admin|hesap|account\p{L}*|security|güvenlik|sistem\p{L}*|system|portal|sgk|gib|belediye\p{L}*|üniversite\p{L}*|university|holding|group|grup|teknoloji\p{L}*|technolog\p{L}*|labs?|yazılım|software|digital|dijital|media|medya|market\p{L}*|shop|airlines?|havayolları|kargo|sigorta|insurance|finans|finance|yatırım|borsa|kampanya|ödeme|fatura|billing|sales|satış|pazarlama|careers?|kariyer|demo|uygulama|app|from|via|the|official|resmi|merkez\p{L}*|müdürlüğü|başkanlığı|derneği|vakfı|kulübü|club|studio|stüdyo|agency|ajans)(?!\p{L})/u;

/** Does a sender / display name look like a person? (2–4 capitalised words, no digits, no organisation keyword.)
 *  Used to catch person names in mail headers that are not in the dictionary. */
export function looksLikePersonName(name: string): boolean {
  const clean = name.trim().replace(/^["'“]|["'”]$/g, "");
  if (/^[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]{2,4}$/u.test(clean)) return true; // 王小明, 김민준
  const w = clean.split(/[ \t\u00A0]+/);
  if (w.length < 2 || w.length > 4) return false;
  if (/[\d@&|/\\()[\]]/.test(clean) || ORGANISATION.test(lower(clean))) return false;
  return w.every((x) => /^\p{Lu}[\p{Ll}'’.-]*\p{Ll}$/u.test(x) || /^\p{Lu}{2,}$/u.test(x));
}

// If part of a found name ("Ahmet Yılmaz" → "Yılmaz") appears again on its own, catch that too.
// It gets its own placeholder so that unmasking is exact.
function repeats(text: string, names: Finding[]): Finding[] {
  const parts = new Set<string>();
  for (const f of names) {
    const words = f.normal.split(/\s+/);
    if (words.length < 2) continue;
    for (const w of words) if (w.length >= 3 && !NOT_A_NAME.has(w)) parts.add(w);
  }
  if (!parts.size) return [];
  return [...text.matchAll(/\p{L}+/gu)]
    .filter((m) => isCapitalised(m[0]) && parts.has(lower(m[0])))
    .map((m) => ({ start: m.index!, end: m.index! + m[0].length, label: "PERSON", normal: lower(m[0]), priority: 35, confidence: "repeat" as Confidence }));
}

export function scan(text: string, list: Known[] = [], options: ScanOptions = {}): ScanResult {
  const suspects: Suspect[] = [];
  const knownFindings = knownValues(text, list);
  const personFindings = [...people(text), ...namesFromContext(text)];
  const names = [...personFindings, ...knownFindings.filter((f) => f.label === "PERSON")];
  const findings = [
    ...placeholderLike(text),
    ...knownFindings,
    ...email(text),
    ...iban(text),
    ...card(text),
    ...tckn(text, suspects),
    ...phone(text),
    ...vkn(text),
    ...passport(text),
    ...birthDate(text),
    ...plate(text),
    ...personFindings,
    ...repeats(text, names),
  ];
  if (options.address) findings.push(...address(text, findings));
  return { findings, suspects };
}
