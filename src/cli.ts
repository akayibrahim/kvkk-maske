// kvkk-maske mask [--vault file.json] [--known "Acar Ltd=CUSTOMER"]... [--block] [--address] [--json] < text
// kvkk-maske unmask --vault file.json < model-reply
// kvkk-maske report < text           (report only, does not print the text)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { mask, unmask, Vault, type Known } from "./index.ts";

const args = process.argv.slice(2);
const command = args[0];
const flag = (name: string) => args.includes(name);
const values = (name: string) => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]] : []));
const vaultPath = values("--vault")[0];

const input = readFileSync(0, "utf8");

function openVault(): Vault {
  return vaultPath && existsSync(vaultPath) ? Vault.load(JSON.parse(readFileSync(vaultPath, "utf8"))) : new Vault();
}

if (command === "mask" || command === "report") {
  const known: Known[] = values("--known").map((k) => {
    const [value, label] = k.split("=");
    return { value, label };
  });
  const s = mask(input, { vault: openVault(), known, policy: { specialCategory: flag("--block") ? "block" : "warn", address: flag("--address") } });
  // The vault contains real values: written with permissions only its owner can read.
  if (vaultPath) writeFileSync(vaultPath, JSON.stringify(s.vault), { mode: 0o600 });
  if (flag("--json")) {
    process.stdout.write(JSON.stringify({ text: command === "report" ? undefined : s.text, report: s.report, blocked: s.blocked }, null, 2) + "\n");
  } else {
    if (command === "mask") process.stdout.write(s.text);
    process.stderr.write(`\n— ${s.report.summary}${s.blocked ? " BLOCKED: do not send it out." : ""}\n`);
  }
  process.exit(s.blocked ? 3 : 0);
} else if (command === "unmask") {
  if (!vaultPath) { console.error("unmask requires --vault"); process.exit(1); }
  const s = unmask(input, openVault());
  process.stdout.write(s.text);
  if (s.unknown.length) process.stderr.write(`\n— not found in the vault: ${s.unknown.join(", ")}\n`);
} else {
  console.error(`usage:
  kvkk-maske mask [--vault v.json] [--known "Acar Ltd=CUSTOMER"] [--block] [--address] [--json] < text
  kvkk-maske report [--address] [--json] < text
  kvkk-maske unmask --vault v.json < model-reply`);
  process.exit(1);
}
