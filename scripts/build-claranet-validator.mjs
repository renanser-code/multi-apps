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

// Keep workflow code from the operational HTML; remove local-only integrations and defaults.
replaceOne(/^async function loadCmdbData\(\) \{[\s\S]*?^\}\n\n/gm, "");
for (const name of ["REQUIRED_CC_EMAILS", "VISA_THIRD_WAVE_VM_NAMES", "DATABASE_VM_NAMES", "CRITICAL_VISA_VM_NAMES", "MONITORED_VM_ALERTS"]) {
  replaceOne(new RegExp(`^const ${name} = \\[\\s*[\\s\\S]*?\\];`, "gm"), `const ${name} = [];`);
}
replaceOne(/^function isAllowedGmudRecipient\(value\) \{[\s\S]*?^\}/gm,
  "function isAllowedGmudRecipient(value) { return Boolean(value.trim()); }");
for (const field of ["schedCc", "closureExecutor"]) {
  replaceOne(new RegExp(`(id="${field}" value=")[^"]*"`, "g"), '$1"');
}

replaceOne(/Integração CMDB ClaraHub \(API DataLake\)/g, "Inventário CMDB");
replaceOne(/(id="cmdbApiStatus")>Pronto para carregar base de dados\./g, '$1 role="status">Nenhum inventário importado.');
replaceOne(/<button class="orange" id="btnLoadCmdb" onclick="loadCmdbData\(\)">[^<]*<\/button>/g,
  '<button class="orange" type="button" onclick="document.getElementById(\'cmdbImport\').click()">Importar inventário CMDB (.json)</button>');
replaceOne(/^[ \t]*<label for="cmdbImport">[^<]*<\/label>\n/gm, "");
replaceOne(/<input type="file" id="cmdbImport" /g, '<input type="file" id="cmdbImport" hidden ');
replaceOne(/A listagem considera apenas as VMs com status Ligada no inventário\./g,
  "O JSON autorizado é lido no navegador. A API do CMDB está disponível na versão local.");

const allowedHosts = new Set([
  "api.msrc.microsoft.com", "learn.microsoft.com", "www.catalog.update.microsoft.com",
  "support.microsoft.com", "raw.githubusercontent.com", "renanser-code.github.io",
  "cdn.jsdelivr.net", "cdnjs.cloudflare.com", "claragpt.claranet.com"
]);
for (const [, host] of html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
  if (!allowedHosts.has(host.toLowerCase())) throw new Error(`Unreviewed publication host: ${host}`);
}
if (/getDataLake|corsproxy|(?:\b\d{1,3}\.){3}\d{1,3}\b|[\w.%+-]+@(?:br\.clara\.net|claranet\.com)|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[\w]{20,}/i.test(html)) {
  throw new Error("Publication stopped: review private data or credentials in the HTML.");
}

if (flag === "--check") {
  const existing = (await readFile(target, "utf8")).replace(/\r\n/g, "\n");
  if (existing !== html) throw new Error("Published HTML differs from the sanitized local source.");
  console.log("Public HTML matches the sanitized local source.");
} else {
  await writeFile(target, html, "utf8");
}
