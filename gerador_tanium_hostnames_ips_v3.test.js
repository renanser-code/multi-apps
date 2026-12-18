const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const htmlPath = path.join(__dirname, "gerador_tanium_hostnames_ips_v3.html");
const html = fs.readFileSync(htmlPath, "utf8");
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);

assert(scriptMatch, "HTML deve conter um bloco <script> principal.");

const elements = new Map();
const getElement = (id) => {
  if (!elements.has(id)) {
    elements.set(id, {
      id,
      value: "",
      checked: false,
      innerHTML: "",
      innerText: "",
      textContent: "",
      style: {},
      classList: { add() {}, remove() {} },
      addEventListener() {},
      select() {},
      setSelectionRange() {},
      appendChild() {},
      removeChild() {},
    });
  }
  return elements.get(id);
};

const sandbox = {
  console,
  setTimeout() {},
  Blob: function Blob() {},
  URL: { createObjectURL() { return "blob:test"; }, revokeObjectURL() {} },
  navigator: { clipboard: { writeText() { return Promise.resolve(); }, write() { return Promise.resolve(); } } },
  window: {
    ClipboardItem: function ClipboardItem() {},
    getSelection() { return { removeAllRanges() {}, addRange() {} }; },
    open() {
      return {
        document: { open() {}, write() {}, close() {} },
        focus() {},
        print() {},
      };
    },
  },
  document: {
    getElementById: getElement,
    querySelectorAll() { return []; },
    createElement(tag) {
      const el = getElement(`created-${tag}-${elements.size}`);
      el.click = () => {};
      return el;
    },
    createRange() { return { selectNodeContents() {} }; },
    execCommand() { return true; },
    body: { appendChild() {}, removeChild() {} },
  },
};

let script = scriptMatch[1];
script = script.replace(/generate\(\);\s*(?:generateClosure\(\);\s*)?updateScriptPreview\(\);\s*initializeKbSynchronization\(\);/, "");

vm.createContext(sandbox);
vm.runInContext(`${script}\nthis.__buildKbCatalogFromMsrc = buildKbCatalogFromMsrc;\nthis.__suggestKBs = suggestKBs;\nthis.__generate = generate;\nthis.__processInput = processInput;\nthis.__findHostname = findHostname;\nthis.__copyKbName = typeof copyKbName === "function" ? copyKbName : undefined;\nthis.__setKbCatalog = (catalog) => { KB_CATALOG = catalog; };\nthis.__generateClosure = typeof generateClosure === "function" ? generateClosure : undefined;\nthis.__buildClosureReportHtml = typeof buildClosureReportHtml === "function" ? buildClosureReportHtml : undefined;\nthis.__inferClosureStatusFromEvidenceText = typeof inferClosureStatusFromEvidenceText === "function" ? inferClosureStatusFromEvidenceText : undefined;\nthis.__analyzeClosureEvidenceStatus = typeof analyzeClosureEvidenceStatus === "function" ? analyzeClosureEvidenceStatus : undefined;\nthis.__enrichEvidenceTextWithFuzzyServerAliases = typeof enrichEvidenceTextWithFuzzyServerAliases === "function" ? enrichEvidenceTextWithFuzzyServerAliases : undefined;\nthis.__reconcileClosureInferenceWithScope = typeof reconcileClosureInferenceWithScope === "function" ? reconcileClosureInferenceWithScope : undefined;\nthis.__setClosureEvidenceFiles = (files) => { closureEvidenceFiles = files; };`, sandbox);

