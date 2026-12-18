# kvkk-maske

[![test](../../actions/workflows/test.yml/badge.svg)](../../actions/workflows/test.yml)

> 🇹🇷 Türkçe özet için [aşağıya](#türkçe) bakın.

Masks personal data in Turkish text **locally**, before the text goes to an AI model.
It unmasks the model's reply locally too, and reports what it hid without showing any values.

```
Sayın Ahmet Yılmaz, ödeme TR33 0006 ... hesabına.   →   Sayın [PERSON_1], ödeme [IBAN_1] hesabına.
                                                       "1 name, 1 IBAN hidden."
```

This is masking, not encryption. The real values never reach the model. The mapping between placeholders and real values stays only on your machine, in the "vault".

No dependencies. On Node 24 and later the TypeScript files run directly.

## Usage

```ts
import { mask, unmask } from "kvkk-maske";

const s = mask(mail, {
  known: [{ value: "Acar Gıda Ltd.", label: "CUSTOMER" }], // your own customer/person list
  policy: { specialCategory: "block", address: true },      // block on health etc.; mask addresses (opt-in)
});
if (s.blocked) throw new Error(s.report.summary);

const reply = await model(s.text);         // the model only sees [PERSON_1], [IBAN_1]
const real = unmask(reply, s.vault).text;  // the real values come back, locally
console.log(s.report.summary);             // "2 names, 1 IBAN, 1 phone hidden."
```

Command line:

```
kvkk-maske mask --vault v.json [--known "Acar Gıda=CUSTOMER"] [--block] [--address] [--json] < mail.txt
kvkk-maske unmask --vault v.json < reply.txt
kvkk-maske report [--address] < mail.txt
```

`v.json` contains the real values as plain text. The file is written with `0600` permissions. For long-term use, store the vault encrypted (for example AES-256-GCM with a key kept in the OS keychain).

## What it catches

| Label | How | Note |
|---|---|---|
| `TCKN` | 11 digits + checksum | Masked even with a failing checksum if "TC/kimlik" comes right before it |
| `VKN` | 10 digits, only with a "VKN / vergi no / V.D." context | A bare 10-digit number is left alone |
| `IBAN` | TR IBAN (with or without spaces); foreign IBANs via mod-97 | |
| `CARD` | 13–19 digits + Luhn checksum | Separated from numbers glued next to it |
| `EMAIL`, `PHONE` | Pattern (+90, 0, area code in brackets) | 10 digits without a prefix only if 5xx or with a "tel/gsm" context |
| `PASSPORT`, `BIRTH_DATE` | Only with a context word | |
| `PLATE` | Turkish licence plate format rules | Units (TL, KG, KDV…) excluded |
| `PERSON` | Cue words (Sayın, Av., Dr., Bey, Hanım…) and a dictionary of common first names | See the limits below |
| `ADDRESS` | Chains of address parts (Mah./Cad./Sok./Bulvarı…, No:, D:, Kat:, postal code, district/province), or the line after "Adres:" | **Off by default**, turn on with `policy: { address: true }` |
| custom label | the `known` list | The most reliable way |

Placeholders look like `[PERSON_1] [EMAIL_1] [PHONE_1] [IBAN_1] [CARD_1] [TCKN_1] [VKN_1] [PASSPORT_1] [BIRTH_DATE_1] [PLATE_1] [ADDRESS_1] [TEXT_1]`. Custom labels from `known` are used as given.

More features:
- If part of a found name ("Yılmaz'ın") appears again on its own in the text, it is hidden too. The "names" count in the report counts different spellings, not people.
- The same value always gets the same placeholder. The same IBAN written with and without spaces lands on one placeholder.
- Placeholders are unmasked even if the model mangles them (`[person_1]`, `[PERSON 1]`, `[PERSON_1]'e`; Turkish letters in labels are folded, so `[musteri_1]` matches `[MÜŞTERİ_1]`).
- If the input already contains text like `[X_1]`, it goes into the vault as `TEXT` and does not get mixed up on unmask.
- 11-digit numbers whose checksum fails (order numbers, for example) are not masked; the report counts them as "left unverified".

## Limits (stated on purpose)

- **Name detection is "best effort".** A name that is not in the dictionary and has no cue word can slip through. This is not an NER model. Passing your customer and person list via `known` is the most robust way.
- **Addresses are opt-in and rule based.** With `policy: { address: true }`, an address is masked when it has at least two parts (for example "Gül Sok. No: 3") or follows "Adres:". A lone street mention ("Cumhuriyet Caddesi'ndeki şube") and free-form places ("Moda'da oturuyor") are left alone. A phone, email or date inside an address keeps its own placeholder.
- **Special-category data (KVKK art. 6) is flagged, not masked.** The report warns on health, religion, political opinion, union membership, criminal record, biometric/genetic and sex life keywords; with `specialCategory: "block"` the text is not sent.
- The report and the `matches` field contain no real values. The vault does contain the real values; do not send it out.

## Accuracy

Measured with `npm run bench` on a **synthetic** corpus: 3,000 generated documents (~517 KB), each a mix of sentences that contain personal data and sentences that must stay as they are (order and tracking numbers, amounts, dates, company and city names, street names in ordinary sentences, web and IP "adresi:" lines). Every value is generated; nothing comes from real mail.

- **Recall**: the share of true values masked completely, with no letter or digit left visible.
- **Precision**: the share of masked spans that really were personal data.

| Label | Recall | Precision | Where recall drops / where false alarms come from |
|---|---:|---:|---|
| `TCKN` | 100% | 99.3% | False alarms: about 1 in 100 random 11-digit order numbers passes the ID checksum. |
| `VKN` | 56% | 95.6% | 100% with a context word (VKN, vergi no, V.D.). A bare 10-digit number is left alone **by design**. False alarms: a context word in the previous sentence (50-character window). |
| `IBAN` | 100% | 100% | TR with and without spaces, and foreign IBANs. |
| `CARD` | 100% | 93.2% | False alarms: long tracking numbers pass the Luhn check about 10% of the time. |
| `EMAIL` | 100% | 100% | |
| `PHONE` | 80% | 95.1% | 100% for 0/+90 prefixes, (0212) and 5xx mobiles. A 10-digit landline with no prefix and no "tel" word is left alone **by design**, because it may be a tax number. False alarms: 10-digit invoice numbers that start with 5 look like mobile numbers. |
| `PASSPORT` | 53% | 100% | Only with a "pasaport/passport" word nearby: 100% with it, 0% without. |
| `BIRTH_DATE` | 32% | 100% | 100% after "Doğum tarihi / D.T. / Doğum". Missed: "1988 doğumlu", and months in words ("3 Mayıs 1988"). |
| `PLATE` | 97% | 100% | Missed: plates whose letter group looks like a unit (M, GR, CC, AD, X…). |
| `PERSON` | 83% | 99.7% | 100% after cue words (Sayın, Av., Dr.), in greetings, form fields and signatures, and for dictionary first names anywhere. **Missed:** a first name that is not in the dictionary in mid-sentence or before "Bey/Hanım" ("Toplantıya Ilgaz Kaya katıldı"). Use `known` for these. False alarms: a street name at the start of a sentence ("Cumhuriyet Caddesi'ndeki…") can be read as a name. |
| `ADDRESS` (opt-in) | 82% | 100% | 100% for chains of address parts and for "Adres:" lines, including two-line addresses. 0% for free-form addresses with no markers and no label. |

Turning `address` on leaves the recall of every other row unchanged (`PERSON` precision moves from 99.7% to 99.6%). Speed: about 3 MB of text per second on one core.

**Read these numbers with care.** The corpus was written alongside the rules, so it shows which formats the rules cover. It does not measure how they do on real mail. Real text has typos, odd spacing and names outside any list, so expect lower recall there. The misses listed above are the useful part: they show where a value can get through. The full breakdown by variant comes from `npm run bench`.

## Tests

`npm test`: runs on synthetic data only. TCKN, IBAN, VKN and card numbers are generated by algorithm. The tests cover leaks, round trips, false alarms, Turkish suffixes, mangled placeholders, ambiguous names and policy.

## License

MIT. See [LICENSE](LICENSE).

---

## Türkçe

**kvkk-maske**, Türkçe metindeki kişisel verileri metin bir yapay zekâ modeline gitmeden **yerelde** maskeler. Modelin cevabındaki yer tutucuları yine yerelde gerçek değerlere geri çevirir. Kaç veri gizlendiğini, değerleri göstermeden raporlar.

```
Sayın Ahmet Yılmaz, ödeme TR33 0006 ... hesabına.   →   Sayın [PERSON_1], ödeme [IBAN_1] hesabına.
```

- Bu şifreleme değil, maskelemedir. Gerçek değerler modele hiç gitmez. Yer tutucu ile gerçek değer eşlemesi ("vault") yalnızca sizin makinenizde kalır.
- Hiç bağımlılığı yok. Node 24+ üzerinde TypeScript dosyaları doğrudan çalışır.
- **Yakaladıkları:** TCKN (checksum ile), VKN (bağlam kelimesiyle), IBAN, kart numarası (Luhn), e-posta, telefon, pasaport ve doğum tarihi (bağlam kelimesiyle), plaka, kişi adı (hitap kelimeleri ve ad sözlüğü), kendi verdiğiniz `known` listesi. Adres isteğe bağlıdır: `policy: { address: true }`.
- **Bilinçli sınırlar:** İsim tespiti "best effort" çalışır, bir NER modeli değildir; en güvenilir yol müşteri ve kişi listenizi `known` ile vermektir. Adres maskeleme varsayılan olarak kapalıdır. Açıldığında en az iki adres parçası (Mah./Cad./Sok., No:, D:, posta kodu, ilçe/il) ya da "Adres:" satırı arar. Tek başına geçen bir cadde adını ve serbest yazılmış yerleri maskelemez. KVKK md. 6 kapsamındaki özel nitelikli veriler maskelenmez ama işaretlenir; `specialCategory: "block"` verirseniz metin hiç gönderilmez.
- Vault dosyası gerçek değerleri düz metin olarak içerir (`0600` izinle yazılır). Dışarı göndermeyin, uzun süreli kullanımda şifreli saklayın.

- **Başarım** (sentetik veriyle, `npm run bench`): TCKN, IBAN, kart ve e-postada yakalama %100. Bağlam kelimesi varken VKN, pasaport ve doğum tarihi de %100. Kişi adında genel oran %83: sözlükte olmayan bir isim cümle ortasında geçerse kaçar. Adreste (açıkken) %82: işaretsiz, serbest yazılmış adresler kaçar. Tablonun tamamı ve yanlış alarm kaynakları yukarıdaki "Accuracy" bölümünde. Bu rakamlar gerçek e-postalarda ölçülmedi, gerçek metinde daha düşük çıkması beklenir.

Kullanım örnekleri ve tüm ayrıntılar yukarıdaki İngilizce bölümde. Testler (`npm test`) yalnızca algoritmayla üretilmiş sentetik verilerle çalışır.

> Bu araç hukuki danışmanlık değildir. Bir ön işleme katmanıdır ve tek başına KVKK uyumu sağlamaz.
