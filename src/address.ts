// Turkish postal addresses. Opt-in (policy.address), best effort, rule based.
// An address is a chain of components: "Atatürk Mah. Cumhuriyet Cad. No: 12 D: 5 34710 Kadıköy/İstanbul".
// A chain starts at a street-level marker with a capitalised name before it (Mah., Cad., Sok., Bulvarı...)
// and is accepted only with at least two components, so "Cumhuriyet Caddesi'ndeki şube" alone is left alone.
// A line after "Adres:" is taken as a whole.
import type { Finding } from "./detectors.ts";

export const ADDRESS_PRIORITY = 58;

const lower = (s: string) => s.toLocaleLowerCase("tr");

const PROVINCES = new Set(
  `adana adıyaman afyon afyonkarahisar ağrı amasya ankara antalya artvin aydın balıkesir bilecik bingöl bitlis bolu
burdur bursa çanakkale çankırı çorum denizli diyarbakır edirne elazığ erzincan erzurum eskişehir gaziantep antep
giresun gümüşhane hakkari hatay ısparta isparta mersin içel istanbul izmir kars kastamonu kayseri kırklareli kırşehir
kocaeli izmit konya kütahya malatya manisa kahramanmaraş maraş mardin muğla muş nevşehir niğde ordu rize sakarya adapazarı
samsun siirt sinop sivas tekirdağ tokat trabzon tunceli şanlıurfa urfa uşak van yozgat zonguldak aksaray bayburt
karaman kırıkkale batman şırnak bartın ardahan ığdır yalova karabük kilis osmaniye düzce kktc lefkoşa türkiye turkey`
    .split(/\s+/)
    .filter(Boolean),
);

// Street-level markers, matched on the lower-cased text.
const STREET =
  "mahallesi|mahalle|mah\\.?|mh\\.|caddesi|cadde|cad\\.?|cd\\.|sokağı|sokak|sok\\.?|sk\\.|bulvarı|bulvar|blv\\.|bulv\\.|" +
  "küme evleri|sitesi|apartmanı|apt\\.|plaza|köyü|mevkii";