// Keep automatic-mode regressions; the browser suite covers the active hold.
assert.strictEqual(typeof sandbox.__buildKbCatalogFromMsrc, "function");
assert.strictEqual(typeof sandbox.__suggestKBs, "function");
assert.strictEqual(typeof sandbox.__generate, "function");
assert.strictEqual(typeof sandbox.__processInput, "function");
assert.strictEqual(typeof sandbox.__findHostname, "function");
assert.strictEqual(typeof sandbox.__copyKbName, "function");
assert.strictEqual(typeof sandbox.__generateClosure, "function");
assert.strictEqual(typeof sandbox.__buildClosureReportHtml, "function");
assert.strictEqual(typeof sandbox.__inferClosureStatusFromEvidenceText, "function");
assert.strictEqual(typeof sandbox.__analyzeClosureEvidenceStatus, "function");
assert.strictEqual(typeof sandbox.__enrichEvidenceTextWithFuzzyServerAliases, "function");
assert.strictEqual(typeof sandbox.__reconcileClosureInferenceWithScope, "function");
assert.strictEqual(typeof vm.runInContext("renderServerKbLookup", sandbox), "function");
assert.strictEqual(typeof vm.runInContext("selectServerKbVersion", sandbox), "function");
assert(html.includes('id="serverKbLookupInput"'), "consulta rapida deve ter campo para a versao do Windows Server");
assert(html.includes('id="serverKbLookupResult"'), "consulta rapida deve ter area para os KBs encontrados");
assert(html.includes('onclick="selectServerKbVersion(\'2016\')"'), "consulta rapida deve oferecer atalhos por versao");
assert(html.includes('class="operations-bar"'), "gerador deve exibir barra de resumo operacional");
assert(html.includes('id="gmudReviewPanel"'), "gerador deve exibir painel de revisao automatica");
assert(html.includes('href="#section-closure"'), "barra deve permitir navegar diretamente ao encerramento");
assert.strictEqual(typeof vm.runInContext("buildGmudReview", sandbox), "function");
assert.strictEqual(typeof vm.runInContext("updateOperationalOverview", sandbox), "function");
assert.strictEqual(typeof vm.runInContext("buildScopeTableRows", sandbox), "function");
assert.strictEqual(typeof vm.runInContext("setScopeTableFilter", sandbox), "function");
assert(html.includes('id="scopeTableBody"'), "gerador deve exibir tabela estruturada do escopo");
assert(html.includes("Copiar lista filtrada"), "tabela deve permitir copiar apenas os itens filtrados");
assert(html.includes("copyText('windowsHostnameRegex')"), "acao principal deve copiar hostnames Windows");
assert(html.includes("copyText('windowsIpRegex')"), "acao principal deve copiar IPs Windows");
assert(html.includes("copyText('linuxHostnameRegex')"), "acao principal deve copiar hostnames Linux");
assert(html.includes("copyText('linuxIpRegex')"), "acao principal deve copiar IPs Linux");
assert(html.indexOf("Copiar hostnames Windows") < html.indexOf("Copiar só hostnames"), "botoes por SO devem aparecer junto dos botoes principais");
assert(html.indexOf('id="windowsHostnameRegex"') < html.indexOf('id="emailText"'), "resultados Windows/Linux devem aparecer antes do texto de e-mail");
assert(!html.includes('id="combinedRegex"'), "nao deve existir campo misturando hostnames e IPs");
assert(!html.includes("function makeCombined"), "nao deve existir geracao combinada de hostnames e IPs");
assert(html.includes(".container { width:100%; max-width:none;"), "layout deve ocupar toda a largura disponivel");
assert(html.includes('class="workflow-grid"'), "parser e agendador devem usar grade compacta");
assert(html.includes('class="communication-grid"'), "e-mails de inicio e encerramento devem usar grade compacta");
assert(html.includes('class="communication-left"'), "resultados finais devem ocupar o espaco abaixo do e-mail inicial");
assert(html.includes(".communication-left .regex-grid { flex:1; grid-template-columns:1fr;"), "resultados finais devem ficar empilhados na coluna esquerda");
assert(html.includes('class="regex-grid"'), "resultados finais devem usar grade compacta");
assert(html.includes("grid-template-columns:repeat(2,minmax(0,1fr))"), "resultados gerais separados devem ter duas colunas em telas largas");
assert(html.includes("align-items:stretch"), "paineis paralelos devem preencher toda a altura disponivel");
assert(html.includes("grid-template-rows:repeat(2,minmax(0,1fr))"), "resultados da coluna esquerda devem preencher o espaco vertical");
const requiredCcList = "noc@br.clara.net; henrique.urbaninho@claranet.com; filipe.evangelista@claranet.com; aliffe.santos@claranet.com; rafael.silva@claranet.com";
getElement("schedGmud").value = "1234";
getElement("schedGmudTitle").value = "GMUD 1234 - TEST | Atualizações de Segurança";
assert(html.includes(`id="schedCc" value="${requiredCcList}"`), "campo Cc deve iniciar com todos os destinatarios obrigatorios");
assert.strictEqual(vm.runInContext('ensureRequiredCc("")', sandbox), requiredCcList);
assert.strictEqual(vm.runInContext('ensureRequiredCc("cliente@empresa.com; NOC@BR.CLARA.NET; RONALD.MAGALHAES@CLARANET.COM")', sandbox), `cliente@empresa.com; NOC@BR.CLARA.NET; ${requiredCcList.split("; ").slice(1).join("; ")}`);
assert.strictEqual(vm.runInContext('getGmudRecipients("Ronald <ronald.magalhaes@claranet.com>; cliente@empresa.com").join("; ")', sandbox), "cliente@empresa.com");
getElement("schedDate").value = "2026-10-04";
getElement("schedTime").value = "23:00";
getElement("schedCc").value = "";
getElement("schedTo").value = "Cliente <cliente@example.com>; Henrique <HENRIQUE.KIM@HYPERATIVA.COM.BR>";
const mandatoryCcScript = vm.runInContext("buildSchedulingScript()", sandbox);
assert(mandatoryCcScript.includes(`$Mail.CC                   = '${requiredCcList}'`), "script do Outlook deve sempre copiar os destinatarios obrigatorios");
assert.strictEqual(getElement("schedCc").value, requiredCcList, "geracao deve restaurar todos os destinatarios obrigatorios no campo Cc");
assert.strictEqual(getElement("schedTo").value, "Cliente <cliente@example.com>");
assert(!/henrique\.kim@hyperativa\.com\.br/i.test(mandatoryCcScript));

const baseCatalog = {
  "2016": { kb: "KB0000001", name: "old 2016" },
  "2019": { kb: "KB0000002", name: "old 2019" },
  "2022": { kb: "KB0000003", name: "old 2022" },
};

const sampleMsrc = {
  DocumentTracking: { Identification: { ID: { Value: "2026-Aug" } } },
  ProductTree: {
    Branch: [
      {
        Type: 0,
        Name: "Microsoft",
        Items: [
          {
            Type: 1,
            Name: "Windows",
            Items: [
              { ProductID: "11923", Value: "Windows Server 2022" },
              { ProductID: "11924", Value: "Windows Server 2022 (Server Core installation)" },
              { ProductID: "12436", Value: "Windows Server 2025" },
              { ProductID: "12437", Value: "Windows Server 2025 (Server Core installation)" },
              { ProductID: "11571", Value: "Windows Server 2019" },
              { ProductID: "10816", Value: "Windows Server 2016" },
              { ProductID: "12079-11923", Value: "Microsoft .NET Framework 3.5 AND 4.8.1 on Windows Server 2022" },
              { ProductID: "12079-12436", Value: "Microsoft .NET Framework 3.5 AND 4.8.1 on Windows Server 2025" },
              { ProductID: "12097", Value: "Windows 10 Version 22H2 for x64-based Systems" },
              { ProductID: "12243", Value: "Windows 11 Version 23H2 for x64-based Systems" },
            ],
          },
        ],
      },
    ],
  },
  Vulnerability: [
    {
      Remediations: [
        { Description: { Value: "5120242" }, ProductID: ["11923", "11924"], Type: 2, SubType: "Security Update", FixedBuild: "10.0.20348.5499" },
        { Description: { Value: "5123303" }, ProductID: ["11923", "11924"], Type: 2, SubType: "Security Update", FixedBuild: "10.0.20348.5499" },
        { Description: { Value: "5120229" }, ProductID: ["11923", "11924"], Type: 2, SubType: "Security Hotpatch Update" },
        { Description: { Value: "5120714" }, ProductID: ["12079-11923"], Type: 2, SubType: "Security Update" },
        { Description: { Value: "5120233" }, ProductID: ["12436", "12437"], Type: 2, SubType: "Security Update", FixedBuild: "10.0.26100.33296" },
        { Description: { Value: "5094125" }, ProductID: ["12436", "12437"], Type: 2, SubType: "Security Update", FixedBuild: "10.0.26100.32995" },
        { Description: { Value: "5120708" }, ProductID: ["12079-12436"], Type: 2, SubType: "Security Update" },
        { Description: { Value: "5120238" }, ProductID: ["11571"], Type: 2, SubType: "Security Update" },
        { Description: { Value: "5120418" }, ProductID: ["10816"], Type: 2, SubType: "Security Update" },
        { Description: { Value: "5120249" }, ProductID: ["12097"], Type: 2, SubType: "Security Update" },
        { Description: { Value: "5120240" }, ProductID: ["12243"], Type: 2, SubType: "Security Update" },
        { URL: "https://support.microsoft.com/help/5120242", ProductID: ["11923"], Type: 3, SubType: "5120242" },
        { Description: { Value: "5120233" }, URL: "https://support.microsoft.com/help/5120233", ProductID: ["12436"], Type: 3, SubType: "5120233" },
        { Description: { Value: "5120238" }, URL: "https://support.microsoft.com/help/5120238", ProductID: ["11571"], Type: 3, SubType: "5120238" },
        { Description: { Value: "5120418" }, URL: "https://support.microsoft.com/help/5120418", ProductID: ["10816"], Type: 3, SubType: "5120418" },
        { Description: { Value: "5120249" }, URL: "https://support.microsoft.com/help/5120249", ProductID: ["12097"], Type: 3, SubType: "5120249" },
        { Description: { Value: "5120240" }, URL: "https://support.microsoft.com/help/5120240", ProductID: ["12243"], Type: 3, SubType: "5120240" },
      ],
    },
  ],
};

