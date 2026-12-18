// Vault: placeholder ↔ real value mapping. Kept on the local side only, never sent to the model.
// In-memory by default. An application that wants persistence encrypts and stores the toJSON() output itself.

export type VaultData = {
  version: 1;
  counters: Record<string, number>;
  keys: Record<string, string>; // "LABEL|normal" → placeholder
  values: Record<string, string>; // folded placeholder → first original seen
};

/** Folds a label for comparison: KİŞİ, Kişi, KISI, kisi → KISI. "E-MAIL" → "EMAIL". */
export function foldLabel(label: string): string {
  return label
    .toLocaleUpperCase("tr")
    .replace(/İ/g, "I").replace(/Ş/g, "S").replace(/Ğ/g, "G")
    .replace(/Ü/g, "U").replace(/Ö/g, "O").replace(/Ç/g, "C")
    .replace(/[^A-Z]/g, "");
}

const fold = (label: string, no: number) => `${foldLabel(label)}#${no}`;

export class Vault {
  #counters = new Map<string, number>();
  #keys = new Map<string, string>();
  #values = new Map<string, string>();

  /** Always returns the same placeholder for the same (label, normal). */
  placeholder(label: string, normal: string, original: string): string {
    const key = `${label}|${normal}`;
    const existing = this.#keys.get(key);
    if (existing) return existing;
    const no = (this.#counters.get(label) ?? 0) + 1;
    this.#counters.set(label, no);
    const ph = `[${label}_${no}]`;
    this.#keys.set(key, ph);
    this.#values.set(fold(label, no), original);
    return ph;
  }

  /** The real value behind a placeholder; found even if the label's spelling changed. */
  resolve(label: string, no: number): string | undefined {
    return this.#values.get(fold(label, no));
  }

  get size(): number {
    return this.#values.size;
  }

  toJSON(): VaultData {
    return {
      version: 1,
      counters: Object.fromEntries(this.#counters),
      keys: Object.fromEntries(this.#keys),
      values: Object.fromEntries(this.#values),
    };
  }

  static load(v: VaultData): Vault {
    if (v.version !== 1) throw new Error(`unknown vault version: ${v.version}`);
    const k = new Vault();
    for (const [a, b] of Object.entries(v.counters)) k.#counters.set(a, b);
    for (const [a, b] of Object.entries(v.keys)) k.#keys.set(a, b);
    for (const [a, b] of Object.entries(v.values)) k.#values.set(a, b);
    return k;
  }
}
