import { readFile, writeFile } from "node:fs/promises";

const [source, flag] = process.argv.slice(2);
if (!source || (flag && flag !== "--check")) {
  throw new Error("Usage: node scripts/build-claranet-validator.mjs <local HTML> [--check]");
}
const target = new URL("../claranet_validador_evidencias_gmud_piloto_pd.html", import.meta.url);
let html = (await readFile(source, "utf8")).replace(/\r\n/g, "\n");

function replaceOne(pattern, replacement) {
  const matches = [...html.matchAll(pattern)];
  if (matches.length !== 1) throw new Error(`Expected one publication marker: ${pattern}`);
  html = html.replace(pattern, replacement);
}

// Keep the shared CMDB integration, but strip internal recipients and named VM lists.
for (const name of ["REQUIRED_CC_EMAILS", "VISA_THIRD_WAVE_VM_NAMES", "DATABASE_VM_NAMES", "CRITICAL_VISA_VM_NAMES", "MONITORED_VM_ALERTS"]) {
  replaceOne(new RegExp(`^const ${name} = \\[\\s*[\\s\\S]*?\\];`, "gm"), `const ${name} = [];`);
}
// Preserve exclusions without embedding literal recipient addresses in public HTML.
function recipientKey(address) {
  let key = 14695981039346656037n;
  for (const ch of address) key = BigInt.asUintN(64, (key ^ BigInt(ch.codePointAt(0))) * 1099511628211n);
  return key.toString(16);
}
replaceOne(/^function isAllowedGmudRecipient\(value\) \{[\s\S]*?^\}/gm, source => {
  const rule = source.replace(/address !== "([^"]+@[^"]+)"/g,
    (_, email) => 'recipientKey(address) !== "' + recipientKey(email) + '"');
  if (rule === source || rule.includes("@")) throw new Error("Unexpected recipient exclusion format");
  return recipientKey.toString() + "\n" + rule;
});
for (const field of ["schedCc", "closureExecutor"]) {
  replaceOne(new RegExp(`(id="${field}" value=")[^"]*"`, "g"), '$1"');
}

const generator = await readFile(new URL("../gerador_tanium_hostnames_ips_v3.html", import.meta.url), "utf8");
const existingCmdb = generator.match(/const directUrl\s*=\s*"(https:\/\/clarahub\.claranet\.com\.br\/cmdb-servers-api\/api\/getDataLake)"/)?.[1];
const validatorCmdb = html.match(/const directUrl\s*=\s*"([^"]+)"/)?.[1];
if (!existingCmdb || validatorCmdb !== existingCmdb) {
  throw new Error("CMDB URL must match the credential-free endpoint already published by the generator.");
}
const allowedHosts = new Set([
  "api.msrc.microsoft.com", "learn.microsoft.com", "www.catalog.update.microsoft.com",
  "support.microsoft.com", "raw.githubusercontent.com", "renanser-code.github.io",
  "cdn.jsdelivr.net", "cdnjs.cloudflare.com", "claragpt.claranet.com", "clarahub.claranet.com.br"
]);
for (const [url, host] of html.matchAll(/https?:\/\/([a-z0-9.-]+)[^\s"'`<>]*/gi)) {
  if (!allowedHosts.has(host.toLowerCase())) throw new Error(`Unreviewed publication host: ${host}`);
  if (host.toLowerCase() === "clarahub.claranet.com.br" && url !== existingCmdb) {
    throw new Error("Unexpected ClaraHub URL in published HTML.");
  }
}
if (/corsproxy|(?:\b\d{1,3}\.){3}\d{1,3}\b|[\w.%+-]+@(?:br\.clara\.net|claranet\.com)|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[\w]{20,}/i.test(html)) {
  throw new Error("Publication stopped: review private data or credentials in the HTML.");
}

if (flag === "--check") {
  const existing = (await readFile(target, "utf8")).replace(/\r\n/g, "\n");
  if (existing !== html) throw new Error("Published HTML differs from the sanitized local source.");
  console.log("Public HTML matches the sanitized local source.");
} else {
  await writeFile(target, html, "utf8");
}