const catalog = sandbox.__buildKbCatalogFromMsrc(sampleMsrc, baseCatalog, "2026-Aug");
const catalog2022 = Array.isArray(catalog["2022"]) ? catalog["2022"] : [catalog["2022"]];
const catalog2025 = Array.isArray(catalog["2025"]) ? catalog["2025"] : [catalog["2025"]];

assert(catalog2022.some(item => item.kb === "KB5120242"));
assert(!catalog2022.some(item => item.kb === "KB5123303"));
assert(!catalog2022.some(item => item.kb === "KB5120714"));
assert(!catalog2022.some(item => item.kb === "KB5120705"));
assert(catalog2025.some(item => item.kb === "KB5120233"));
assert(!catalog2025.some(item => item.kb === "KB5120708"));
assert(!catalog2025.some(item => item.kb === "KB5094125"));
assert.strictEqual(catalog["2019"].kb, "KB5120238");
assert.strictEqual(catalog["2016"].kb, "KB5120418");
assert.strictEqual(catalog["10"].kb, "KB5120249");
assert.strictEqual(catalog["11"].kb, "KB5120240");
assert.match(catalog2022[0].name, /August 2026|2026-Aug/);

sandbox.__setKbCatalog(catalog);
getElement("serverKbLookupInput").value = "2016";
const quickLookup2016 = vm.runInContext("renderServerKbLookup()", sandbox);
assert(quickLookup2016.some(item => item.kb === "KB5120418"), "consulta 2016 deve retornar apenas os KBs do Windows Server 2016");
assert(getElement("serverKbLookupResult").innerHTML.includes("Copiar KB"), "consulta rapida deve permitir copiar o KB");
assert(getElement("serverKbLookupResult").innerHTML.includes("Baixar KB"), "consulta rapida deve permitir abrir o download do KB");
assert(!getElement("serverKbLookupResult").innerHTML.includes("KB5120238"), "consulta 2016 nao pode misturar o KB do Server 2019");
const quickLookup2022 = vm.runInContext("selectServerKbVersion('2022')", sandbox);
assert.strictEqual(getElement("serverKbLookupInput").value, "2022", "atalho deve preencher o campo com a versao escolhida");
assert(quickLookup2022.some(item => item.kb === "KB5120242"), "atalho 2022 deve consultar o KB correspondente");
getElement("serverKbLookupInput").value = "2012";
assert.strictEqual(vm.runInContext("renderServerKbLookup()", sandbox).length, 0, "consulta rapida deve aceitar somente versoes suportadas");
assert(getElement("serverKbLookupResult").innerHTML.includes("Versão não suportada"));
const genericServerItems = sandbox.__suggestKBs(["Aplicar patch em servidores Windows Server x64"]);
assert(genericServerItems.some(item => item.kb === "KB5120233"), "fallback Windows Server deve incluir Server 2025");
assert(!genericServerItems.some(item => item.kb === "KB5123303"), "fallback Windows Server nao deve incluir security update avulso");
assert(!genericServerItems.some(item => item.name.includes(".NET Framework")), "fallback Windows Server nao deve incluir .NET Framework");
const kbSuggestionHtml = getElement("kbSuggestions").innerHTML;
assert(kbSuggestionHtml.includes("class='kb-copy-btn'"), "sugestao de KB deve exibir botao para copiar KB");
assert(kbSuggestionHtml.includes("copyKbName(this.dataset.kb)"), "botao deve chamar copyKbName com data-kb");
assert(kbSuggestionHtml.includes('data-kb="KB5120233"'), "botao deve carregar o identificador do KB no data-kb");
assert(kbSuggestionHtml.indexOf("Copiar KB") < kbSuggestionHtml.indexOf("Backup local"), "botao Copiar KB deve ficar antes do selo do catalogo local");
assert(kbSuggestionHtml.includes("class='kb-download-btn'"), "sugestao de KB deve exibir botao para download");
assert(kbSuggestionHtml.includes("catalog.update.microsoft.com/Search.aspx?q="), "download deve abrir o Microsoft Update Catalog");

const dellaviaItems = sandbox.__suggestKBs([
  "SV-DBM-DELLAV01 | IP: 10.200.186.30 | OS: Microsoft Windows Server 2012 (64-bit)",
  "SV-DBS-DELLAV01 | IP: 10.200.186.27 | OS: Microsoft Windows Server 2016 (64-bit)",
  "SV-FS-DCDV01 | IP: 10.200.186.26 | OS: Microsoft Windows Server 2019 (64-bit)",
  "SV-ERPFR-DCDV1 | IP: 10.200.186.132 | OS: Microsoft Windows Server 2022 (64-bit)",
  "SV-GLPI-DCDV1 | IP: 10.20.25.9 | OS: Debian GNU/Linux 12 (64-bit)"
]);
assert(dellaviaItems.some(item => /Windows Server 2016/i.test(item.name)), "DELLAVIA deve sugerir o KB do Server 2016");
assert(dellaviaItems.some(item => /Windows Server 2019/i.test(item.name)), "DELLAVIA deve sugerir o KB do Server 2019");
assert(dellaviaItems.some(item => /Windows Server 2022/i.test(item.name)), "DELLAVIA deve sugerir o KB do Server 2022");
assert(!dellaviaItems.some(item => /Windows Server 2025/i.test(item.name)), "numero em IP ou hostname nao pode sugerir Server 2025");