const STREET_RE = new RegExp(`(?<!\\p{L})(?:${STREET})(?!\\p{L})`, "gu");
const STREET_AT = new RegExp(`(?:${STREET})(?!\\p{L})`, "uy");
// 1–4 capitalised words or numbers ("Atatürk", "19 Mayıs", "1453.") right before a marker.
const NAME_BEFORE = /((?:(?:\p{Lu}[\p{L}'’]*\.?|\d+\.?)[ \t\u00A0]+){1,4})$/u;
const NAME_WORD_AT = /(?:\p{Lu}[\p{L}'’]*\.?|\d+\.?)[ \t\u00A0]+/uy;
// Door, flat, floor, block: "No: 12", "No:12/3", "D. 5", "Daire 4", "Kat:2", "B Blok".
const UNIT_AT =
  /(?:(?:kapı\s*no|iç\s*kapı(?:\s*no)?|no|numara|daire|d|kat|blok)\s*[:.]?\s*\d+[a-zçğıöşü]?(?:\s*\/\s*\d+[a-zçğıöşü]?)?|[a-z]\s?blok)(?![\p{L}\p{N}])/uy;
const POSTAL_AT = /\d{5}(?!\p{N})/y;
const CAP_WORD_AT = /\p{Lu}[\p{L}]*(?![\p{L}])/uy;
const SEPARATOR_AT = /[ \t\u00A0,;–-]*(?:\r?\n[ \t\u00A0]*)?/y;
const PLACE_SEP_AT = /[ \t\u00A0]*[\/,-]?[ \t\u00A0]*/y;
const LABEL_RE =
  /(?<!\p{L})(?:(?:ev|iş|ikamet|teslimat|fatura|açık|posta|kargo)\s+)?(?:adres(?:i|im)?|address)\s*:[ \t\u00A0]*/gu;
const NOT_POSTAL = /(?<!\p{L})(?:web|ip|mac|e-?posta|e-?mail|mail|url|internet|site|sunucu|server|bağlantı)[ \t\u00A0]+(?:adres|address)\p{L}*\s*:[ \t\u00A0]*$/u;
const NOT_POSTAL_VALUE = /^(?:https?:\/\/|www\.|\S+@\S+$|\d{1,3}(?:\.\d{1,3}){3}(?!\d)|[0-9a-f]{2}(?::[0-9a-f]{2}){5})/iu;
const LINE_STOP = /[ \t\u00A0,;]+(?:tel|telefon|gsm|cep|e-?posta|email|e-mail|faks|fax|vkn|vergi)(?!\p{L})/u;

function stickyAt(re: RegExp, s: string, pos: number): RegExpExecArray | null {
  re.lastIndex = pos;
  return re.exec(s);
}

/** Length of a "Name Name Marker" component starting at pos, or 0. */
function namedStreetAt(text: string, ltext: string, pos: number): number {
  let p = pos;
  for (let words = 0; words < 4; words++) {
    const w = stickyAt(NAME_WORD_AT, text, p);
    if (!w) break;
    p += w[0].length;
    const m = stickyAt(STREET_AT, ltext, p);
    if (m) return p + m[0].length - pos;
  }
  return 0;
}

/** Length of a district/province component at pos ("Kadıköy/İstanbul", "ANKARA", "Maltepe, İstanbul"), or 0. */
function placeAt(text: string, ltext: string, pos: number): number {
  const a = stickyAt(CAP_WORD_AT, text, pos);
  if (!a) return 0;
  const aEnd = pos + a[0].length;
  const sep = stickyAt(PLACE_SEP_AT, text, aEnd)!;
  const b = stickyAt(CAP_WORD_AT, text, aEnd + sep[0].length);
  if (b && sep[0].length > 0 && PROVINCES.has(lower(b[0]))) return aEnd + sep[0].length + b[0].length - pos;
  if (PROVINCES.has(lower(a[0]))) return a[0].length;
  return 0;
}

function componentAt(text: string, ltext: string, pos: number): number {
  const street = namedStreetAt(text, ltext, pos);
  if (street) return street;
  const unit = stickyAt(UNIT_AT, ltext, pos);
  if (unit) return unit[0].length;
  const postal = stickyAt(POSTAL_AT, text, pos);
  if (postal) {
    const n = Number(postal[0]);
    if (n >= 1000 && n <= 81999) return 5;
  }
  return placeAt(text, ltext, pos);
}

type Span = { start: number; end: number };

function chains(text: string, ltext: string): Span[] {
  const out: Span[] = [];
  for (const m of ltext.matchAll(STREET_RE)) {
    const name = text.slice(Math.max(0, m.index! - 60), m.index!).match(NAME_BEFORE);
    if (!name) continue;
    let start = m.index! - name[1].length;
    // A name word glued to what comes before it ("26/03/1984 Gazi Cad.") belongs to that, not to the street.
    while (start < m.index! && start > 0 && /[\p{L}\p{N}\/.\-:]/u.test(text[start - 1])) {
      const next = text.slice(start, m.index!).match(/^\S+[ \t\u00A0]+/u);
      if (!next) break;
      start += next[0].length;
    }
    // A word ending in a dot before the last name word ends a sentence ("… 1968. Caferağa Mah."); the
    // last word may keep its dot ("1453. Sokak").
    const words = [...text.slice(start, m.index!).matchAll(/\S+[ \t\u00A0]+/gu)];
    for (let w = words.length - 2; w >= 0; w--) {
      if (/\.[ \t\u00A0]+$/u.test(words[w][0])) {
        start += words[w].index! + words[w][0].length;
        break;
      }
    }
    if (start >= m.index!) continue;
    let end = m.index! + m[0].length;
    let components = 1;
    for (;;) {
      const sep = stickyAt(SEPARATOR_AT, text, end)!;
      const len = componentAt(text, ltext, end + sep[0].length);
      if (!len) break;
      end = end + sep[0].length + len;
      components++;
    }
    if (components >= 2) out.push({ start, end });
  }
  return out;
}

function labelled(text: string, ltext: string): Span[] {
  const out: Span[] = [];
  for (const m of ltext.matchAll(LABEL_RE)) {
    // "Web adresi:", "IP adresi:", "E-posta adresi:" are not postal addresses
    if (NOT_POSTAL.test(ltext.slice(Math.max(0, m.index! - 20), m.index! + m[0].length))) continue;
    const start = m.index! + m[0].length;
    let line = text.slice(start).split(/\r?\n/)[0].slice(0, 200);
    const stop = line.match(LINE_STOP);
    if (stop) line = line.slice(0, stop.index);
    line = line.replace(/[\s.,;:]+$/u, "");
    if (NOT_POSTAL_VALUE.test(line)) continue;
    if (/[\p{L}\p{N}]{2,}/u.test(line) && line.length >= 5) out.push({ start, end: start + line.length });
  }
  return out;
}

function merge(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out.at(-1);
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ ...s });
  }
  return out;
}

/** Address findings. Parts covered by other findings (a phone, an email, a date...) are cut out, so neither is lost. */
export function address(text: string, stronger: Finding[]): Finding[] {
  const ltext = lower(text); // Turkish lower-casing preserves length
  // Every finding keeps its own label inside an address, except names the rules guessed (in an address those
  // are usually street names). Names from the user's own list (priority 100) are kept and cut out too.
  const blockers = stronger.filter((f) => f.label !== "PERSON" || f.priority > ADDRESS_PRIORITY).sort((a, b) => a.start - b.start);
  const out: Finding[] = [];
  for (const span of merge([...chains(text, ltext), ...labelled(text, ltext)])) {
    let pieces: Span[] = [span];
    for (const b of blockers) {
      pieces = pieces.flatMap((p) =>
        b.end <= p.start || b.start >= p.end ? [p] : [{ start: p.start, end: b.start }, { start: b.end, end: p.end }],
      );
    }
    for (const p of pieces) {
      // trim separators left at the edges by a cut
      let { start, end } = p;
      while (start < end && /[\s,;:\-–\/]/u.test(text[start])) start++;
      while (end > start && /[\s,;:\-–\/]/u.test(text[end - 1])) end--;
      if (!/[\p{L}\p{N}]{3,}/u.test(text.slice(start, end))) continue;
      const normal = lower(text.slice(start, end)).replace(/\s+/g, " ");
      out.push({ start, end, label: "ADDRESS", normal, priority: ADDRESS_PRIORITY, confidence: "pattern" });
    }
  }
  return out;
}
