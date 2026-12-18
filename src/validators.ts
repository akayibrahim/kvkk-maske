// Checksum algorithms. All of them operate on a string of digits only.

export const digits = (s: string): string => s.replace(/\D/g, "");

/** Turkish national ID (T.C. Kimlik No): 11 digits, first digit not 0, digits 10 and 11 are checksums. */
export function isValidTckn(s: string): boolean {
  if (!/^[1-9]\d{10}$/.test(s)) return false;
  const d = [...s].map(Number);
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  const c10 = (((odd * 7 - even) % 10) + 10) % 10;
  if (c10 !== d[9]) return false;
  const c11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return c11 === d[10];
}

/** Turkish tax ID (Vergi Kimlik No): 10 digits, last digit is the checksum. */
export function isValidVkn(s: string): boolean {
  if (!/^\d{10}$/.test(s)) return false;
  const d = [...s].map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const t = (d[i] + 9 - i) % 10;
    sum += t === 9 ? 9 : (t * 2 ** (9 - i)) % 9;
  }
  return (10 - (sum % 10)) % 10 === d[9];
}

/** IBAN mod-97 (ISO 13616). Expects upper-case input without spaces. */
export function isValidIban(s: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  if (s.startsWith("TR") && s.length !== 26) return false;
  const rearranged = s.slice(4) + s.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const v = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const c of v) remainder = (remainder * 10 + Number(c)) % 97;
  }
  return remainder === 1;
}

/** Luhn checksum for card numbers. */
export function isValidLuhn(s: string): boolean {
  if (!/^\d{13,19}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < s.length; i++) {
    let n = Number(s[s.length - 1 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}