const cmdbDetectionLines = vm.runInContext(`getOsDetectionLines({
  isCmdbApplied: true,
  lines: ["SV-STF-DELLAV01", "SV-FS-DELLAV01"],
  osNames: ["Windows Server 2012/2012 R2 (sem atualizacao padrao)", "Windows Server 2019", "Windows Server 2022"],
  activeVMs: [
    { name: "SV-STF-DELLAV01", info: "Cliente: DELLAVIA | OS: Microsoft Windows Server 2012 (64-bit)" },
    { name: "SV-FS-DELLAV01", info: "Cliente: DELLAVIA | OS: Microsoft Windows Server 2019 (64-bit)" },
    { name: "SV-RDSVD-DCDV05", info: "Cliente: DELLAVIA | OS: Microsoft Windows Server 2022 (64-bit)" }
  ],
  offlineVMs: []
})`, sandbox);
const cmdbKbItems = sandbox.__suggestKBs(cmdbDetectionLines);
assert(cmdbKbItems.some(item => /Windows Server 2019/i.test(item.name)), "CMDB deve sugerir Server 2019");
assert(cmdbKbItems.some(item => /Windows Server 2022/i.test(item.name)), "CMDB deve sugerir Server 2022");
assert(!cmdbKbItems.some(item => /Windows Server 2025/i.test(item.name)), "CMDB sem Server 2025 nao deve sugerir seu KB");
assert(getElement("kbSuggestions").innerHTML.includes("NAO SERAO ATUALIZADOS"), "CMDB com Server 2012 deve exibir o alerta");
const osSummaryDetectionLines = vm.runInContext(`getOsDetectionLines({
  isCmdbApplied: true,
  lines: ["SV-STF-DELLAV01"],
  osNames: ["Windows Server 2012/2012 R2 (sem atualizacao padrao)"],
  activeVMs: [],
  offlineVMs: []
})`, sandbox);
assert(vm.runInContext(`getUnsupportedWindowsServerNotices(${JSON.stringify(osSummaryDetectionLines)}).length`, sandbox) === 1, "resumo de SO com Server 2012 deve tornar o alerta obrigatorio");

const catalogNameItems = sandbox.__suggestKBs(["Microsoft server operating system version 24H2 for x64-based Systems"]);
assert(catalogNameItems.some(item => item.kb === "KB5120233"), "nome do Microsoft Update Catalog 24H2 deve mapear para Server 2025");

const server2012Items = sandbox.__suggestKBs(["LEGADO01 Microsoft Windows Server 2012 R2 (64-bit)"]);
assert.strictEqual(server2012Items.length, 0, "Windows Server 2012/R2 nao deve receber sugestao automatica de KB");
assert(getElement("kbSuggestions").innerHTML.includes("Windows Server 2012/2012 R2 - NAO SERAO ATUALIZADOS"));
assert(getElement("kbSuggestions").innerHTML.includes("10/10/2023"));
assert(getElement("kbSuggestions").innerHTML.includes("13/10/2026"));

const shortServer2012Items = sandbox.__suggestKBs(["LEGADO02 Microsoft Server 2012 x64"]);
assert.strictEqual(shortServer2012Items.length, 0, "Server 2012 escrito de forma curta nao deve receber sugestao automatica de KB");
assert(getElement("kbSuggestions").innerHTML.includes("Windows Server 2012/2012 R2 - NAO SERAO ATUALIZADOS"));

getElement("input").value = "LEGADO01 Microsoft Windows Server 2012 R2 (64-bit)";
sandbox.__generate();
const server2012EmailHtml = getElement("emailText").innerHTML;
assert(server2012EmailHtml.includes("ATENÇÃO: WINDOWS SERVER 2012/2012 R2 NÃO SERÃO ATUALIZADOS NESTA GMUD"));
assert(server2012EmailHtml.includes("Estas VMs não serão atualizadas nesta GMUD"));
assert(server2012EmailHtml.includes("Windows Server 2012/2012 R2 (sem atualização padrão)"));
assert(!server2012EmailHtml.includes("Windows Server / Client (Padr"));
assert(!server2012EmailHtml.includes("Cumulative Security Updates (Tanium Patch)"));
assert(getElement("gmudReviewItems").innerHTML.includes("Windows Server 2012/2012 R2 detectado"), "revisao deve sinalizar Server 2012 como alerta critico");
assert(Number(getElement("summaryIssues").textContent) > 0, "barra operacional deve contabilizar alertas da revisao");

getElement("input").value = [
  "Senhores, boa noite.",
  "Renan Serafim Pires",
  "Enviada (Evidencia: Nao cadastrado no CMDB)",
  "GMUD-Status (Evidencia: Nao cadastrado no CMDB)",
  "PPCFXPRDDB2 Microsoft Windows Server 2022 (64-bit)",
  "PPCFXPRDFTPE1 Microsoft Windows Server 2022 (64-bit)",
  "PPSPFSV1 Microsoft Windows Server 2022 (64-bit)",
  "VISA011-B Microsoft Windows Server 2022 (64-bit)",
  "SV-FORTEMS-ZTNA Ubuntu Linux (64-bit)",
  "10.203.153.46"
].join("\n");
const parsedInput = sandbox.__processInput();
assert.deepStrictEqual(Array.from(parsedInput.hostnames), ["PPCFXPRDDB2", "PPCFXPRDFTPE1", "PPSPFSV1", "VISA011-B", "SV-FORTEMS-ZTNA"]);
assert(parsedInput.ips.includes("10.203.153.46"));

getElement("input").value = [
  "PPCFXPRDDB2 Microsoft Windows Server 2022 (64-bit)",
  "PPCFXPRDFTPE1 Microsoft Windows Server 2022 (64-bit)",
  "PPSPFSV1 Microsoft Windows Server 2022 (64-bit)"
].join("\n");
sandbox.__generate();
const monitoredAlertsHtml = getElement("monitoredVmAlerts").innerHTML;
assert.strictEqual(getElement("summaryPriority").textContent, "3", "barra operacional deve contar VMs prioritarias e bancos de dados");
assert(getElement("gmudReviewItems").innerHTML.includes("VM(s) prioritária(s) detectada(s)"), "revisao deve destacar VMs prioritarias");
assert(getElement("scopeTableBody").innerHTML.includes("Banco de dados"), "tabela estruturada deve classificar servidores de banco de dados");
const priorityScopeRows = vm.runInContext("setScopeTableFilter('priority')", sandbox);
assert.strictEqual(priorityScopeRows.length, 3, "filtro de prioridade deve mostrar somente VMs prioritarias ou bancos de dados");
assert(priorityScopeRows.some(row => row.name === "PPCFXPRDDB2" && row.classifications.includes("Banco de dados")));
getElement("scopeTableSearch").value = "PPSPFSV1";
const searchedScopeRows = vm.runInContext("renderScopeTable()", sandbox);
assert.strictEqual(searchedScopeRows.length, 1, "pesquisa da tabela deve filtrar por hostname");
assert.strictEqual(searchedScopeRows[0].name, "PPSPFSV1");
getElement("scopeTableSearch").value = "";
vm.runInContext("setScopeTableFilter('all')", sandbox);
const monitoredAlertEmailHtml = getElement("emailText").innerHTML;
assert(monitoredAlertsHtml.includes("Alertas de VMs monitoradas"));
assert(monitoredAlertsHtml.includes("PPCFXPRDDB2"));
assert(monitoredAlertsHtml.includes("PPCFXPRDFTPE1"));
assert(monitoredAlertsHtml.includes("PPSPFSV1"));
assert(monitoredAlertEmailHtml.includes("ATENÇÃO: VMs PRIORITÁRIAS"));
assert(monitoredAlertEmailHtml.includes("background-color:#fffbeb"));
assert(monitoredAlertEmailHtml.includes("[VM PRIORITÁRIA / BANCO DE DADOS]"));
assert(monitoredAlertEmailHtml.includes("[VM PRIORITÁRIA]"));
assert(monitoredAlertEmailHtml.includes("acompanhamento prioritário"));
assert(monitoredAlertEmailHtml.includes("PPCFXPRDDB2"));
assert(monitoredAlertEmailHtml.includes("PPCFXPRDFTPE1"));
assert(monitoredAlertEmailHtml.includes("PPSPFSV1"));

