// npm run bench: masks the synthetic corpus and prints recall and precision per label and per variant.
// Recall: share of true values masked completely (no letter or digit left visible), under any label.
// Precision: share of masked spans that overlap a true value. Spans on the "must stay as it is" sentences are false alarms.
import { mask } from "../src/index.ts";
import { corpus, type Doc } from "./corpus.ts";

const DOCS = Number(process.argv[2] ?? 3000);
const docs = corpus(DOCS);

type Count = { n: number; hit: number };
function evaluate(docs: Doc[], address: boolean) {
  const recall = new Map<string, Count>();
  const variant = new Map<string, Count>();
  const precision = new Map<string, Count>();
  const examplesFp = new Map<string, string[]>();
  let ms = 0;
  for (const d of docs) {
    const t0 = performance.now();
    const s = mask(d.text, { policy: { address } });
    ms += performance.now() - t0;
    const covered = new Uint8Array(d.text.length);
    for (const m of s.matches) covered.fill(1, m.start, m.end);
    for (const t of d.truth) {
      // punctuation and spaces may stay visible ("([PHONE_1]"); every letter and digit must be masked
      const ok = covered.subarray(t.start, t.end).every((c, i) => c === 1 || !/[\p{L}\p{N}]/u.test(d.text[t.start + i]));
      for (const [map, key] of [[recall, t.label], [variant, `${t.label}\t${t.variant}`]] as const) {
        const c = map.get(key) ?? { n: 0, hit: 0 };
        c.n++;
        if (ok) c.hit++;
        map.set(key, c);
      }
    }
    for (const m of s.matches) {
      if (m.label === "TEXT") continue;
      const tp = d.truth.some((t) => m.start < t.end && t.start < m.end);
      const c = precision.get(m.label) ?? { n: 0, hit: 0 };
      c.n++;
      if (tp) c.hit++;
      else {
        const ex = examplesFp.get(m.label) ?? [];
        if (ex.length < 3) ex.push(JSON.stringify(d.text.slice(Math.max(0, m.start - 20), m.end + 10)));
        examplesFp.set(m.label, ex);
      }
      precision.set(m.label, c);
    }
  }
  return { recall, variant, precision, examplesFp, ms };
}

const pct = (c?: Count) => (c && c.n ? `${((100 * c.hit) / c.n).toFixed(1)}%` : "–");
const ORDER = ["TCKN", "VKN", "IBAN", "CARD", "EMAIL", "PHONE", "PASSPORT", "BIRTH_DATE", "PLATE", "PERSON", "ADDRESS"];

const off = evaluate(docs, false);
const on = evaluate(docs, true);
const chars = docs.reduce((a, d) => a + d.text.length, 0);
console.log(`${DOCS} synthetic documents, ${chars} characters. ADDRESS row with policy.address on, the rest with defaults.\n`);
console.log("| Label | Recall | Precision | True values |\n|---|---:|---:|---:|");
for (const l of ORDER) {
  const r = l === "ADDRESS" ? on : off;
  console.log(`| \`${l}\` | ${pct(r.recall.get(l))} | ${pct(r.precision.get(l))} | ${r.recall.get(l)?.n ?? 0} |`);
}
console.log("\n| Label | Variant | Recall |\n|---|---|---:|");
for (const l of ORDER) {
  const r = l === "ADDRESS" ? on : off;
  for (const [k, c] of [...r.variant].filter(([k]) => k.startsWith(l + "\t")).sort()) {
    console.log(`| \`${l}\` | ${k.split("\t")[1]} | ${pct(c)} |`);
  }
}
console.log("\nFalse-alarm examples (defaults):");
for (const [l, ex] of off.examplesFp) console.log(`  ${l} (${off.precision.get(l)!.n - off.precision.get(l)!.hit}): ${ex.join("  ")}`);
console.log("False-alarm examples (address on):");
for (const [l, ex] of on.examplesFp) if (l === "ADDRESS") console.log(`  ${l} (${on.precision.get(l)!.n - on.precision.get(l)!.hit}): ${ex.join("  ")}`);
const othersChanged = ORDER.filter((l) => l !== "ADDRESS" && (pct(off.recall.get(l)) !== pct(on.recall.get(l)) || pct(off.precision.get(l)) !== pct(on.precision.get(l))));
console.log(`\nLabels whose numbers change when address is on: ${othersChanged.map((l) => `${l} (recall ${pct(off.recall.get(l))} → ${pct(on.recall.get(l))}, precision ${pct(off.precision.get(l))} → ${pct(on.precision.get(l))})`).join(", ") || "none"}`);
console.log(`Speed: ${(chars / 1024 / (off.ms / 1000)).toFixed(0)} KiB/s (defaults), ${(chars / 1024 / (on.ms / 1000)).toFixed(0)} KiB/s (address on).`);
