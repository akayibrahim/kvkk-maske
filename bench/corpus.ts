// Synthetic benchmark corpus. Every value is generated: ID, tax, IBAN and card numbers by algorithm,
// names and addresses from small pools. Deterministic (seeded), so results are reproducible.
// It measures how well the rules cover the formats below, not how they do on real mail.
import { isValidLuhn, isValidVkn, isValidIban } from "../src/index.ts";
import { FIRST_NAME_SET } from "../src/names.ts";

export type Truth = { label: string; variant: string; start: number; end: number };
export type Doc = { text: string; truth: Truth[] };
type Seg = string | { label: string; variant: string; value: string };
type Template = { label: string; variant: string; make: () => Seg[] };

let seed = 42;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
const digitsN = (n: number) => Array.from({ length: n }, () => int(0, 9)).join("");
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

// --- generated identifiers ---
function tckn(): string {
  const d = [int(1, 9), ...Array.from({ length: 8 }, () => int(0, 9))];
  const c10 = ((((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10) + 10) % 10;
  const c11 = (d.reduce((a, b) => a + b, 0) + c10) % 10;
  return d.join("") + c10 + c11;
}
function vkn(): string {
  for (;;) {
    const first9 = digitsN(9);
    for (let s = 0; s < 10; s++) if (isValidVkn(first9 + s)) return first9 + s;
  }
}
function iban(country: string, bbanLength: number): string {
  const bban = country === "TR" ? pad(int(1, 999), 5) + "0" + digitsN(16) : digitsN(bbanLength);
  const num = (bban + country + "00").replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let k = 0;
  for (const c of num) k = (k * 10 + Number(c)) % 97;
  const out = country + pad(98 - k) + bban;
  if (!isValidIban(out)) throw new Error("iban");
  return out;
}
function luhn(prefix: string, length: number): string {
  const body = prefix + digitsN(length - prefix.length - 1);
  for (let s = 0; s < 10; s++) if (isValidLuhn(body + s)) return body + s;
  throw new Error("luhn");
}
const group = (s: string, sizes: number[], sep: string) => {
  const out: string[] = [];
  let i = 0;
  for (const n of sizes) out.push(s.slice(i, (i += n)));
  return out.filter(Boolean).join(sep);
};
const spaced4 = (s: string) => s.replace(/(.{4})/g, "$1 ").trim();

// --- pools ---
const DICT_FIRST = ["Ahmet", "Mehmet", "Ayşe", "Fatma", "Elif", "Zeynep", "Murat", "Emre", "Burak", "Selin", "Hakan", "Merve", "Gökhan", "Ebru", "Kerem", "Pınar", "Oğuz", "Gizem", "Serkan", "Tuğba"];
const OTHER_FIRST = ["Ilgaz", "Bora", "Tuna", "Çağan", "Aras", "Poyraz", "Yağız", "Alaz", "Lara", "Nil", "Toprak", "Rüzgar", "Ekin", "Kuzey", "Doğa", "Masal", "Işıl", "Arın", "Bilge", "Ozan"]
  .filter((n) => !FIRST_NAME_SET.has(n.toLocaleLowerCase("tr")));
const SURNAMES = ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldız", "Öztürk", "Aydın", "Özdemir", "Arslan", "Doğan", "Kılıç", "Çetin", "Koç", "Kurt", "Özkan", "Şimşek", "Polat", "Tekin", "Aksoy", "Karaca", "Uysal", "Güneş", "Bulut"];
const DOMAINS = ["ornek.com", "firma.com.tr", "posta.net", "sirket.org", "mail.com"];
const ascii = (s: string) => s.toLocaleLowerCase("tr").replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u");
const MAH = ["Atatürk", "Cumhuriyet", "Fatih", "Bahçelievler", "Kızılay", "Caferağa", "Göztepe", "Esentepe", "19 Mayıs", "Barbaros"];
const STREETS = ["Gül", "Lale", "Papatya", "İnönü", "Bağdat", "Halaskargazi", "Gazi", "Mimar Sinan", "Kazım Karabekir", "Menekşe"];
const PLACES = [["Kadıköy", "İstanbul"], ["Çankaya", "Ankara"], ["Konak", "İzmir"], ["Nilüfer", "Bursa"], ["Muratpaşa", "Antalya"], ["Odunpazarı", "Eskişehir"], ["Atakum", "Samsun"], ["Ataşehir", "İstanbul"]];
const LETTERS = "ABCDEFGHJKLMNPRSTUVYZ";
const letters = (n: number) => Array.from({ length: n }, () => pick([...LETTERS])).join("");

const v = (label: string, variant: string, value: string) => ({ label, variant, value });
const first = (inDict: boolean) => pick(inDict ? DICT_FIRST : OTHER_FIRST);

// --- templates: one per (label, variant) ---
const T: Template[] = [];
const add = (label: string, variant: string, make: () => Seg[]) => T.push({ label, variant, make });

add("TCKN", "with context", () => ["T.C. Kimlik No: ", v("TCKN", "with context", tckn()), "."]);
add("TCKN", "bare", () => ["Başvuru sahibi ", v("TCKN", "bare", tckn()), " numarasıyla kayıtlı."]);
add("TCKN", "typo + context", () => {
  const t = tckn();
  return ["TC ", v("TCKN", "typo + context", t.slice(0, 10) + ((Number(t[10]) + 1) % 10)), " ile giriş yapıldı."];
});
add("VKN", "with context", () => [pick(["VKN: ", "Vergi No: ", "Kadıköy V.D. "]), v("VKN", "with context", vkn()), "."]);
add("VKN", "bare (by design)", () => ["Firma ", v("VKN", "bare (by design)", vkn()), " numarasıyla kayıtlı."]);
add("IBAN", "TR, spaced", () => ["Ödeme ", v("IBAN", "TR, spaced", spaced4(iban("TR", 0))), " hesabına."]);
add("IBAN", "TR, unspaced", () => ["IBAN: ", v("IBAN", "TR, unspaced", iban("TR", 0)), "."]);
add("IBAN", "foreign", () => ["Hesap ", v("IBAN", "foreign", pick([() => iban("DE", 18), () => iban("FR", 23), () => iban("NL", 14)])()), " olarak güncellendi."]);
add("CARD", "16 digits", () => {
  const c = luhn(pick(["4", "5", "9792"]), 16);
  return ["Kart: ", v("CARD", "16 digits", group(c, [4, 4, 4, 4], pick([" ", "-", ""]))), "."];
});
add("CARD", "15 digits (Amex)", () => ["Kart ", v("CARD", "15 digits (Amex)", group(luhn("37", 15), [4, 6, 5], " ")), " ile ödendi."]);
add("EMAIL", "plain", () => {
  const e = `${ascii(pick(DICT_FIRST))}.${ascii(pick(SURNAMES))}${pick(["", String(int(1, 99))])}@${pick(DOMAINS)}`;
  return ["İletişim: ", v("EMAIL", "plain", rnd() < 0.2 ? e.toUpperCase() : e), "."];
});
add("PHONE", "0 5xx", () => ["Cep: ", v("PHONE", "0 5xx", `05${int(30, 59)} ${int(100, 999)} ${pad(int(0, 99))} ${pad(int(0, 99))}`), "."]);
add("PHONE", "+90", () => ["Bize ", v("PHONE", "+90", `+90 5${int(30, 59)} ${int(100, 999)} ${pad(int(0, 99))} ${pad(int(0, 99))}`), " numarasından ulaşın."]);
add("PHONE", "landline (0212)", () => ["Tel: ", v("PHONE", "landline (0212)", `(0${pick(["212", "216", "312", "232"])}) ${int(200, 999)} ${pad(int(0, 99))} ${pad(int(0, 99))}`), "."]);
add("PHONE", "5xx unformatted", () => ["Numarası ", v("PHONE", "5xx unformatted", `5${int(30, 59)}${int(100, 999)}${pad(int(0, 99))}${pad(int(0, 99))}`), " olarak kayıtlı."]);
add("PHONE", "landline, no prefix or context (by design)", () => ["Şube ", v("PHONE", "landline, no prefix or context (by design)", `${pick(["212", "216", "312"])} ${int(200, 999)} ${pad(int(0, 99))} ${pad(int(0, 99))}`), " üzerinden hizmet veriyor."]);
add("PASSPORT", "with context", () => ["Pasaport No: ", v("PASSPORT", "with context", pick(["U", "S", "Z"]) + digitsN(8)), "."]);
add("PASSPORT", "bare (by design)", () => ["Belge ", v("PASSPORT", "bare (by design)", "U" + digitsN(8)), " teslim edildi."]);
const date = (sep: string) => `${pad(int(1, 28))}${sep}${pad(int(1, 12))}${sep}${int(1950, 2005)}`;
add("BIRTH_DATE", "with context", () => [pick(["Doğum tarihi: ", "D.T. ", "Doğum: "]), v("BIRTH_DATE", "with context", date(pick([".", "/", "-"]))), "."]);
add("BIRTH_DATE", "'… doğumlu'", () => [v("BIRTH_DATE", "'… doğumlu'", date(".")), " doğumlu başvuru sahibi."]);
add("BIRTH_DATE", "month in words", () => ["Doğum tarihi: ", v("BIRTH_DATE", "month in words", `${int(1, 28)} ${pick(["Ocak", "Mayıs", "Ekim"])} ${int(1950, 2005)}`), "."]);
add("PLATE", "standard", () => {
  const il = pad(int(1, 81));
  const p = pick([`${il} ${letters(1)} ${int(1000, 99999)}`, `${il} ${letters(2)} ${int(100, 9999)}`, `${il} ${letters(3)} ${int(10, 999)}`]);
  return ["Araç ", v("PLATE", "standard", rnd() < 0.2 ? p.replace(/ /g, "") : p), " plakalı."];
});

for (const inDict of [true, false]) {
  const d = inDict ? "dictionary first name" : "first name not in dictionary";
  const P = (ctx: string) => `${ctx}, ${d}`;
  add("PERSON", P("Sayın / Av. / Dr."), () => [pick(["Sayın ", "Av. ", "Dr. "]), v("PERSON", P("Sayın / Av. / Dr."), `${first(inDict)} ${pick(SURNAMES)}`), ","]);
  add("PERSON", P("… Bey / Hanım"), () => [v("PERSON", P("… Bey / Hanım"), `${first(inDict)} ${pick(SURNAMES)}`), pick([" Bey", " Hanım"]), " aradı."]);
  add("PERSON", P("greeting"), () => [pick(["Merhaba ", "Selam "]), v("PERSON", P("greeting"), first(inDict)), ", yarın görüşelim."]);
  add("PERSON", P("form field"), () => [pick(["Ad Soyad: ", "Müşteri Adı: ", "Gönderen: "]), v("PERSON", P("form field"), `${first(inDict)} ${pick(SURNAMES)}`), "\n"]);
  add("PERSON", P("signature"), () => [pick(["Saygılarımla,\n", "Teşekkürler,\n"]), v("PERSON", P("signature"), `${first(inDict)} ${pick(SURNAMES)}`), "\n"]);
  add("PERSON", P("mid-sentence, no cue"), () => ["Toplantıya ", v("PERSON", P("mid-sentence, no cue"), `${first(inDict)} ${pick(SURNAMES)}`), " da katıldı."]);
}

const place = () => pick(PLACES);
add("ADDRESS", "full (Mah. Cad. No D postal district/province)", () => {
  const [d, p] = place();
  return ["Teslimat: ", v("ADDRESS", "full (Mah. Cad. No D postal district/province)", `${pick(MAH)} Mah. ${pick(STREETS)} Cad. No: ${int(1, 200)} D: ${int(1, 30)} ${pad(int(1, 81))}${digitsN(3)} ${d}/${p}`), " adresine."];
});
add("ADDRESS", "Mahallesi … Sokak No x/y DISTRICT/PROVINCE", () => {
  const [d, p] = place();
  return [v("ADDRESS", "Mahallesi … Sokak No x/y DISTRICT/PROVINCE", `${pick(MAH)} Mahallesi ${int(1, 2000)}. Sokak No ${int(1, 99)}/${int(1, 20)} ${d}/${p.toLocaleUpperCase("tr")}`), " adresinde oturuyor."];
});
add("ADDRESS", "Caddesi No district province", () => {
  const [d, p] = place();
  return ["Mağaza ", v("ADDRESS", "Caddesi No district province", `${pick(STREETS)} Caddesi No:${int(1, 300)} ${d} ${p}`), " adresinde."];
});
add("ADDRESS", "two lines", () => {
  const [d, p] = place();
  return [v("ADDRESS", "two lines", `${pick(MAH)} Mah. ${pick(STREETS)} Sok.\nNo: ${int(1, 99)} ${d}/${p}`), "\n"];
});
add("ADDRESS", "'Adres:' line, few markers", () => {
  const [d] = place();
  return ["Adres: ", v("ADDRESS", "'Adres:' line, few markers", `${pick(STREETS)} Sok. ${pick(["Gül", "Deniz", "Yeşil"])} Apt. ${int(1, 99)}/${int(1, 20)} ${d}`), "\n"];
});
add("ADDRESS", "no markers, no label", () => {
  const [d] = place();
  return ["Ev: ", v("ADDRESS", "no markers, no label", `${pick(MAH)} ${int(1, 99)}/${int(1, 20)}, ${d}`), " civarı."];
});

// --- text that must stay as it is ---
const NEGATIVE: (() => string)[] = [
  () => `Sipariş no ${int(1, 9)}${digitsN(10)} hazırlanıyor.`,
  () => `Kargo takip numarası ${int(1, 9)}${digitsN(int(11, 19))}.`,
  () => `Fatura numarası ${int(1, 9)}${digitsN(9)} olarak kesildi.`,
  () => `Tutar ${int(1, 99)}.${int(100, 999)},${pad(int(0, 99))} TL, KDV %20.`,
  () => `Toplantı ${pad(int(1, 28))}.${pad(int(1, 12))}.2026 saat ${pad(int(8, 18))}:${pick(["00", "30"])} için ayarlandı.`,
  () => `Depoda ${int(2, 500)} adet ve ${int(2, 90)} KG ürün var.`,
  () => `Ürün kodu ${letters(2)}${digitsN(int(4, 8))} stokta.`,
  () => pick(["Akbank şubesinden bilgi geldi.", "Türk Telekom faturası ödendi.", "Garanti BBVA kampanyası başladı.", "Trendyol siparişi yolda."]),
  () => pick(["İstanbul ofisimizde toplantı var.", "Ankara'daki şubemiz kapalı.", "İzmir'e yarın gidiyorum."]),
  () => pick(["Cumhuriyet Caddesi'ndeki şubemize bekleriz.", "Bağdat Caddesi trafiği yoğun.", "Web sitesi güncellendi."]),
  () => pick([`Web adresi: www.${pick(DOMAINS)}`, `IP adresi: 10.${int(0, 255)}.${int(0, 255)}.${int(1, 254)}`, "E-posta adresi: aşağıdaki formdan güncelleyin.", "Sunucu adresi: api.ornek.com"]) + "\n",
  () => pick(["Deniz kenarında yürüdük.", "Umut verici sonuçlar aldık.", "Bahar kampanyası başladı.", "Pazartesi günü görüşelim."]),
  () => pick(["Lütfen ekteki dosyayı inceleyin.", "Yeni Yıl indirimleri yarın bitiyor.", "Mart ayı raporu hazır."]),
  () => `Sürüm v${int(1, 9)}.${int(0, 20)}.${int(0, 9)} yayında, kayıt ${2026}-${pad(int(1, 12))}-${pad(int(1, 28))}.`,
];

export function corpus(docs: number, perDoc = 5, positiveShare = 0.6): Doc[] {
  seed = 42;
  const out: Doc[] = [];
  for (let i = 0; i < docs; i++) {
    let text = "";
    const truth: Truth[] = [];
    for (let k = 0; k < perDoc; k++) {
      if (k) text += pick([" ", " ", "\n"]);
      if (rnd() < positiveShare) {
        for (const s of pick(T).make()) {
          if (typeof s === "string") text += s;
          else {
            truth.push({ label: s.label, variant: s.variant, start: text.length, end: text.length + s.value.length });
            text += s.value;
          }
        }
      } else text += pick(NEGATIVE)();
    }
    out.push({ text, truth });
  }
  return out;
}