getElement("input").value = [
  "SV-DBS-BARUEL02 Microsoft Windows Server 2022 (64-bit)",
  "rdgw\\.mandic.net.br Microsoft Windows Server 2019 (64-bit)",
  "GER7-PROD01 Microsoft Windows Server 2019 (64-bit)",
  "SV-SQL3 Microsoft Windows Server 2022 (64-bit)",
  "SV-SAP3 Microsoft Windows Server 2022 (64-bit)",
  "ATB-SV-DBP-05 Microsoft Windows Server 2022 (64-bit)",
  "SV-DBO-EBAM02 Microsoft Windows Server 2022 (64-bit)"
].join("\n");
sandbox.__generate();
const databaseAlertsHtml = getElement("monitoredVmAlerts").innerHTML;
const databaseAlertEmailHtml = getElement("emailText").innerHTML;
assert(databaseAlertsHtml.includes("Banco de Dados"));
assert(databaseAlertsHtml.includes("SV-DBS-BARUEL02"));
assert(databaseAlertsHtml.includes("rdgw.mandic.net.br"));
assert(databaseAlertsHtml.includes("GER7-PROD01"));
assert(databaseAlertsHtml.includes("SV-SQL3"));
assert(databaseAlertsHtml.includes("SV-SAP3"));
assert(databaseAlertsHtml.includes("ATB-SV-DBP-05"));
assert(databaseAlertsHtml.includes("SV-DBO-EBAM02"));
assert(!databaseAlertsHtml.includes("<strong>GER7-PROD</strong>"));
assert(databaseAlertEmailHtml.includes("ATENÇÃO: SERVIDORES DE BANCO DE DADOS"));
assert(databaseAlertEmailHtml.includes("[BANCO DE DADOS]"));
assert(databaseAlertEmailHtml.includes("SV-SQL3"));
assert(databaseAlertEmailHtml.includes("SV-SAP3"));
assert(databaseAlertEmailHtml.includes("ATB-SV-DBP-05"));
assert(databaseAlertEmailHtml.includes('<strong>ATB-SV-DBP-05</strong> <strong style="color:#b91c1c;">[BANCO DE DADOS]</strong>'));
assert(databaseAlertEmailHtml.includes('<strong>SV-DBO-EBAM02</strong> <strong style="color:#b91c1c;">[BANCO DE DADOS]</strong>'));
assert(databaseAlertEmailHtml.includes("background-color:#b91c1c"));
assert(databaseAlertEmailHtml.includes("background-color:#fff1f2"));
assert(databaseAlertEmailHtml.includes("acompanhamento prioritário durante toda a GMUD"));

getElement("input").value = [
  "VISA035 Microsoft Windows Server 2016 (64-bit)",
  "VISA034-W Microsoft Windows Server 2022 (64-bit)"
].join("\n");
sandbox.__generate();
const visaThirdWaveAlertsHtml = getElement("monitoredVmAlerts").innerHTML;
const visaThirdWaveEmailHtml = getElement("emailText").innerHTML;
assert(visaThirdWaveAlertsHtml.includes("VISA035"));
assert(visaThirdWaveAlertsHtml.includes("VISA034-W"));
assert(!visaThirdWaveAlertsHtml.includes("<strong>VISA034</strong>"));
assert(visaThirdWaveEmailHtml.includes("VMs prioritárias da 3ª onda VISA: 2"));
assert(!visaThirdWaveEmailHtml.includes("VISA035"));
assert(!visaThirdWaveEmailHtml.includes("VISA034-W"));

getElement("input").value = [
  "WINAPP01 Microsoft Windows Server 2019 (64-bit) 10.10.10.1",
  "SUSEAPP01 SUSE Linux Enterprise 15 10.10.20.1"
].join("\n");
sandbox.__generate();
const windowsHostnameRegex = getElement("windowsHostnameRegex").value;
const windowsIpRegex = getElement("windowsIpRegex").value;
const linuxHostnameRegex = getElement("linuxHostnameRegex").value;
const linuxIpRegex = getElement("linuxIpRegex").value;
const mixedOsEmailHtml = getElement("emailText").innerHTML;
assert(windowsHostnameRegex.includes("WINAPP01"));
assert(!windowsHostnameRegex.includes("10.10.10.1"));
assert(!windowsHostnameRegex.includes("SUSEAPP01"));
assert(windowsIpRegex.includes("10.10.10.1"));
assert(!windowsIpRegex.includes("WINAPP01"));
assert(linuxHostnameRegex.includes("SUSEAPP01"));
assert(!linuxHostnameRegex.includes("10.10.20.1"));
assert(!linuxHostnameRegex.includes("WINAPP01"));
assert(linuxIpRegex.includes("10.10.20.1"));
assert(!linuxIpRegex.includes("SUSEAPP01"));
assert(mixedOsEmailHtml.includes("Windows Server 2019"));
assert(mixedOsEmailHtml.includes("SUSE Linux Enterprise"));
assert.strictEqual(getElement("windowsMachineCount").innerText, 1);
assert.strictEqual(getElement("linuxMachineCount").innerText, 1);

getElement("schedGmud").value = "GMUD-TESTE";
getElement("schedGmudTitle").value = "GMUD GMUD-TESTE - GER7 | Atualizações de Segurança";
getElement("input").value = [
  "VISA011-B Microsoft Windows Server 2022 (64-bit)",
  "VISA029-1 Microsoft Windows Server 2016 (64-bit)",
  "VISA050-X Microsoft Windows Server 2022 (64-bit)"
].join("\n");
sandbox.__generate();
const emailHtml = getElement("emailText").innerHTML;

assert(emailHtml.includes("KB5120242"), "email deve citar cumulativo do Windows Server 2022");
assert(emailHtml.includes("KB5120418"), "email deve citar cumulativo do Windows Server 2016");
assert(!emailHtml.includes("KB5123303"), "email nao deve citar security update avulso");
assert(!emailHtml.includes("KB5120714"), "email nao deve citar .NET Framework 4.8.1");
assert(!emailHtml.includes("KB5120705"), "email nao deve citar .NET Framework 4.8");

getElement("closureStatus").value = "Concluída com sucesso";
getElement("closureClient").value = "GER7";
getElement("closureExecutor").value = "Renan Serafim Pires";
getElement("closureDate").value = "2026-08-15";
getElement("closureTime").value = "23:40";
getElement("closureObservations").value = "Atualizacao finalizada sem incidentes. Evidencias anexadas no encerramento.";
sandbox.__setClosureEvidenceFiles([
  { name: "print-finalizacao.png", type: "image/png", size: 2048, dataUrl: "data:image/png;base64,AA==" },
  { name: "Relatorio_Tecnico_Evidencia_GMUD481_GER7.pdf", type: "application/pdf", size: 379849, dataUrl: "" },
]);
sandbox.__generateClosure();

const closureEmailHtml = getElement("closureEmailText").innerHTML;
assert(closureEmailHtml.includes("Encerramento da GMUD GMUD-TESTE"));
assert(closureEmailHtml.includes("Concluída com ressalvas"), "evidencias pendentes nao comprovam sucesso");
assert(closureEmailHtml.includes("Atualizacao finalizada sem incidentes"));
assert(closureEmailHtml.includes("KB5120242"));
assert(!closureEmailHtml.includes("VISA011-B"));
assert(!closureEmailHtml.includes("print-finalizacao.png"));
assert(closureEmailHtml.includes("2 arquivo(s)"));

const closureReportHtml = sandbox.__buildClosureReportHtml();
assert(closureReportHtml.includes("RELATÓRIO TÉCNICO DE EVIDÊNCIA"));
assert(closureReportHtml.includes("GMUD GMUD-TESTE - GER7 - Atualizações de Segurança."));
assert(closureReportHtml.includes("<td class=\"meta-label\">Cliente</td><td>GER7</td>"));
assert(closureReportHtml.includes("<td class=\"meta-label\">Executor</td><td>Renan Serafim Pires</td>"));
assert(closureReportHtml.includes("<td class=\"meta-label\">Status</td><td>Concluída com ressalvas</td>"));
assert(closureReportHtml.includes("Resumo Executivo"));
assert(closureReportHtml.includes("<th>Servidor</th><th>SO</th><th>Resultado</th>"));
assert(closureReportHtml.includes("Evidência - Console de Gerenciamento"));
assert(closureReportHtml.includes("Conclusão Técnica"));
assert(closureReportHtml.includes("GMUD-TESTE"));
assert(closureReportHtml.includes("Atualizacao finalizada sem incidentes"));
assert(closureReportHtml.includes("<img"));
assert(closureReportHtml.includes("data:image/png;base64,AA=="));
assert(closureReportHtml.includes("Relatorio_Tecnico_Evidencia_GMUD481_GER7.pdf"));
assert(closureReportHtml.includes("Salvar como PDF"));

getElement("closureStatus").value = "Concluída com ressalvas";
sandbox.__setClosureEvidenceFiles([
  {
    name: "tanium-final.png",
    type: "image/png",
    size: 4096,
    dataUrl: "data:image/png;base64,BB==",
    ocrText: [
      "VISA011-B Parent Status Complete Status Complete, All Patches Applied Currently Targeted Yes",
      "VISA029-1 Status Pending Error Reboot Required"
    ].join("\n")
  }
]);
const perServerReportHtml = sandbox.__buildClosureReportHtml();
assert(perServerReportHtml.includes("<td>VISA011-B</td><td>Windows Server 2022</td><td>Complete, All Patches Applied</td>"));
assert(perServerReportHtml.includes("<td>VISA029-1</td><td>Windows Server 2016</td><td>Falha identificada na evidencia</td>"));

getElement("closureStatus").value = "Concluída com sucesso";
getElement("closureObservations").value = "";
sandbox.__setClosureEvidenceFiles([
  { name: "tanium-pendente.png", type: "image/png", size: 4096, dataUrl: "data:image/png;base64,DD==" }
]);
const pendingOcrReportHtml = sandbox.__buildClosureReportHtml();
assert(pendingOcrReportHtml.includes("Aguardando analise OCR da evidencia"));
assert(!pendingOcrReportHtml.includes("Servidores sem evidencia ou observacao no encerramento"));

sandbox.__setClosureEvidenceFiles([
  {
    name: "tanium-sem-hostname.png",
    type: "image/png",
    size: 4096,
    dataUrl: "data:image/png;base64,EE==",
    ocrAnalyzed: true,
    ocrText: "Parent Status Complete Status Complete All Patches Applied Currently Targeted Yes"
  }
]);
const unmatchedOcrReportHtml = sandbox.__buildClosureReportHtml();
assert(unmatchedOcrReportHtml.includes("OCR sem correspondencia com o servidor; validar manualmente"));
assert(!unmatchedOcrReportHtml.includes("Servidores sem evidencia ou observacao no encerramento"));

getElement("closureStatus").value = "Concluída com sucesso";
getElement("closureObservations").value = "VISA050-X: patch nao aplicado, com acompanhamento registrado nas observacoes da GMUD.";
sandbox.__setClosureEvidenceFiles([
  {
    name: "tanium-final-parcial.png",
    type: "image/png",
    size: 4096,
    dataUrl: "data:image/png;base64,CC==",
    ocrText: "VISA011-B Parent Status Complete Status Complete, All Patches Applied Currently Targeted Yes"
  }
]);
sandbox.__generateClosure();
const missingEvidenceEmailHtml = getElement("closureEmailText").innerHTML;
const missingEvidenceReportHtml = sandbox.__buildClosureReportHtml();
assert(missingEvidenceEmailHtml.includes("Servidores com validação manual necessária"));
assert(!missingEvidenceEmailHtml.includes("VISA029-1"));
assert(missingEvidenceReportHtml.includes("<td>VISA029-1</td><td>Windows Server 2016</td><td>OCR sem correspondencia com o servidor; validar manualmente</td>"));
assert(missingEvidenceReportHtml.includes("<td>VISA050-X</td><td>Windows Server 2022</td><td>Registrado nas observacoes da GMUD</td>"));
assert(missingEvidenceReportHtml.includes("validacao manual"));

const successStatus = sandbox.__inferClosureStatusFromEvidenceText("Parent Status Complete Status Complete, All Patches Applied Currently Targeted Yes");
assert.strictEqual(successStatus.status, "Concluída com sucesso");
const fullCoverageResults = vm.runInContext(`applyEvidenceResultsToServers(
  [{ name: "HOST-A" }, { name: "HOST-B" }, { name: "HOST-C" }],
  "nome ilegivel 1 Complete, All Patches Applied\\nnome ilegivel 2 Complete, All Patches Applied\\nnome ilegivel 3 Complete, All Patches Applied",
  "",
  { hasPending: false, hasFailures: false, hasImages: true }
)`, sandbox);
assert(fullCoverageResults.every(server => server.evidenceState !== "evidenced"), "contar linhas de sucesso sem correlacao nao comprova nenhuma VM");
const insufficientCoverageResults = vm.runInContext(`applyEvidenceResultsToServers(
  [{ name: "HOST-A" }, { name: "HOST-B" }],
  "nome ilegivel Complete, All Patches Applied",
  "",
  { hasPending: false, hasFailures: false, hasImages: true }
)`, sandbox);
assert(insufficientCoverageResults.some(server => server.evidenceState !== "evidenced"), "uma unica linha de sucesso nao pode validar duas VMs");
const pdfAnalysisState = vm.runInContext(`getClosureEvidenceAnalysisState([{ name: "evidencia.pdf", type: "application/pdf", ocrText: "", ocrAnalyzed: false, ocrError: "" }])`, sandbox);
assert.strictEqual(pdfAnalysisState.hasImages, true, "PDF deve participar da analise OCR");
assert.strictEqual(pdfAnalysisState.hasPending, true, "PDF ainda nao analisado deve ficar pendente");
assert(successStatus.reason.includes("Complete"));

const warningStatus = sandbox.__inferClosureStatusFromEvidenceText("Status Pending Error Failed Reboot Required");
assert.strictEqual(warningStatus.status, "Concluída com ressalvas");
assert(warningStatus.reason.includes("pendencia"));

getElement("input").value = [
  "VWCSC001 Microsoft Windows Server 2022 (64-bit)",
  "VWCSC014 Microsoft Windows Server 2022 (64-bit)",
  "VWCSC016 Microsoft Windows Server 2022 (64-bit)",
  "VWCSC017 Microsoft Windows Server 2022 (64-bit)",
  "VWCSC018 Microsoft Windows Server 2022 (64-bit)",
  "VWCSC019 Microsoft Windows Server 2022 (64-bit)"
].join("\n");
getElement("closureObservations").value = "";
sandbox.__setClosureEvidenceFiles([{
  name: "gmud-701.png",
  type: "image/png",
  size: 731136,
  dataUrl: "data:image/png;base64,FF==",
  ocrAnalyzed: true,
  ocrText: [
    "VWCSC001.grupo.jm Complete All Patches Applied Yes",
    "VWCSC014.grupo.jm Complete All Patches Applied Yes",
    "VWCSCO16.grupo.jm Complete All Patches Applied Yes",
    "VWCSC0I7.grupo.jm Complete All Patches Applied Yes",
    "VWCSC018.grupo.jm Complete All Patches Applied Yes",
    "VWCSC019.grupo.jm Complete All Patches Applied Yes"
  ].join("\n")
}]);
const fuzzyOcrReportHtml = sandbox.__buildClosureReportHtml();
["VWCSC001", "VWCSC014", "VWCSC016", "VWCSC017", "VWCSC018", "VWCSC019"].forEach(host => {
  assert.match(fuzzyOcrReportHtml, new RegExp(`<td>${host}(?: <strong[^>]*>\\[BANCO DE DADOS\\]</strong>)?</td><td>Windows Server 2022</td><td>Complete, All Patches Applied</td>`), `${host} deve ser correlacionado mesmo com erro simples de OCR`);
});
assert(!fuzzyOcrReportHtml.includes("Nao evidenciado no encerramento"));
assert(fuzzyOcrReportHtml.includes("Validação das Evidências"));
assert(fuzzyOcrReportHtml.includes("6 de 6 servidor(es)"));
assert(fuzzyOcrReportHtml.includes("Todo o escopo foi validado como Complete, All Patches Applied."));
assert(fuzzyOcrReportHtml.includes('<td class="meta-label">Status</td><td>Concluída com sucesso</td>'), "PDF deve corrigir o status geral quando todo o escopo estiver evidenciado com sucesso");
assert(fuzzyOcrReportHtml.includes("concluída com 100% de sucesso"), "conclusao tecnica do PDF deve refletir o sucesso comprovado");
const completeScopeInference = sandbox.__reconcileClosureInferenceWithScope(successStatus);
assert.strictEqual(completeScopeInference.status, "Concluída com sucesso", "todos os hosts evidenciados devem permitir sucesso");

sandbox.__setClosureEvidenceFiles([{
  name: "gmud-701-incompleta.png",
  type: "image/png",
  size: 731136,
  dataUrl: "data:image/png;base64,GG==",
  ocrAnalyzed: true,
  ocrText: [
    "VWCSC001.grupo.jm Complete All Patches Applied Yes",
    "VWCSC014.grupo.jm Complete All Patches Applied Yes",
    "VWCSC018.grupo.jm Complete All Patches Applied Yes",
    "VWCSC019.grupo.jm Complete All Patches Applied Yes"
  ].join("\n")
}]);
const incompleteScopeInference = sandbox.__reconcileClosureInferenceWithScope(successStatus);
assert.strictEqual(incompleteScopeInference.status, "Concluída com ressalvas", "status geral nao pode ser sucesso com hosts ausentes");
assert(incompleteScopeInference.reason.includes("2 de 6 servidor(es)"));

const ambiguousOcrText = sandbox.__enrichEvidenceTextWithFuzzyServerAliases(
  "VWCSC01G Complete All Patches Applied",
  [{ name: "VWCSC016", info: "" }, { name: "VWCSC018", info: "" }]
);
assert(!ambiguousOcrText.includes("VWCSC016"), "OCR ambiguo nao deve validar VWCSC016 automaticamente");
assert(!ambiguousOcrText.includes("VWCSC018"), "OCR ambiguo nao deve validar VWCSC018 automaticamente");
const structuredOcrText = vm.runInContext(`buildStructuredOcrText({ data: { words: [
  { text: "VISA012.VISABRASIL.local", bbox: { x0: 20, y0: 100, x1: 180, y1: 120 } },
  { text: "Pending", bbox: { x0: 900, y0: 100, x1: 960, y1: 120 } },
  { text: "Restart", bbox: { x0: 965, y0: 100, x1: 1030, y1: 120 } },
  { text: "VISA035.VISABRASIL.local", bbox: { x0: 20, y0: 140, x1: 180, y1: 160 } },
  { text: "Waiting", bbox: { x0: 900, y0: 140, x1: 960, y1: 160 } },
  { text: "for", bbox: { x0: 965, y0: 140, x1: 990, y1: 160 } },
  { text: "Deployment", bbox: { x0: 995, y0: 140, x1: 1080, y1: 160 } }
] } })`, sandbox);
assert(structuredOcrText.includes("VISA012.VISABRASIL.local Pending Restart"));
assert(structuredOcrText.includes("VISA035.VISABRASIL.local Waiting for Deployment"));
const blockStructuredOcrText = vm.runInContext(`buildStructuredOcrText({ data: { blocks: [{ paragraphs: [{ lines: [{ words: [
  { text: "VISA027-1.VISABRASIL.local", bbox: { x0: 20, y0: 100, x1: 190, y1: 120 } },
  { text: "Complete", bbox: { x0: 900, y0: 100, x1: 970, y1: 120 } },
  { text: "All", bbox: { x0: 980, y0: 100, x1: 1005, y1: 120 } },
  { text: "Patches", bbox: { x0: 1010, y0: 100, x1: 1070, y1: 120 } },
  { text: "Applied", bbox: { x0: 1075, y0: 100, x1: 1135, y1: 120 } }
] }] }] }] } })`, sandbox);
assert(blockStructuredOcrText.includes("VISA027-1.VISABRASIL.local Complete All Patches Applied"));
assert.strictEqual(vm.runInContext('inferClosureResultFromEvidenceContext("VISA012 Pending Restart, Restart Required to Complete")', sandbox), "Pending Restart - reinicio necessario");
assert.strictEqual(vm.runInContext('inferClosureResultFromEvidenceContext("VISA035 Waiting for Deployment Start Time")', sandbox), "Waiting for Deployment Start Time");
const isolatedCompleteContext = vm.runInContext(`getServerEvidenceContext(
  "VISA027-1.VISABRASIL.local Complete, All Patches Applied\\nVISA012.VISABRASIL.local Pending Restart",
  { name: "VISA027-1", info: "" },
  [{ name: "VISA027-1", info: "" }, { name: "VISA012", info: "" }]
)`, sandbox);
assert(!isolatedCompleteContext.includes("Pending Restart"), "status da linha seguinte nao pode contaminar a VM anterior");
const visaEmailInfo = vm.runInContext('getCustomerEmailVmInfo({ name: "VISA011-B", info: "Cliente: VISA-HYPERATIVA | IP: 10.0.0.1 | OS: Windows Server 2022" })', sandbox);
const regularEmailInfo = vm.runInContext('getCustomerEmailVmInfo({ name: "CLIENTE01", info: "Cliente: OUTRO | IP: 10.0.0.2 | OS: Windows Server 2022" })', sandbox);
assert.strictEqual(visaEmailInfo, "Cliente: VISA-HYPERATIVA | OS: Windows Server 2022");
assert.strictEqual(regularEmailInfo, "Cliente: OUTRO | IP: 10.0.0.2 | OS: Windows Server 2022");
getElement("input").value = "VISA004 10.203.159.14 Microsoft Windows Server 2022 (64-bit)";
getElement("onlyPoweredOn").checked = true;
getElement("closureClient").value = "VISA-HYPERATIVA";
vm.runInContext(`isCmdbLoaded = true; cmdbDatabase = [{
  HostName: "VISA004",
  IP: "10.203.159.14",
  Customer: "VISA-HYPERATIVA",
  SO: "Microsoft Windows Server 2022 (64-bit)",
  Status: "Ligada",
  ServerID: "visa004-test"
}];`, sandbox);
sandbox.__generateClosure();
const visaClosureEmailHtml = getElement("closureEmailText").innerHTML;
assert(!visaClosureEmailHtml.includes("VISA004"), "encerramento VISA deve ocultar o hostname");
assert(visaClosureEmailHtml.includes("Cliente: VISA-HYPERATIVA"));
assert(visaClosureEmailHtml.includes("Windows Server 2022"));
assert(!visaClosureEmailHtml.includes("10.203.159.14"), "e-mail de encerramento da VISA nao deve exibir IP");
sandbox.__generate();
const visaStartEmailHtml = getElement("emailText").innerHTML;
assert(!visaStartEmailHtml.includes("VISA004"), "inicio VISA deve ocultar o hostname");
assert(!visaStartEmailHtml.includes("10.203.159.14"), "inicio VISA deve continuar sem IP");
const visaPrivacyText = vm.runInContext(`applyVisaEmailPrivacy(
  "<strong>VISA048-A.VISABRASIL.local</strong> Observacao: VISA009 10.203.159.14",
  { activeVMs: [{ name: "VISA004", info: "Cliente: VISA-HYPERATIVA" }] }
)`, sandbox);
assert(!visaPrivacyText.includes("VISA048-A"), "ocultar FQDN e sufixo");
assert(!visaPrivacyText.includes("VISA009"), "ocultar hostname nas observacoes");
assert(!visaPrivacyText.includes("10.203.159.14"), "ocultar IP nas observacoes");
const cmdbCopyResult = getElement("cmdbCopyResult").value;
assert(cmdbCopyResult.includes("VISA004 | Cliente: VISA-HYPERATIVA | IP: 10.203.159.14"));
assert(cmdbCopyResult.includes("OS: Microsoft Windows Server 2022 (64-bit) | Status: Ligada"));
assert(html.includes("copyText('cmdbCopyResult')"), "painel CMDB deve ter botao para copiar o resultado");
vm.runInContext("isCmdbLoaded = false; cmdbDatabase = [];", sandbox);
assert(html.includes("tanium_kb_catalog.v2.json"), "deve consultar o catalogo automatico versionado publicado no GitHub");
assert(html.includes('cache: "no-store"'), "deve ignorar cache antigo do catalogo mensal");
assert(!html.includes("KB5129237"), "catalogo embutido nao deve sugerir o KB emergencial de setembro do Server 2022");
assert(!html.includes("SEPTEMBER_2026_OOB_CORRECTIONS"), "atualizacoes emergenciais nao podem ser fixadas por mes");
assert(html.includes('onclick="copyEmailAddress(this)"'), "cada e-mail encontrado deve ter botao individual para copiar");
assert(html.includes('data-email="${email}"'), "o botao deve usar o endereco da propria linha");
