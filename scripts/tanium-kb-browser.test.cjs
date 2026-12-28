const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { DOMParser } = require("linkedom");
const engine = require("./tanium-kb-sync.cjs");
const html = fs.readFileSync(require("node:path").join(__dirname, "../gerador_tanium_hostnames_ips_v3.html"), "utf8");
const now = new Date("2026-11-12T19:00:00Z");

test("CMDB Excel filters use the first-row headers and keep duplicate IPs distinguishable by status", () => {
  const xlsx = require("./vendor/sheetjs-0.20.3.min.js");
  const { parseInventory, filterInventory } = require("./tanium-cmdb-excel.js");
  const book = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([
    ["Status", "Custom Header", "IP", "HostName", "Customer"],
    ["Ligada", "Produção", "192.0.2.5", "QA-01", "QA"],
    ["Descontinuada", "Clone", "192.0.2.5", "QA-01-CL", "QA"],
    ["", "Produção", "", "QA-02", "OTHER"]
  ]), "Data");
  const inventory = parseInventory(xlsx.write(book, { type: "buffer", bookType: "xlsx" }), xlsx);
  assert.deepEqual(inventory.columns.map(column => column.label), ["Status", "Custom Header", "IP", "HostName", "Customer"]);
  assert.equal(filterInventory(inventory, "*", "2", "192.0.2.5").length, 2);
  assert.deepEqual(filterInventory(inventory, "ligada", "1", "producao").map(row => row[3]), ["QA-01"]);
  assert.deepEqual(filterInventory(inventory, "", "1", "producao").map(row => row[3]), ["QA-02"]);
  const fallback = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(fallback, xlsx.utils.aoa_to_sheet([["Status"], ["Ligada"]]), "Inventario");
  assert.equal(parseInventory(xlsx.write(fallback, { type: "buffer", bookType: "xlsx" }), xlsx).records.length, 1);
});

test("Gerador and Criador share the OOB synchronization and display logic", () => {
  const creator = fs.readFileSync(require("node:path").join(__dirname, "../claranet_validador_evidencias_gmud_piloto_pd.html"), "utf8");
  const normalize = source => source.replace(/\r\n/g, "\n");
  const shared = [/^\/\/ BEGIN SHARED TANIUM KB SYNC[\s\S]*?^\/\/ END SHARED TANIUM KB SYNC/m,
    ...["synchronizeKbCatalog", "getRecommendedKbItems", "renderServerKbLookup", "suggestKBs"]
      .map(name => new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^\\}`, "m"))];
  for (const block of shared) {
    const expected = normalize(html).match(block)?.[0];
    assert(expected, String(block));
    assert.equal(normalize(creator).match(block)?.[0], expected, String(block));
  }
});

function snapshot(fresh = true, newer = false) {
  const date = newer ? "2026-11-10" : "2026-10-13";
  return { schemaVersion: 2, documentId: newer ? "2026-Nov" : "2026-Oct",
    catalog: Object.fromEntries(Object.keys(engine.SERVERS).map((v, i) => [v, engine.record(v, `KB${newer ? 6000001 + i : 5000001 + i}`, date, "security", "https://support.microsoft.com/help/5000001")])),
    sync: { status: "success", lastSuccessfulAt: fresh ? now.toISOString() : "2026-11-12T10:00:00Z", lastCompleteSuccessAt: now.toISOString(), errors: [] } };
}

function browser(realGenerators = false, time = now) {
  return inventoryBrowser(html, realGenerators, time);
}

function inventoryBrowser(page, realGenerators = true, time = now) {
  const elements = new Map();
  const timers = new Map();
  const stored = new Map();
  const events = new Map();
  let timerId = 0;
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [time.getTime()])); }
    static now() { return time.getTime(); }
  }
  const element = id => {
    if (!elements.has(id)) elements.set(id, { value: "", checked: false, textContent: "", innerHTML: "", style: {}, dataset: {}, disabled: false,
      addEventListener() {}, classList: { add() {}, remove() {} } });
    return elements.get(id);
  };
  const context = vm.createContext({ Date: Clock, URL, AbortSignal, DOMParser, console: { log() {}, warn() {} },
    setTimeout(callback, delay) { const id = ++timerId; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    localStorage: { getItem: key => stored.get(key) || null, setItem: (key, value) => stored.set(key, value) },
    navigator: {}, location: { protocol: "https:", href: "https://renanser-code.github.io/multi-apps/gerador_tanium_hostnames_ips_v3.html" },
    window: { addEventListener: (name, fn) => events.set(name, fn) },
    document: { getElementById: element, querySelectorAll: () => [], hidden: false, addEventListener: (name, fn) => events.set(name, fn) } });
  let script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
  const startup = /generate\(\);\s*(?:generateClosure\(\);\s*)?updateScriptPreview\(\);\s*initializeKbSynchronization\(\);/;
  assert(startup.test(script), "must suppress startup only, leaving real browser loader intact");
  script = script.replace(startup, "");
  vm.runInContext(script, context);
  if (!realGenerators) vm.runInContext("generate = generateClosure = updateScriptPreview = renderServerKbLookup = () => {};", context);
  const load = vm.runInContext("loadLatestKBsFromMicrosoft", context);
  const initialize = vm.runInContext("initializeKbSynchronization", context);
  const read = expression => vm.runInContext(expression, context);
  element("schedGmudTitle").value = "GMUD XXX - TEST | Atualizações de Segurança";
  return { context, elements, timers, stored, events, element, load, initialize, read };
}

test("evidence correlates each table row without validating prefix hosts or counting unrelated successes", () => {
  const b = browser(true);
  b.element("input").value = "VM-APP01 WIN/2022\nVM-APP010 WIN/2022\nVM-APP02 WIN/2022";
  b.read(`closureEvidenceFiles=[{type:"image/png",ocrAnalyzed:true,ocrText:"VM-APP010.example.local Complete All Patches Applied\\nVM-OTHER03 Complete All Patches Applied\\nVM-OTHER04 Complete All Patches Applied"}];generateClosure();`);
  const servers = b.read("getClosurePayload().servers");
  assert.equal(servers.find(s => s.name === "VM-APP010").result, "Complete, All Patches Applied");
  for (const name of ["VM-APP01", "VM-APP02"]) assert.notEqual(servers.find(s => s.name === name).evidenceState, "evidenced");
  assert(b.read("buildClosureReportHtml()").includes("OCR sem correspondencia com o servidor; validar manualmente"));
});

test("contradictory evidence for one VM requires review without borrowing the next VM status", () => {
  const b = browser(true);
  b.element("input").value = "VM-APP01 WIN/2022\nVM-APP02 WIN/2022";
  b.read(`closureEvidenceFiles=[{type:"image/png",ocrAnalyzed:true,ocrText:"VM-APP01 Complete All Patches Applied\\nVM-APP02 Pending Restart\\nVM-APP01 Failed"}];generateClosure();`);
  const servers = b.read("getClosurePayload().servers");
  assert.match(servers[0].result, /divergentes/);
  assert.match(servers[1].result, /Pending Restart/);
  assert(!b.read("getClosurePayload().allServersEvidencedSuccessfully"));
});

test("PDF native text keeps spatial rows and avoids unnecessary OCR", async () => {
  const b = browser();
  let destroyed = false;
  const item = (str, x, y) => ({str,transform:[1,0,0,1,x,y],width:100,height:10});
  b.context.window.pdfjsLib = {getDocument: () => ({promise: Promise.resolve({numPages:1,
    getPage: async () => ({getTextContent: async () => ({items:[item("VM-APP02",10,80),item("Pending Restart",300,80),item("Complete All Patches Applied",300,100),item("VM-APP01",10,100)]})}),
    destroy: async () => {destroyed = true;}
  })})};
  b.context.pdfFixture = {file:{arrayBuffer:async () => new ArrayBuffer(1)}};
  const text = await b.read("extractPdfEvidenceText(pdfFixture)");
  assert.equal(text, "VM-APP01 Complete All Patches Applied\nVM-APP02 Pending Restart");
  assert(destroyed);
});

test("a failed evidence file does not stop later files or report overall success", async () => {
  const b = browser(true);
  b.element("input").value = "VM-APP01 WIN/2022";
  b.read(`closureEvidenceFiles=[{name:"bad.pdf",type:"application/pdf"},{name:"good.pdf",type:"application/pdf"}];extractPdfEvidenceText=async file=>{if(file.name==="bad.pdf")throw Error("Falha simulada");return "VM-APP01 Complete All Patches Applied";};`);
  await b.read("analyzeClosureEvidenceStatus()");
  assert.equal(b.read("closureEvidenceFiles[1].ocrAnalyzed"), true);
  assert.equal(b.read("closureEvidenceFiles[0].ocrError"), "Falha simulada");
  assert.equal(b.element("closureStatus").value, "Concluída com ressalvas");
  assert.match(b.element("closureOcrFeedback").textContent, /1 falha\(s\).*1\/1 VM/);
  assert.match(b.element("closureEvidenceList").innerHTML, /Falha simulada/);
});

test("image OCR retries sparse segmentation when the first pass misses scope rows", async () => {
  const b = browser(true);
  b.element("input").value = "VM-APP01 WIN/2022";
  b.context.modes = [];
  b.read(`closureEvidenceFiles=[{name:"table.png",type:"image/png",dataUrl:"source"}];runTesseractRecognize=async (source,progress,mode=6)=>{modes.push(mode);return {data:{text:mode===6?"unreadable":"VM-APP01 Complete All Patches Applied"}};};`);
  await b.read("analyzeClosureEvidenceStatus()");
  assert.deepEqual(b.context.modes, [6,11]);
  assert.equal(b.read("getClosurePayload().servers[0].result"), "Complete, All Patches Applied");
});

test("Installing tables accept letter-only SVR names and unique S/5 and transposed OCR aliases", () => {
  const b = browser(true);
  b.element("input").value = "SVR-SE-HMG WIN/2016\nSVR-APP-WAP WIN/2016\nSVR-DB-HMG WIN/2022";
  b.read(`closureEvidenceFiles=[{type:"image/png",ocrAnalyzed:true,ocrText:"SVR-5E-HMG.example.local Windows Server 2016 Installing Installing Yes\\nSRV-APP-WAP.example.local Windows Server 2016 Installing Installing Yes\\nSVR-DB-HMG.example.local Windows Server 2022 Installing Installing Yes"}];generateClosure();`);
  const servers = b.read("getClosurePayload().servers");
  assert.equal(servers.length,3);
  assert(servers.every(s=>s.result === "Installing - instalacao em andamento"));
  assert(!b.read("getClosurePayload().allServersEvidencedSuccessfully"));
  assert.equal(b.read("getClosurePayload().status"), "Concluída com ressalvas");
  assert(b.element("closureEmailText").innerHTML.includes("Installing - instalação em andamento"));
  assert(b.read("buildClosureReportHtml()").includes("Installing - instalacao em andamento"));
});

test("OCR row reconstruction does not duplicate word sources or merge adjacent short rows", () => {
  const b = browser();
  const words = [{text:"VM-APP01",bbox:{x0:10,y0:10,y1:20}}, {text:"Complete",bbox:{x0:100,y0:10,y1:20}},
    {text:"VM-APP02",bbox:{x0:10,y0:21,y1:31}}, {text:"Installing",bbox:{x0:100,y0:21,y1:31}}];
  b.context.ocrFixture = {data:{words,blocks:[{paragraphs:[{lines:[{words}]}]}]}};
  assert.equal(b.read("buildStructuredOcrText(ocrFixture)"), "VM-APP01 Complete\nVM-APP02 Installing");
});

test("wide Tanium table correlates ten FQDNs with their own detailed success statuses", async () => {
  const b = browser(true);
  const names = Array.from({length:10}, (_, i) => `SRV-TEST-APP${String(i + 1).padStart(2, "0")}`);
  const word = (text,x,y) => ({text,bbox:{x0:x,y0:y,y1:y+12}});
  const header = [word("Computer",12,8),word("Name",72,8),word("Operating",235,8),word("Parent",710,8),
    word("Status",760,8),word("Status",930,8),word("Currently",1120,8)];
  const rows = names.map((name,i) => {
    const y=31+i*23;
    return [word(`${name}.example.test`,30,y),word("Windows",235,y),word("Complete",710,y+6),
      word("Complete,",930,y+7),word("All",980,y+7),word("Patches",999,y+7),word(i === 1 ? "AppIied" : "Applied",1045,y+7),
      word("Yes",1120,y)];
  });
  b.context.tableFixture = {data:{words:[...header,...rows.flat()]}};
  b.element("input").value = names.map(name => `${name} WIN/2022`).join("\n");
  b.element("schedGmud").value = "1234";
  b.read(`closureEvidenceFiles=[{name:"tabela.png",type:"image/png",dataUrl:"source"}];runTesseractRecognize=async()=>tableFixture;`);
  await b.read("analyzeClosureEvidenceStatus()");
  assert.equal(b.element("closureStatus").value,"Concluída com sucesso");
  assert.equal(b.read("getClosurePayload().evidencedSuccessServers.length"),10);
  assert.match(b.element("closureEmailText").innerHTML,/Status final:<\/strong> Concluída com sucesso/);
  assert.match(b.read("buildClosureReportHtml()"),/10 de 10 servidor/);
  assert.doesNotMatch(b.element("closureEmailText").innerHTML,/validar manualmente|validação manual necessária/);

  // A blank detailed cell must not inherit a neighboring VM's result.
  b.context.tableFixture.data.words = [...header, ...rows.flat().filter(word =>
    !(word.bbox.y0 === 31 + 3 * 23 + 7 && word.bbox.x0 >= 930 && word.bbox.x0 < 1120))];
  await b.read("analyzeClosureEvidenceStatus()");
  assert.equal(b.read("getClosurePayload().evidencedSuccessServers.length"),9);
  assert.equal(b.read('getClosurePayload().servers.find(s=>s.name==="SRV-TEST-APP04").evidenceState'),"ocr_unmatched");
  assert.equal(b.element("closureStatus").value,"Concluída com ressalvas");
});

test("a partial Complete prompts a second OCR pass and does not conflict with confirmed application", async () => {
  const b = browser(true);
  b.element("input").value = "VM-APP01 WIN/2022";
  b.context.modes = [];
  b.read(`closureEvidenceFiles=[{name:"table.png",type:"image/png",dataUrl:"source"}];runTesseractRecognize=async (source,progress,mode=6)=>{modes.push(mode);return {data:{text:mode===6?"VM-APP01 Complete":"VM-APP01 Complete, All Patches Applied"}};};`);
  await b.read("analyzeClosureEvidenceStatus()");
  assert.deepEqual(b.context.modes,[6,11]);
  assert(b.read("getClosurePayload().allServersEvidencedSuccessfully"));
  assert.equal(b.read('inferClosureResultFromEvidenceContext("VM-APP01 Download Complete")'),"Download Complete - instalacao nao confirmada");
  assert.equal(b.read('inferClosureStatusFromEvidenceText("Currently Targeted Yes Complete").status'),"Concluída com ressalvas");
  assert.equal(b.read('inferClosureResultFromEvidenceContext("VM-APP01 Complete, Not All Patches Applied")'),"Nao concluido na evidencia");
});

test("ambiguous hostnames can be recovered by the alternate OCR model without accepting unrelated VMs", async () => {
  const b = browser(true);
  b.context.Image = class {};
  b.element("input").value = "VM-APP06 WIN/2022";
  b.context.passes = [];
  b.read(`closureEvidenceFiles=[{name:"table.png",type:"image/png",dataUrl:"source"}];
    preprocessImageForOcr=async (source,variant="contrast")=>variant;
    runTesseractRecognize=async (source,progress,mode=6,alternate=false)=>{
      passes.push([source,mode,alternate]);
      return {data:{text:(alternate?"VM-APP06":"VM-APP0G")+" Complete, All Patches Applied"}};
    };`);
  await b.read("analyzeClosureEvidenceStatus()");
  assert.deepEqual(Array.from(b.context.passes, pass=>Array.from(pass)),[["full",6,false],["smooth",11,false],["color",6,true]]);
  assert(b.read("getClosurePayload().allServersEvidencedSuccessfully"));
});

test("one file hostname cannot borrow a status from a separate evidence file", () => {
  const b = browser();
  b.read(`closureEvidenceFiles=[{type:"image/png",ocrText:"VM-APP01"},{type:"image/png",ocrText:"Complete All Patches Applied"}];`);
  const context = b.read('getServerEvidenceContext(getClosureEvidenceText(), {name:"VM-APP01"}, [{name:"VM-APP01"}])');
  assert.equal(context,"VM-APP01");
  assert.equal(b.read(`inferClosureResultFromEvidenceContext(${JSON.stringify(context)})`), "");
});

test("Windows history correlates a distant console hostname with the installed KB in the GMUD window", async () => {
  const b = browser(true);
  b.read("getRecommendedKbItems = () => [{kb:'KB5143584'}]");
  b.element("input").value = "QA-WINDOWS01 WIN/2022";
  b.element("schedDate").value = "2026-12-15";
  b.element("closureDate").value = "2026-12-16";
  b.context.historyText = [
    "QA-WINDOWS01 Enforce US Keyboard Layout",
    "Settings", "View update history", "Uninstall updates", "Recovery options",
    "Update history", "Quality Updates (13)",
    "Security Update for Windows (KB5143584)", "Successfully installed on 16/12/2026",
    "Cumulative Update (KB5034129)", "Successfully installed on 16/01/2024"
  ].join("\n");
  b.read(`closureEvidenceFiles = [{type:"image/png",dataUrl:"source"}];
    runTesseractRecognize = async () => ({data:{text:historyText}});`);
  await b.read("analyzeClosureEvidenceStatus()");
  assert.match(b.read("getClosurePayload().servers[0].result"), /KB5143584 instalado em 16\/12\/2026/);
  const pdf = b.read("buildClosureReportHtml()");
  assert.match(pdf, /QA-WINDOWS01[\s\S]*KB5143584 instalado/);
  assert.doesNotMatch(pdf, /KB5034129|All Patches Applied/);
  assert.equal(b.read("getClosurePayload().evidencedSuccessServers.length"), 1);
});

test("Matching Windows patch succeeds without date or approval", async () => {
  const b = browser(true);
  b.read("getRecommendedKbItems = () => [{kb:'KB5143584'}]");
  b.element("input").value = "QA-WINDOWS01 WIN/2022";
  b.element("schedDate").value = b.element("closureDate").value = "2026-12-22";
  b.context.historyText = "QA-WINDOWS01\nUpdate history\nWindows (KB5143584)\nSuccessfully installed";
  b.read(`closureEvidenceFiles = [{type:"image/png",dataUrl:"source"}];
    getRecommendedKbItems = () => [{kb:"KB5143584"}];
    runTesseractRecognize = async () => ({data:{text:historyText}});
    window.confirm = () => { throw Error("Unexpected prompt"); };`);
  await b.read("analyzeClosureEvidenceStatus()");
  assert.equal(b.read("getClosurePayload().allServersEvidencedSuccessfully"), true);
  b.read("getRecommendedKbItems = () => [{kb:'KB5143581'}]");
  assert.equal(b.read("getClosurePayload().allServersEvidencedSuccessfully"), false);
});

test("Windows history validates US and Brazilian dates and ignores unrelated components", () => {
  const b = browser(true);
  b.read("getRecommendedKbItems = () => [{kb:'KB5143584'}]");
  b.element("schedDate").value = "2026-12-21";
  b.element("closureDate").value = "2026-12-22";
  for (const date of ["12/21/2026", "21/12/2026"]) {
    b.context.capture = ["QA-WINDOWS01", "Update history",
      "Visual C++ (KB2538242)", "Successfully installed on " + date,
      "Windows (KB5143584)", "Successfully installed on " + date,
      ".NET Framework (KB5139776)", "Successfully installed on " + date].join("\n");
    assert.equal(b.read('[...collectWindowsUpdateEvidence(capture, [{name:"QA-WINDOWS01",os:"Windows Server 2022"}]).values()][0].size'), 1);
    assert.equal(b.read('[...collectWindowsUpdateEvidence(capture, [{name:"QA-WINDOWS01",os:"Windows Server 2022"}]).values()][0].has("KB5143584")'), true);
  }
});

test("Windows update history does not infer a KB from another attachment, a different KB, or an ambiguous capture", () => {
  const b = browser(true);
  b.read("getRecommendedKbItems = () => [{kb:'KB5143584'}]");
  b.element("closureDate").value = "2026-12-16";
  b.context.hosts = [{ os:"Windows Server 2022", name:"QA-WINDOWS01" }, { os:"Windows Server 2022", name:"QA-WINDOWS02" }];
  for (const sample of [
    "QA-WINDOWS01\n\f\nView update history\nKB5143584\nSuccessfully installed on 16/12/2026",
    "QA-WINDOWS01\nView update history\nKB5034129\nSuccessfully installed on 16/12/2026",
    "QA-WINDOWS01\nQA-WINDOWS02\nView update history\nKB5143584\nSuccessfully installed on 16/12/2026",
    "QA-WINDOWS01\nView update history\nKB5143584\nFailed to install on 16/12/2026"
  ]) {
    b.context.sample = sample;
    assert.equal(b.read("collectWindowsUpdateEvidence(sample, hosts).size"), 0);
  }
});

test("Incomplete is never interpreted as Complete or successful closure", () => {
  const b = browser(true);
  b.element("input").value = "VM-APP01 WIN/2022";
  b.read('closureEvidenceFiles=[{type:"image/png",ocrAnalyzed:true,ocrText:"VM-APP01 Incomplete"}];');
  assert.equal(b.read("getClosurePayload().servers[0].result"), "Nao concluido na evidencia");
  assert.equal(b.read("getClosurePayload().allServersEvidencedSuccessfully"),false);
  assert.equal(b.read("getClosurePayload().status"), "Concluída com ressalvas");
});

test("a merged OCR row with two scope hostnames cannot validate either VM", () => {
  const b = browser(true);
  b.element("input").value = "VM-APP01 WIN/2022\nVM-APP02 WIN/2022";
  b.read('closureEvidenceFiles=[{type:"image/png",ocrAnalyzed:true,ocrText:"VM-APP01 VM-APP02 Complete All Patches Applied"}];');
  assert(b.read('getClosurePayload().servers.every(s=>s.evidenceState === "ocr_unmatched")'));
});

test("a replaced attachment set cannot receive stale OCR results and overlapping analyses are ignored", async () => {
  const b = browser();
  let release;
  b.context.delayedText = new Promise(resolve => {release=resolve;});
  b.read('closureEvidenceFiles=[{name:"first.pdf",type:"application/pdf"}];extractPdfEvidenceText=()=>delayedText;');
  const first = b.read("analyzeClosureEvidenceStatus()");
  assert.equal(await b.read("analyzeClosureEvidenceStatus()"),null);
  b.element("closureStatus").value = "UNCHANGED";
  b.read('closureEvidenceFiles=[{name:"replacement.pdf",type:"application/pdf"}];');
  release("VM-APP01 Complete All Patches Applied");
  assert.equal(await first,null);
  assert.equal(b.read("closureEvidenceFiles[0].ocrText"),undefined);
  assert.equal(b.element("closureStatus").value,"UNCHANGED");
  assert.equal(b.read("closureOcrBusy"),false);
});

test("HTML uses shared engine, raw catalog first, and shows current heartbeat with automatic polling", async () => {
  const b = browser();
  const urls = [];
  const current = snapshot(true, true);
  b.context.TaniumKbSync.request = async url => { urls.push(url); return current; };
  b.context.TaniumKbSync.synchronize = async () => { throw new Error("fresh catalog must not trigger direct Microsoft queries"); };
  await b.load();
  assert(urls[0].startsWith("https://raw.githubusercontent.com/renanser-code/multi-apps/main/tanium_kb_catalog.v2.json?t="));
  assert.equal(b.read('KB_CATALOG["2016"].kb'), "KB6000001");
  assert.equal(b.element("kbSyncStatus").className, "kb-sync-status ok");
  assert(b.element("kbSyncStatus").textContent.includes("12/11/2026"));
  assert.equal([...b.timers.values()].at(-1).delay, 15 * 60 * 1000);
  assert.equal(b.element("kbSyncRefresh").disabled, false);
});

test("generated email language uses Brazilian Portuguese without rewriting operational or user-entered values", () => {
  const b=browser(true);
  const title="GMUD 42 - VALIDACAO | ATUALIZACOES DE SEGURANCA";
  const formattedTitle="GMUD 42 - VALIDACAO - ATUALIZACOES DE SEGURANCA";
  const observation="Observacoes originais: nao alterar o codigo VALIDACAO.";
  b.element("onlyPoweredOn").checked=true;
  b.element("schedGmud").value="42";
  b.element("schedGmudTitle").value=title;
  b.element("input").value="SV-NAO-01 192.0.2.1 WIN/2022";
  b.element("closureObservations").value=observation;
  b.element("closureDate").value="2026-10-21";
  b.element("closureTime").value="23:00";
  b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"SV-NAO-01",IP:"192.0.2.1",Customer:"VALIDACAO",SO:"Windows Server 2022",Status:"ON"}];closureEvidenceFiles=[{name:"evidencia-original.png",type:"image/png",ocrAnalyzed:true,ocrText:"SV-NAO-01 Pending Restart"}];generate();generateClosure();');
  const opening=b.element("emailText").innerHTML;
  const closure=b.element("closureEmailText").innerHTML;
  for(const output of [opening,closure]) {
    assert(output.includes(formattedTitle));
    assert(output.includes("SV-NAO-01"));
    assert(output.includes("Cliente: VALIDACAO"));
    assert(output.includes("Em caso de dúvidas, estamos à disposição."));
  }
  assert(closure.includes("21/10/2026 às 23:00"));
  assert(closure.includes("reinício necessário"));
  assert(closure.includes("Observações finais"));
  assert(closure.includes("Evidências de encerramento"));
  assert(closure.includes(observation));
  b.element("closureObservations").value="";
  b.read("generateClosure()");
  assert(b.element("closureEmailText").innerHTML.includes("Sem observações adicionais."));
});

test("four registered VISA critical VMs retain alerts without exposing hostnames or IPs in client emails", () => {
  const b=browser(true);
  const names=["VISA009","VISA010","VISA007","VISA008"];
  const records=names.map((name,i)=>({HostName:name.toLowerCase()+".example.test",IP:`192.0.2.${i+1}`,Customer:"VISA",SO:"Windows Server 2022",Status:"Ligada"}));
  b.element("onlyPoweredOn").checked=true;
  b.element("input").value=records.map(r=>`${r.HostName} ${r.IP}`).join("\n");
  b.read(`isCmdbLoaded=true;cmdbDatabase=${JSON.stringify(records)};generate();generateClosure();`);
  for(const name of names) {
    assert.match(b.read(`getMonitoredVmAlertByName(${JSON.stringify(name.toLowerCase()+".example.test")}).type`),/Critica/);
    for(const output of [b.element("emailText").innerHTML,b.element("closureEmailText").innerHTML]) {
      assert(!output.toLowerCase().includes(name.toLowerCase()));
      for (const record of records) assert(!output.includes(record.IP));
    }
    assert(b.read("buildClosureReportHtml()").toLowerCase().includes(name.toLowerCase()));
  }
  assert(b.element("emailText").innerHTML.includes("VMs críticas: 4"));
  assert(b.element("closureEmailText").innerHTML.includes("VMs críticas: 4"));
  assert(!/omitido/i.test(b.element("closureEmailText").innerHTML));
  assert(b.read("buildClosureReportHtml()").includes("[VM CRITICA]"));
  assert(b.element("scopeTableBody").innerHTML.includes("Crítica"));
  assert.equal(b.read('getVmCriticalClassification("VISA011")'),"");
});

test("VISA emails and scheduling script hide hostnames, IPs, and evidence filenames", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("schedGmud").value="758";
  b.element("schedGmudTitle").value="GMUD 758 - VISA-HYPERATIVA | 3ª ONDA - VISA035";
  b.element("schedDate").value="2026-10-20";
  b.element("schedTime").value="23:00";
  b.element("input").value="VISA035 192.0.2.1 WIN/2022\nSVR-SQL01 192.0.2.2 WIN/2022";
  b.element("closureObservations").value="VISA035.visabrasil.local e SVR-SQL01 validados. Reinicio pendente em VISA035. IP 192.0.2.1.";
  b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"VISA035",Customer:"VISA-HYPERATIVA",IP:"192.0.2.1",SO:"Windows Server 2022",Status:"ON"},{HostName:"SVR-SQL01",Customer:"VISA-HYPERATIVA",IP:"192.0.2.2",SO:"Windows Server 2022",Status:"ON"}];closureEvidenceFiles=[{name:"VISA035-SVR-SQL01.png",type:"image/png",ocrAnalyzed:true,ocrText:"VISA035 Complete All Patches Applied\\nSVR-SQL01 Pending Restart"}];generate();generateClosure();');
  for(const output of [b.element("emailText").innerHTML,b.element("closureEmailText").innerHTML,b.read("buildSchedulingScript()")]) {
    for(const forbidden of ["VISA035","SVR-SQL01","192.0.2.1","192.0.2.2"]) assert(!output.toUpperCase().includes(forbidden), forbidden);
    assert(output.includes("VISA-HYPERATIVA"));
  }
  assert(b.element("emailText").innerHTML.includes("VMs prioritárias da 3ª onda VISA: 1"));
  assert(b.element("closureEmailText").innerHTML.includes("Reinício pendente: 1"));
  assert(b.element("closureEmailText").innerHTML.includes("evidência de sucesso: 1"));
  assert(!/omitido/i.test(b.element("closureEmailText").innerHTML));
  assert(!b.element("closureEmailText").innerHTML.includes("VISA035-SVR-SQL01.png"));
  assert(b.element("closureEmailText").innerHTML.includes("1 arquivo(s)"));
  assert(b.element("windowsHostnameRegex").value.includes("VISA035"));
  assert(b.read("getClosurePayload().servers[0].name").includes("VISA035"));
  assert(b.read("buildClosureReportHtml()").includes("VISA035"));
  const report=b.read("buildClosureReportHtml()");
  for(const expected of ["192.0.2.1","192.0.2.2","SVR-SQL01","Pending Restart","VISA035-SVR-SQL01.png","Reinicio pendente em VISA035"]) assert(report.includes(expected),expected);
  assert(report.includes("<th>IP</th>"));
  assert(!/omitido/i.test(report));
});

test("VISA closure summary never claims success without evidence and PDF keeps unregistered host and IP", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("schedGmudTitle").value="GMUD XXX - VISA | Atualização de Segurança";
  b.element("input").value="VISA099 192.0.2.99 WIN/2022";
  b.element("closureStatus").value="Concluída com sucesso";
  b.element("closureObservations").value="VISA099: verificar 192.0.2.99.";
  b.read('isCmdbLoaded=true;cmdbDatabase=[];generateClosure();');
  let email=b.element("closureEmailText").innerHTML;
  assert(email.includes("Concluída com ressalvas"));
  assert(email.includes("evidência de sucesso: 0"));
  assert(!/omitido|VISA099|192\.0\.2\.99/i.test(email));
  assert(b.read("buildClosureReportHtml()").includes("192.0.2.99"));
  assert(b.read("buildClosureReportHtml()").includes("VISA099: verificar"));
  b.read('closureEvidenceFiles=[{name:"VISA099.png",type:"image/png",size:10,ocrAnalyzed:true,ocrText:"VISA099 Complete All Patches Applied"}];generateClosure();');
  email=b.element("closureEmailText").innerHTML;
  assert(email.includes("Concluída com sucesso"));
  assert(email.includes("evidência de sucesso: 1"));
  assert(!/omitido|VISA099|192\.0\.2\.99/i.test(email));
});

test("VISA customer detection works for non-VISA hostnames and non-VISA emails remain unchanged", () => {
  for(const client of ["VISA-HYPERATIVA","VISA","HYPERATIVA","LIOTECNICA"]) {
    const b=browser(true);
    b.element("onlyPoweredOn").checked=true;
    b.element("input").value="SVR-DB01 192.0.2.1 WIN/2022";
    b.element("closureClient").value="VISA"; // stale manual field must not override verified non-VISA customer
    b.read(`isCmdbLoaded=true;cmdbDatabase=[{HostName:"SVR-DB01",Customer:${JSON.stringify(client)},IP:"192.0.2.1",SO:"Windows Server 2022",Status:"ON"}];generate();generateClosure();`);
    for(const output of [b.element("emailText").innerHTML,b.element("closureEmailText").innerHTML]) {
      assert.equal(output.includes("SVR-DB01"),client === "LIOTECNICA");
      assert.equal(output.includes("192.0.2.1"),client === "LIOTECNICA");
    }
  }
});

test("CMDB Server 2008 R2 conflicting with WIN/2022 stays out of deployment targets", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("input").value="SV-LEGACY-01 192.0.2.10 WIN/2022\nSV-CURRENT-01 192.0.2.11 WIN/2022";
  b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"SV-LEGACY-01",IP:"192.0.2.10",Status:"ON",SO:"Microsoft Windows Server 2008 R2"},{HostName:"SV-CURRENT-01",IP:"192.0.2.11",Status:"ON",SO:"Microsoft Windows Server 2022"}];generate();');
  const data=b.read("processInput()");
  assert.deepEqual(Array.from(data.hostnames),["SV-CURRENT-01"]);
  assert.deepEqual(Array.from(data.ips),["192.0.2.11"]);
  assert.match(b.element("vmsList").innerHTML,/SO informado na GMUD: Windows Server 2022; CMDB: Windows Server 2008/);
  assert.match(b.element("emailText").innerHTML,/Windows Server 2008\/2008 R2 - Fora do deploy até validação/);
  assert.equal(b.read('detectWindowsServer2008("SV-WIN-2008 WIN/2022")'),false);
  b.element("input").value="SV-LEGACY-01 192.0.2.10 WIN/2022";
  assert.equal(b.read("suggestKBs(getOsDetectionLines(processInput()), false).length"),0);
});

test("CMDB Linux is not classified as Windows when GMUD says WIN/2022", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("input").value="SV-AD-LNX01 192.0.2.10 WIN/2022\nSV-WINDOWS01 192.0.2.11 WIN/2022";
  b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"SV-AD-LNX01",IP:"192.0.2.10",Status:"ON",SO:"Debian GNU/Linux 12"},{HostName:"SV-WINDOWS01",IP:"192.0.2.11",Status:"ON",SO:"Microsoft Windows Server 2022"}];generate();');
  assert.match(b.element("linuxHostnameRegex").value,/SV-AD-LNX01/);
  assert.match(b.element("linuxIpRegex").value,/192\.0\.2\.10/);
  assert.doesNotMatch(b.element("windowsHostnameRegex").value,/SV-AD-LNX01/);
  assert.match(b.element("windowsHostnameRegex").value,/SV-WINDOWS01/);
  assert.equal(b.element("linuxMachineCount").innerText,1);
  assert.match(b.element("emailText").innerHTML,/Debian GNU\/Linux 12/);
  assert.match(b.element("vmsList").innerHTML,/SO informado na GMUD: Windows Server 2022; CMDB: Debian Linux/);
  b.element("input").value="SV-AD-LNX01 192.0.2.10 WIN/2022";
  assert.equal(b.read("suggestKBs(getOsDetectionLines(processInput()), false).length"),0);
});

test("GMUD import keeps standalone digit-suffix hosts, Unicode spacing and long server rows", () => {
  const b=browser(true);
  const rows=["VISA028-5","VISA028-6","VISA047-C","REDIS-CLUSTER-07",
    "VISA026-2\u2002\u2002192.0.2.1\u2002WIN/2022 "+ "observacao ".repeat(30)];
  b.context.mailFixture=["HOSTNAME: IP: SO:",...rows,...rows,"LINUX","Windows Server 2022",
    "https://teams.microsoft.com/meet/example","Qui, 19/11/2026, 22:00"].join("\n");
  const extracted=b.read("extractGmudServerLines(mailFixture)");
  assert.deepEqual(Array.from(extracted),rows.map(row => row.trim()));
  b.element("input").value=extracted.join("\n");
  b.element("onlyPoweredOn").checked=true;
  b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"VISA028-5",IP:"192.0.2.5",SO:"Windows Server 2022",Status:"ON"},{HostName:"VISA028-6",IP:"192.0.2.6",SO:"Windows Server 2022",Status:"OFF"},{HostName:"VISA047-C",IP:"192.0.2.7",SO:"Windows Server 2022",Status:"ON"},{HostName:"REDIS-CLUSTER-07",IP:"192.0.2.8",SO:"Debian Linux",Status:"ON"},{HostName:"VISA026-2",IP:"192.0.2.1",SO:"Windows Server 2022",Status:"ON"}];generate();');
  const data=b.read("processInput()");
  assert.equal(data.activeVMs.length,4);
  assert.equal(data.offlineVMs.length,1);
  assert(!Array.from(data.hostnames).includes("VISA028-6"));
  assert(b.element("linuxHostnameRegex").value.includes("REDIS-CLUSTER-07"));
});

test("selecting another evidence batch preserves prior files and OCR without duplicating reselected files", () => {
  const b=browser(true);
  b.context.batchOne=[{name:"one.png",type:"image/png",size:100,lastModified:1}];
  b.context.batchTwo=[{name:"two.png",type:"image/png",size:200,lastModified:2}];
  b.read('handleClosureEvidenceFiles(batchOne);closureEvidenceFiles[0].ocrText="VM-APP01 Complete All Patches Applied";closureEvidenceFiles[0].ocrAnalyzed=true;handleClosureEvidenceFiles(batchTwo);handleClosureEvidenceFiles(batchOne);');
  assert.equal(b.read("closureEvidenceFiles.length"),2);
  assert.equal(b.read("closureEvidenceFiles[0].ocrAnalyzed"),true);
  assert(b.read("getClosureEvidenceText()").includes("VM-APP01"));
  assert.equal(b.read("getClosureEvidenceAnalysisState().hasPending"),true);
  b.read("clearClosureEvidence()");
  assert.equal(b.read("closureEvidenceFiles.length"),0);
});

test("similar real hostnames are not silently equated and partial OCR never claims update failure", () => {
  const b=browser(true);
  b.element("input").value="VM-HAPP004 WIN/2022\nVM-APP025 WIN/2022\nVM-DBS003 WIN/2022";
  b.read('closureEvidenceFiles=[{name:"complement.png",type:"image/png",ocrAnalyzed:true,ocrText:"VM-PAPP004 Complete All Patches Applied\\nVM-APP025 Complete All Patches Applied\\nVM-DBS003 Not Applicable"}];generateClosure();updateClosureEvidenceList();');
  const servers=b.read("getClosurePayload().servers");
  assert.equal(servers[0].evidenceState,"ocr_unmatched");
  assert.equal(servers[1].result,"Complete, All Patches Applied");
  assert.equal(servers[2].result,"Not Applicable - nao aplicavel");
  for(const output of [b.element("closureEmailText").innerHTML,b.read("buildClosureReportHtml()")]) {
    assert(!output.includes("devem ser tratados como nao atualizados"));
    assert(!output.includes("Nao evidenciado no encerramento"));
    assert(output.includes("validar manualmente"));
  }
  assert(b.element("closureEvidenceList").innerHTML.includes("2/3 VMs do escopo correlacionadas"));
  assert(b.element("closureEvidenceList").innerHTML.includes("VM-PAPP004"));
});

test("only OCR-like confusions and repeated zeroes are accepted as automatic aliases", () => {
  const b=browser();
  for(const [a,c] of [["VM-APP001","VM-APPO01"],["VM-PDC001N","VM-PDCOO01N"],["SVR-WEB-HMG","SRV-WEB-HMG"]]) {
    assert(b.read(`isSafeEvidenceAlias(${JSON.stringify(a)},${JSON.stringify(c)})`));
  }
  for(const [a,c] of [["VM-HAPP004","VM-PAPP004"],["VM-APP019","VM-APP018"],["VM-APP016","VM-APP0G16"]]) {
    const enriched=b.read(`enrichEvidenceTextWithFuzzyServerAliases(${JSON.stringify(c+" Complete All Patches Applied")},[{name:${JSON.stringify(a)}}])`);
    assert(!enriched.includes(a));
  }
});

test("registered database VMs are highlighted in both client emails and the report only when ON", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  const names=["BRSAOENGADCT01","BRSAOENGDBS03","VWCSC018"];
  const records=names.map((name,i)=>({HostName:name+".example.test",IP:`192.0.2.${i+1}`,Customer:"TEST",Status:"Ligada",SO:"Windows Server 2022"}));
  b.element("input").value=records.map(r=>`${r.HostName} ${r.IP}`).join("\n");
  b.read(`isCmdbLoaded=true;cmdbDatabase=${JSON.stringify(records)};generate();generateClosure();`);
  for(const name of names) {
    assert.match(b.read(`getMonitoredVmAlertByName(${JSON.stringify(name)}).type`),/Banco de Dados/);
    assert(b.element("monitoredVmAlerts").innerHTML.includes(name));
    for(const output of [b.element("emailText").innerHTML,b.element("closureEmailText").innerHTML,b.read("buildClosureReportHtml()")]) {
      assert.match(output,new RegExp(`${name}(?:\\.example\\.test)?(?:</strong>)? <strong[^>]*>\\[BANCO DE DADOS\\]`));
    }
  }
  b.read('cmdbDatabase.forEach(r=>r.Status="Desligada");generate();generateClosure();');
  for(const name of names) assert(!b.element("emailText").innerHTML.includes(name));
});

test("full GMUD name is standardized in opening, closure, report and scheduling subject", () => {
  const b=browser(true);
  const title="GMUD 1007 - LIOTECNICA - 1ªONDA ATUALIZAÇÕES DE SEGURANÇA.";
  b.element("gmudEmailRaw").value="Estou organizando a reuniao para acompanhamento da GMUD 1007 - LIOTECNICA | 1ªONDA ATUALIZAÇÕES DE SEGURANÇA, em que sera aplicado conforme cronograma.\nVM-APP01 192.0.2.1 WIN/2022";
  b.read("parseGmudEmail();generateClosure();");
  assert.equal(b.element("schedGmudTitle").value,title);
  assert.equal(b.element("previewGmud").textContent,title);
  assert(b.element("emailText").innerHTML.includes(`referentes à ${title.slice(0,-1)}, conforme`));
  assert(b.element("closureEmailText").innerHTML.includes(`Encerramento da ${title}<br>`));
  assert.equal(b.read('formatGmudName("QA | TESTE...")'),"QA - TESTE.");
  assert(b.read("buildClosureReportHtml()").includes(title));
  b.element("schedDate").value="2026-10-19";
  b.element("schedTime").value="23:00";
  assert(b.read("buildSchedulingScript()").includes(`Início das atividades - ${title}`));
});

test("subject ending with the GMUD number keeps the full activity name in both emails and PDF", () => {
  const b=browser(true);
  b.element("gmudEmailRaw").value="Assunto: CLIENTE TESTE | ATUALIZAÇÃO DE SEGURANÇA 2ª ONDA | GMUD 1265\nHOSTNAME: IP: SO:\nVM-APP01 192.0.2.1 WIN/2022";
  b.read("parseGmudEmail();generateClosure();");
  const title="GMUD 1265 - CLIENTE TESTE - ATUALIZAÇÃO DE SEGURANÇA 2ª ONDA.";
  assert.equal(b.element("schedGmudTitle").value,title);
  assert(b.element("emailText").innerHTML.includes(title.slice(0,-1)));
  assert(b.element("closureEmailText").innerHTML.includes(title));
  assert(b.read("buildClosureReportHtml()").includes(title));
  b.element("schedDate").value="2026-12-03";b.element("schedTime").value="22:00";
  assert(b.read("buildSchedulingScript()").includes(title));
  assert.equal(b.read('extractFullGmudName("Estou organizando a reunião para a GMUD 1265", "1265")'),"");
  assert.equal(b.read('extractFullGmudName("OUTRO CLIENTE | SEGURANÇA | GMUD 1266", "1265")'),"");
});

test("Outlook invitation displays the main GMUD start and end of an overnight range", () => {
  const b = browser(true);
  b.element("gmudEmailRaw").value = [
    "CLIENTE EXEMPLO | ATUALIZAÇÕES DE SEGURANÇA - GMUD 1111 \uE508",
    "\uE508",
    "Qua, 09/12/2026, 19:00 a Qui, 10/12/2026, 03:30",
    "OUTRO CLIENTE | ATUALIZAÇÕES DE SEGURANÇA - GMUD 2222",
    "01/12/2026 11:30",
    "GRUPO-NOC;",
    "HOSTNAME: IP: SO:",
    "VM-APP01\u2002\u2002192.0.2.1\u2002WIN/2022"
  ].join("\r\n");
  b.read("parseGmudEmail();generateClosure();");
  const title = "GMUD 1111 - CLIENTE EXEMPLO - ATUALIZAÇÕES DE SEGURANÇA.";
  assert.equal(b.element("schedGmud").value, "1111");
  assert.equal(b.element("schedGmudTitle").value, title);
  assert.equal(b.element("schedDate").value, "2026-12-09");
  assert.equal(b.element("schedTime").value, "19:00");
  assert.equal(b.element("previewDatetime").textContent, "09/12/2026 às 19:00");
  assert.equal(b.element("previewEndDatetime").textContent, "10/12/2026 às 03:30");
  assert.match(b.element("previewServers").textContent, /VM-APP01/);
  assert(!b.element("previewServers").textContent.includes("GRUPO-NOC"));
  assert(b.element("emailText").innerHTML.includes(title.slice(0,-1)));
  assert(b.element("closureEmailText").innerHTML.includes(title));
  assert(b.read("buildClosureReportHtml()").includes(title));
});

test("GMUD end preview handles time-only ranges and never reuses an unrelated date or previous end", () => {
  const b = browser(true);
  b.element("closureDate").value = "2026-12-28";
  b.element("closureTime").value = "09:45";
  const cases = [
    ["Seg, 21/12/2026, 22:00 até 23:15", "21/12/2026 às 23:15"],
    ["Qui, 31/12/2026, 22:00 - 01:15", "01/01/2027 às 01:15"],
    ["Seg, 21/12/2026, 22:00 a Dom, 20/12/2026, 01:15", "(não encontrado)"],
    ["Seg, 21/12/2026, 22:00\nOutra mudança: 22/12/2026 às 11:00", "(não encontrado)"]
  ];
  for (const [schedule, expected] of cases) {
    b.element("gmudEmailRaw").value = "QA | ATUALIZAÇÕES DE SEGURANÇA - GMUD 1111\n" + schedule;
    b.read("parseGmudEmail()");
    assert.equal(b.element("previewEndDatetime").textContent, expected);
    assert.equal(b.element("closureDate").value, "2026-12-28");
    assert.equal(b.element("closureTime").value, "09:45");
  }
});

test("optional GMUD title allows opening, closure and scheduling without inventing a title", () => {
  const b=browser(true);
  b.element("schedGmud").value="1058";
  b.element("schedGmudTitle").value="";
  b.element("input").value="VM-APP01 WIN/2022";
  b.element("schedDate").value="2026-11-05";
  b.element("schedTime").value="23:00";
  b.read("generate();generateClosure();");
  assert(b.element("emailText").innerHTML.includes("referentes à GMUD 1058, conforme"));
  assert(b.element("closureEmailText").innerHTML.includes("Encerramento da GMUD 1058."));
  assert(b.read("buildSchedulingScript()").includes("Início das atividades - GMUD 1058"));
});

test("mismatched complete GMUD name never silently generates number-only client emails", () => {
  const b=browser(true);
  b.element("schedGmud").value="1008";
  b.element("schedGmudTitle").value="GMUD 1007 - CLIENTE | 1ªONDA";
  b.element("input").value="VM-APP01 WIN/2022";
  b.read("generate();generateClosure();");
  assert(b.element("emailText").innerHTML.includes("GMUD 1008 - [NOME COMPLETO PENDENTE]"));
  assert(b.element("closureEmailText").innerHTML.includes("GMUD 1008 - [NOME COMPLETO PENDENTE]"));
  assert(b.element("emailText").innerHTML.includes("VM-APP01"));
  assert(!b.element("emailText").innerHTML.includes("GMUD 1007"));
  assert.equal(b.read("buildSchedulingScript()"),null);
});

test("a mail body without number or dates still renders both drafts and clears old scheduling metadata", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("schedGmud").value="1007";
  b.element("schedGmudTitle").value="GMUD 1007 - CLIENTE ANTIGO";
  b.element("schedDate").value="2026-12-03";b.element("schedTime").value="22:00";
  b.element("gmudEmailRaw").value="Olá, pessoal!\nEstou organizando a GMUD DE ATUALIZAÇÕES PATCHES DE SEGURANÇA\nHOSTNAME: IP: SO:\nVM-APP01 192.0.2.1 WIN/2016\nVM-APP02 192.0.2.2 WIN/2016\nPATCHES DISPONIBILIZADOS\nKB5131291";
  b.read("parseGmudEmail();generateClosure();");
  for(const id of ["schedGmud","schedGmudTitle","schedDate","schedTime"])assert.equal(b.element(id).value,"");
  for(const id of ["emailText","closureEmailText"]){
    assert(b.element(id).innerHTML.includes("GMUD [NÚMERO PENDENTE]"));
    assert(b.element(id).innerHTML.includes("VM-APP01"));
    assert(!b.element(id).innerHTML.includes("CLIENTE ANTIGO"));
  }
  assert.equal(b.read("buildSchedulingScript()"),null);
  assert.equal(b.read('processInput().manualEntries.filter(e => e.hostname).length'),2);
  assert(!b.element("emailText").innerHTML.includes('<strong>KB5131291</strong>'));
  assert(b.element("emailText").innerHTML.includes('IP: 192.0.2.1'));
  assert.equal(b.read('extractFullGmudName("GMUD - TITULO SEM NUMERO", "")'),"");
});

test("manual full GMUD title escapes HTML and PowerShell quotes", () => {
  const b=browser(true);
  b.element("schedGmud").value="1007";
  b.element("schedGmudTitle").value="GMUD 1007 - D'CLIENTE | <script>alert(1)</script>";
  b.element("schedDate").value="2026-10-19";
  b.element("schedTime").value="23:00";
  b.read("generate();generateClosure();");
  assert(!b.element("emailText").innerHTML.includes("<script>"));
  assert(b.element("closureEmailText").innerHTML.includes("&lt;script&gt;"));
  assert(b.read("buildSchedulingScript()").includes("D''CLIENTE"));
});

test("pattern includes the complete GMUD while deploy eligibility excludes OFF and retired VMs", () => {
  assert.match(html, /id="onlyPoweredOn" checked disabled/);
  const b = browser(true);
  b.element("onlyPoweredOn").checked=true;
  const records=[
    {HostName:"VM-ON01",IP:"192.0.2.1",SO:"Windows Server 2022",Status:"ON"},
    {HostName:"VM-LIN01",IP:"192.0.2.2",SO:"Debian Linux",Status:"Ligada"},
    {HostName:"VM-SQL-OFF01",IP:"192.0.2.3",SO:"Windows Server 2012",Status:"OFF"},
    {HostName:"VM-RET01",IP:"192.0.2.4",SO:"Windows Server 2025",Status:"Descontinuada"}
  ];
  b.element("input").value=records.map(r=>`${r.HostName} ${r.IP}`).join("\n")+"\nVM-MISS01 192.0.2.5";
  b.read(`isCmdbLoaded=true;cmdbDatabase=${JSON.stringify(records)};generate();generateClosure();`);
  assert.equal(b.read("processInput().hostnames.length"),3);
  assert.equal(b.read("getClosurePayload().servers.length"),3);
  for(const output of [b.element("emailText").innerHTML,b.element("closureEmailText").innerHTML,b.read("buildClosureReportHtml()")]) {
    for(const record of records.slice(2)) assert(!output.includes(record.HostName));
    assert(output.includes("VM-MISS01"));
    assert(/sem confirmação no CMDB/i.test(output));
    assert(output.includes("VM-ON01"));
  }
  assert(!b.element("cmdbCopyResult").value.includes("VM-MISS01"));
  assert.equal(b.read("getMonitoredVmAlerts(processInput()).length"),0);
  assert(!b.element("emailText").innerHTML.includes("2012"));
  assert(b.element("windowsHostnameRegex").value.includes("VM-ON01"));
  assert(b.element("windowsHostnameRegex").value.includes("OFF"));
  assert(b.element("linuxHostnameRegex").value.includes("VM-LIN01"));
  assert(!b.element("vmsList").innerHTML.includes("VM-SQL-OFF01"));
  assert(b.element("scopeTableBody").innerHTML.includes("VM-SQL-OFF01"));
  b.read('cmdbDatabase=[];generate();');
  assert.equal(b.read("processInput().hostnames.length"),5);
  assert(b.element("emailText").innerHTML.includes("VM-MISS01"));
  assert(b.read("buildClosureReportHtml()").includes("VM-MISS01"));
});

test("missing CMDB targets use declared Windows/Linux without guessing an unknown OS", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("input").value=[
    "VM-NEW-WIN01 192.0.2.10 WIN/2022",
    "VM-NEW-LIN01 192.0.2.11 Debian Linux",
    "VM-UNKNOWN01",
    "VM-OLD01 WIN/2008 R2",
    "VM-OLD02 WIN/2012",
    "VM-OFF01 WIN/2022"
  ].join("\n");
  b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"VM-OFF01",Status:"OFF",SO:"Windows Server 2022"}];generate();');
  assert(b.element("windowsHostnameRegex").value.includes("VM-NEW-WIN01"));
  assert(b.element("linuxHostnameRegex").value.includes("VM-NEW-LIN01"));
  assert(b.element("hostnameRegex").value.includes("VM-UNKNOWN01"));
  for(const id of ["windowsHostnameRegex","linuxHostnameRegex"]) assert(!b.element(id).value.includes("VM-UNKNOWN01"));
  for(const name of ["VM-OLD01","VM-OLD02","VM-OFF01"]) assert(b.element("hostnameRegex").value.includes(name));
  assert.equal(b.element("windowsMachineCount").innerText,4);
  assert.equal(b.element("linuxMachineCount").innerText,1);
  assert(b.read("processInput().unknownVMs.every(vm => vm.unmatched)"));
  assert(!b.read("getClosurePayload().allServersEvidencedSuccessfully"));
});

test("only unknown names are resolved by unique IP, known names with different IP remain unconfirmed", () => {
  const b = browser(true);
  b.element("onlyPoweredOn").checked = true;
  b.element("gmudEmailRaw").value = [
    "GMUD 1234 - CLIENTE TESTE | SEGURANÇA",
    "| Hostname | IP | SO |",
    "| alpha | 192.0.2.11 | WIN/2022 |",
    "- **orion** | IP: 192.0.2.12 | Debian Linux",
    "Hostname: NODE-NORTH",
    "IP: 192.0.2.13",
    "Hostname: VM-STACK01",
    "",
    "IP: 192.0.2.21",
    "",
    "SO: Windows",
    "gamma (Cliente: TESTE | IP: 192.0.2.22 | OS: Linux)",
    "VM-ON01 192.0.2.14 WIN/2022",
    "VM-OFF01 192.0.2.15 WIN/2022",
    "VM-LEGACY01 192.0.2.16 WIN/2012",
    "VM-WRONG01 192.0.2.17 WIN/2022",
    "VM-BLANK01 192.0.2.18 WIN/2022",
    "VM-DISAGREE01 192.0.2.19 WIN/2022",
    "VM-RETIRED01 192.0.2.20 WIN/2022"
  ].join("\n");
  b.read("parseGmudEmail();");
  assert.match(b.element("windowsHostnameRegex").value, /alpha/);
  assert.match(b.element("linuxHostnameRegex").value, /orion/);
  assert.match(b.element("windowsIpRegex").value, /192\.0\.2\.21/);
  assert.match(b.element("linuxIpRegex").value, /192\.0\.2\.22/);
  assert.match(b.element("ipRegex").value, /192\.0\.2\.13/);

  const records = [
    ["VM-ON01", "192.0.2.14", "Descontinuada"], ["VM-ON01", "192.0.2.14", "Ligada"],
    ["VM-OFF01", "192.0.2.15", "Desligada"], ["VM-OTHER01", "192.0.2.17", "Ligada"],
    ["VM-BLANK01", "", "Ligada"], ["VM-DISAGREE01", "192.0.2.31", "Ligada"],
    ["VM-RETIRED01", "192.0.2.20", "Descontinuada"]
  ].map(([HostName, IP, Status])=>({HostName, IP, Status, SO:"Windows Server 2022", Customer:"TESTE"}));
  b.read(`isCmdbLoaded=true; cmdbDatabase=${JSON.stringify(records)}; generate(); generateClosure();`);
  const result = b.read("processInput()");
  assert.deepEqual(new Set(result.hostnames), new Set(["alpha", "orion", "NODE-NORTH", "VM-STACK01", "gamma", "VM-ON01", "VM-BLANK01", "VM-OTHER01", "VM-DISAGREE01"]));
  assert.deepEqual(new Set(result.ips), new Set(["192.0.2.11", "192.0.2.12", "192.0.2.13", "192.0.2.14", "192.0.2.17", "192.0.2.18", "192.0.2.19", "192.0.2.21", "192.0.2.22"]));
  assert.deepEqual(new Set(result.unknownVMs.filter(vm=>vm.cmdbConflict).map(vm=>vm.name)), new Set(["VM-DISAGREE01"]));
  assert.match(b.element("gmudReviewItems").innerHTML, /hostname\/IP divergente/);
  assert.match(b.element("emailText").innerHTML, /sem confirmação no CMDB/i);
  assert.match(b.element("closureEmailText").innerHTML, /VM-OTHER01/);
  assert.doesNotMatch(b.element("closureEmailText").innerHTML, /VM-WRONG01|192\.0\.2\.31/);
});

test("CMDB lookup trims outer whitespace and reports IP corrections", () => {
  const b = browser(true);
  b.element("onlyPoweredOn").checked = true;
  b.element("input").value = "  QA-WIN07\u2002\u2002192.0.2.7 WIN/2022  \nQA-APP015 192.0.2.22 WIN/2022";
  b.context.records = [
    { HostName: "\tqa-win07\u00a0", IP: " 192.0.2.7\u2002", Customer: "QA", SO: "Windows Server 2022", Status: "Ligada" },
    { HostName: " QA-PAPP015\u2002", IP: "\t192.0.2.22 ", Customer: "QA", SO: "Windows Server 2022", Status: "Ligada" }
  ];
  b.read("isCmdbLoaded = true; cmdbDatabase = records; generate();");
  assert.equal(b.read("processInput().activeVMs[0].name"), "qa-win07");
  assert.equal(b.read("processInput().ips.join(',')"), "192.0.2.7,192.0.2.22");
  assert.equal(b.read("processInput().activeVMs[1].name"), "QA-PAPP015");
  assert.equal(b.context.records[0].HostName, "\tqa-win07\u00a0");
});

test("all 13 GMUD targets are output with six unique IP corrections", () => {
  const b = browser(true);
  const records = Array.from({ length: 13 }, (_, i) => ({
    HostName: `QA-NODE${i + 1}`, IP: `192.0.2.${i + 1}`, Customer: "QA", SO: "Windows Server 2022", Status: "Ligada"
  }));
  b.element("input").value = records.map((row, i) => `${i < 7 ? row.HostName : "DECLARED" + (i + 1)}\u2002\u2002${row.IP} WIN/2022 VIA VIRTUALIZADOR`).join("\n");
  b.element("onlyPoweredOn").checked = true;
  b.context.records = records;
  b.read("isCmdbLoaded = true; cmdbDatabase = records; generate();");
  assert.equal(b.read("scopeTableRows.length"), 13);
  assert.equal(b.read("processInput().activeVMs.length"), 13);
  assert.equal(b.read("processInput().hostnames.length"), 13);
  assert.equal(b.read("processInput().ips.length"), 13);
  assert.equal(b.read("processInput().ipCorrections.size"), 6);
  for(const id of ["windowsHostnameRegex","emailText","closureEmailText"]){
    const output=id==="windowsHostnameRegex"?b.element(id).value:b.element(id).innerHTML;
    assert.match(output,/QA-NODE8/);
    assert.doesNotMatch(output,/DECLARED8/);
  }
  assert.match(b.element("scopeTableBody").innerHTML, /informado na GMUD: DECLARED8/);
  assert.match(b.element("input").value,/DECLARED8/);

  b.element("input").value = "DECLARED8 192.0.2.8 WIN/2022";
  records.push({ ...records[7], HostName: "OTHER8", Customer: "OTHER" });
  b.read("generate()");
  assert.equal(b.read("processInput().hostnames.join(',')"), "DECLARED8");
  assert.equal(b.read("processInput().activeVMs.length"), 0);
  assert.equal(b.read("applyCmdbHostnameCorrection(0)"), false);
  assert.match(b.element("scopeTableBody").innerHTML, /OTHER8/);
});

test("GMUD private/public columns keep Windows hostnames and use only the private deploy addresses", () => {
  const b = browser(true);
  b.element("onlyPoweredOn").checked = true;
  b.element("gmudEmailRaw").value = [
    "CLIENTE QA | ATUALIZAÇÕES DE SEGURANÇA | GMUD 90001",
    "Qui, 10/12/2026, 23:00 a Sex, 11/12/2026, 01:00",
    "LISTAGEM DE SERVER:",
    "HOSTNAME\u2002\u2002IP PRIVADO\u2002\u2002IP PÚBLICO",
    "cliente-us-windows-infra-hml-2\u2002\u2002192.0.2.2\u2002198.51.100.2",
    "cliente-us-windows-infra-hml-1\u2002\u2002192.0.2.3\u2002198.51.100.3"
  ].join("\n");
  b.read("parseGmudEmail();");
  assert.equal(b.element("schedTime").value, "23:00");
  for (const host of ["cliente-us-windows-infra-hml-2","cliente-us-windows-infra-hml-1"]) {
    assert(b.element("windowsHostnameRegex").value.includes(host));
  }
  assert.equal(b.element("windowsIpRegex").value, b.element("ipRegex").value);
  assert.match(b.element("windowsIpRegex").value, /192\.0\.2\.2.*192\.0\.2\.3/);
  assert.doesNotMatch(b.element("windowsIpRegex").value, /198\.51\.100/);
  assert(b.read('processInput().manualEntries.every(vm=>vm.os === "Windows")'));

  // Some CMDBs have the public address on the same hostname. Keep the requested private address.
  b.read(`isCmdbLoaded=true;cmdbDatabase=[
    {HostName:"cliente-us-windows-infra-hml-2",IP:"198.51.100.2",Status:"Ligada",SO:"Windows Server 2022"},
    {HostName:"cliente-us-windows-infra-hml-1",IP:"192.0.2.3",Status:"Desligada",SO:"Windows Server 2022"}
  ];generate();`);
  assert.equal(b.read("processInput().activeVMs.length"), 1);
  assert.equal(b.read("processInput().offlineVMs.length"), 1);
  assert.equal(b.element("windowsMachineCount").innerText, 2);
  assert.match(b.element("windowsIpRegex").value, /192\.0\.2\.2/);
  assert.match(b.element("windowsIpRegex").value, /192\.0\.2\.3/);
  assert.doesNotMatch(b.element("windowsIpRegex").value, /198\.51\.100/);
  b.read(`cmdbDatabase.push({HostName:"VM-OUTRA01",IP:"192.0.2.2",Status:"Ligada"});generate();`);
  assert.match(b.element("windowsIpRegex").value, /192\.0\.2\.2/);
  assert.match(b.element("windowsIpRegex").value, /192\.0\.2\.3/);
  assert.doesNotMatch(b.element("windowsIpRegex").value, /198\.51\.100/);
  assert.match(b.element("gmudReviewItems").innerHTML,/hostname\/IP divergente/);
});

test("standalone hosts inherit only an unambiguous peer family, never its OS version or power status", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("input").value="VISA026-2 192.0.2.1 WIN/2022\nVISA028-5\nVISA028-6\nVISA047-C\nREDIS-CLUSTER-04 192.0.2.2 LINUX\nREDIS-CLUSTER-07";
  b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"VISA026-2",IP:"192.0.2.1",SO:"Windows Server 2022",Status:"ON"},{HostName:"REDIS-CLUSTER-04",IP:"192.0.2.2",SO:"Debian Linux",Status:"ON"}];generate();');
  for(const name of ["VISA028-5","VISA028-6","VISA047-C"]) assert(b.element("windowsHostnameRegex").value.includes(name));
  assert(b.element("linuxHostnameRegex").value.includes("REDIS-CLUSTER-07"));
  assert.equal(b.element("windowsMachineCount").innerText,4);
  assert.equal(b.element("linuxMachineCount").innerText,2);
  assert.equal(b.read("processInput().inferredOsFamilies.length"),4);
  assert.equal(b.read("processInput().activeVMs.length"),2);
  assert(b.read('processInput().unknownVMs.every(vm => !vm.inputOs)'));
  b.element("input").value="MIX-WIN01 WIN/2022\nMIX-LINUX01 LINUX\nMIX-UNKNOWN01\nUNRELATED01";
  b.read('cmdbDatabase=[];generate();');
  assert(!b.element("windowsHostnameRegex").value.includes("MIX-UNKNOWN01"));
  assert(!b.element("linuxHostnameRegex").value.includes("MIX-UNKNOWN01"));
  assert(!b.element("windowsHostnameRegex").value.includes("UNRELATED01"));
  assert(b.element("hostnameRegex").value.includes("MIX-UNKNOWN01"));
});

test("manual pattern includes declared legacy machines without reporting them as confirmed", () => {
  const b=browser(true);
  b.element("schedGmud").value="1234";
  b.element("schedGmudTitle").value="GMUD 1234 - CLIENTE TESTE | SEGURANÇA";
  b.element("onlyPoweredOn").checked=true;
  b.element("input").value="VWCSC018 192.0.2.1 WIN/2022\nVM-LEGACY01 192.0.2.2 WIN/2012 R2\n192.0.2.3 WIN/2022";
  b.context.currentCatalog=snapshot(true,true);
  b.read('applyKbSnapshot(currentCatalog, "Microsoft automático")');
  b.element("schedDate").value="2026-11-12";
  b.element("schedTime").value="23:00";
  b.read("generate();generateClosure();");
  assert.equal(b.read("processInput().hostnames.length"),0);
  assert.equal(b.read("processInput().ips.length"),0);
  assert.equal(b.element("cleanHostnames").value,"VWCSC018\nVM-LEGACY01");
  assert.equal(b.element("cleanIps").value,"192.0.2.1\n192.0.2.2\n192.0.2.3");
  assert.match(b.element("cleanHostnamesLabel").textContent,/entrada manual/);
  assert.equal(b.element("windowsIpRegex").value,"(192.0.2.1|192.0.2.2|192.0.2.3)");
  assert.equal(b.read("getClosurePayload().servers.length"),3);
  const email=b.element("emailText").innerHTML;
  for (const text of ["VWCSC018","192.0.2.3","sem confirmação","BANCO DE DADOS","2012","KB6000003"]) assert(email.includes(text),text);
  assert(!email.includes("Servidores LIGADOS"));
  assert(!b.element("kbSuggestions").innerHTML.includes("KB6000003"));
  assert(b.read("buildSchedulingScript()").includes("VWCSC018"));
  assert(b.element("closureEmailText").innerHTML.includes("VWCSC018"));
  assert(b.read("buildClosureReportHtml()").includes("VWCSC018"));
  assert.equal(b.read("getClosurePayload().status"),"Concluída com ressalvas");
});

test("closure report correlates attached evidence for a VM absent from CMDB by input IP", async () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("input").value="VM-MISSING01 192.0.2.42 WIN/2022";
  b.read('isCmdbLoaded=true; cmdbDatabase=[{HostName:"OTHER01",Status:"ON"}]; generate();');
  b.read('closureEvidenceFiles=[{name:"evidencia.png",type:"image/png",size:32,dataUrl:"data:image/png;base64,AA==",ocrAnalyzed:true,ocrText:"192.0.2.42 Complete All Patches Applied"}];');
  assert(b.element("emailText").innerHTML.includes("VM-MISSING01"));
  assert.equal(b.read("processInput().ips.length"),1);
  let report;
  let opened=false;
  b.context.window.open=()=>{
    opened=true;
    return {document:{open(){},write(value){report=value;},close(){}},focus(){}};
  };
  const reportPromise=b.read("openClosureReportForPdf()");
  assert(opened, "open the window before awaiting OCR");
  await reportPromise;
  assert.match(report,/VM-MISSING01.*Complete, All Patches Applied/);
  assert(report.includes('src="data:image/png;base64,AA=="'));
  assert(report.includes("evidencia.png"));
  assert.equal(b.read("getClosurePayload().allServersEvidencedSuccessfully"),true);
});

test("an evidence-only report opens without claiming success for an unidentified scope", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.read('closureEvidenceFiles=[{name:"evidencia.pdf",type:"application/pdf",size:32,ocrAnalyzed:true,ocrText:"OTHER01 Complete All Patches Applied"}];');
  const report=b.read("buildClosureReportHtml()");
  assert(report.includes("evidencia.pdf"));
  assert(report.includes("sem um escopo de servidores identificado"));
  assert(!report.includes("100% de sucesso"));
  assert.equal(b.read("getClosurePayload().status"),"Concluída com ressalvas");
});

test("manual VM-prefixed Linux names without digits appear in the email, scope and manual targets", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  const names=["VM-EXAMPLE-DEVELOP","vm-example-homol","vm-example-prod"];
  b.element("input").value=names.map(name=>`${name} LINUX`).join("\n");
  b.read("generate()");
  for (const name of names) {
    assert(b.element("emailText").innerHTML.includes(name));
    assert(b.element("scopeTableBody").innerHTML.includes(name));
  }
  assert.match(b.element("emailText").innerHTML,/Servidores sem confirmação no CMDB/);
  assert.doesNotMatch(b.element("gmudReviewItems").innerHTML,/Nenhum hostname/);
  assert.equal(b.element("cleanHostnames").value,names.join("\n"));
  assert.equal(b.element("linuxHostnameRegex").value,`(${names.join("|")})`);
});

test("opening email remains available with an empty scope or only powered-off VMs", () => {
  for (const connected of [false, true]) {
    const b=browser(true);
    b.element("onlyPoweredOn").checked=true;
    b.element("schedGmud").value="1058";
    b.element("schedGmudTitle").value="";
    b.element("schedDate").value="2026-11-12";
    b.element("schedTime").value="23:00";
    if (connected) {
      b.element("input").value="VM-OFF01 192.0.2.1 WIN/2022";
      b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"VM-OFF01",IP:"192.0.2.1",Status:"OFF"}];');
    }
    b.read("generate()");
    const email=b.element("emailText").innerHTML;
    assert.match(email,/GMUD 1058/);
    assert.match(email,/lista de servidores ainda está em validação/);
    assert.doesNotMatch(email,/Escopo não liberado|VM-OFF01|Patches de segurança que serão aplicados/);
    assert.equal(Boolean(b.element("hostnameRegex").value),connected);
    assert.equal(Boolean(b.element("ipRegex").value),connected);
    assert(b.read("buildSchedulingScript()").includes("lista de servidores ainda está em validação"));
  }
});

test("manual VISA email hides hostnames and IPs without the CMDB", () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("input").value="VISA009 192.0.2.1 WIN/2022\n192.0.2.2 WIN/2022";
  b.read("generate()");
  const email=b.element("emailText").innerHTML;
  assert(email.includes("Servidores sem confirmação: 2"));
  assert(!email.includes("VISA009"));
  assert(!email.includes("192.0.2."));
});

test("a failed or malformed API reload replaces confirmed targets with labeled manual output", async () => {
  for(const malformed of [false,true]) {
    const b=browser(true);
    b.context.console.error=()=>{};
    b.element("onlyPoweredOn").checked=true;
    b.element("input").value="VM-ON01 192.0.2.1 WIN/2022\nVM-MANUAL01 192.0.2.2 WIN/2022";
    b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"VM-ON01",IP:"192.0.2.1",Status:"ON"}];generate();');
    assert(b.element("hostnameRegex").value.includes("VM-ON01"));
    b.context.fetch=async()=>{if(!malformed)throw Error("offline");return {ok:true,json:async()=>({error:"bad"})};};
    await b.read("loadCmdbData()");
    assert.equal(b.read("isCmdbLoaded"),false);
    assert.equal(b.read("processInput().hostnames.length"),0);
    assert(b.element("hostnameRegex").value.includes("VM-ON01"));
    assert.match(b.element("hostnameRegex").value,/VM-MANUAL01/);
    assert.match(b.element("cleanIpsLabel").textContent,/entrada manual/);
    assert(b.element("closureEmailText").innerHTML.includes("Sem confirmação no CMDB"));
  }
});

test("CMDB panel counts and displays only ON records, retaining retired records internally for alias resolution", async () => {
  const b=browser(true);
  b.element("onlyPoweredOn").checked=true;
  b.element("input").value="VM-APP01 192.0.2.1\nVM-OFF01 192.0.2.2\nVM-MISS01";
  const records=[
    {HostName:"VM-APP01",IP:"192.0.2.1",Customer:"TEST",Status:"Descontinuada"},
    {HostName:"VM-APP01_R_24SET",IP:"192.0.2.1",Customer:"TEST",Status:"Ligada"},
    {HostName:"VM-OTHER01",IP:"192.0.2.3",Customer:"TEST",Status:"PoweredOn"},
    {HostName:"VM-OFF01",IP:"192.0.2.2",Status:"Desligada"}
  ];
  b.context.fetch=async()=>({ok:true,json:async()=>records});
  await b.read("loadCmdbData()");
  assert.equal(b.element("cmdbApiStatus").innerText,"Base CMDB carregada! (2 servidores LIGADOS)");
  const list=b.element("vmsList").innerHTML;
  assert(list.includes("VM-APP01_R_24SET"));
  assert(!list.includes("VM-OFF01"));
  assert(!list.includes("VM-MISS01"));
  assert.equal(b.read("cmdbDatabase.length"),4);
  assert.equal(b.read("processInput().activeVMs.length"),1);
});

test("previous-month catalog is not accepted after Patch Tuesday; direct sync refreshes all versions", async () => {
  const b = browser();
  b.context.TaniumKbSync.request = async () => snapshot();
  let calls = 0;
  b.context.TaniumKbSync.synchronize = async () => { calls++; return snapshot(true, true); };
  await b.load();
  assert.equal(calls, 1);
  assert.equal(b.read('KB_CATALOG["2025"].kb'), "KB6000004");
  assert.equal(b.element("kbSyncStatus").className, "kb-sync-status ok");
});

test("on release day a recent previous-month catalog tries the Pages mirror even from a local file", async () => {
  const time = new Date("2026-11-10T17:30:00Z");
  const b = browser(false, time);
  b.context.location = { protocol: "file:", href: "file:///C:/Manuais/gerador_tanium_hostnames_ips_v3.html" };
  const old = snapshot();
  const current = snapshot(true, true);
  for (const data of [old, current]) {
    data.sync.lastSuccessfulAt = data.sync.lastCompleteSuccessAt = time.toISOString();
  }
  const urls = [];
  b.context.TaniumKbSync.request = async url => {
    urls.push(url);
    return url.includes("raw.githubusercontent.com") ? old : current;
  };
  b.context.TaniumKbSync.synchronize = async () => assert.fail("The mirror has the current release");
  await b.load();
  assert.equal(urls.length, 2);
  assert.match(urls[1], /renanser-code\.github\.io/);
  assert.equal(b.read('KB_CATALOG["2025"].kb'), "KB6000004");
  assert.equal(b.element("kbSyncStatus").className, "kb-sync-status ok");
  const fallback = browser(false, time);
  fallback.context.TaniumKbSync.request = async () => old;
  fallback.context.TaniumKbSync.synchronize = async () => old;
  await fallback.load();
  assert.equal(fallback.element("kbSyncStatus").className, "kb-sync-status warning");
  assert.equal([...fallback.timers.values()].at(-1).delay, 60000);
});

test("overlapping requests share one in-flight synchronization", async () => {
  const b = browser();
  let complete;
  let calls = 0;
  b.context.TaniumKbSync.request = () => { calls++; return new Promise(resolve => { complete = resolve; }); };
  const first = b.load();
  const second = b.load();
  assert.equal(first, second);
  assert.equal(calls, 1);
  assert.equal(b.element("kbSyncRefresh").disabled, true);
  complete(snapshot(true, true));
  await first;
});

test("offline failures preserve validated cache and timestamp, warn, retry with backoff, then recover", async () => {
  const b = browser();
  b.stored.set("tanium-kb-catalog-v2", JSON.stringify(snapshot(false, true)));
  b.context.TaniumKbSync.request = async () => { throw new Error("offline"); };
  b.context.TaniumKbSync.synchronize = async () => { throw new Error("offline"); };
  await b.initialize();
  assert.equal(b.read('KB_CATALOG["2022"].kb'), "KB6000003");
  assert.equal(b.read("kbSyncSnapshot.sync.lastSuccessfulAt"), "2026-11-12T10:00:00Z");
  assert.equal(b.element("kbSyncStatus").className, "kb-sync-status warning");
  assert.equal([...b.timers.values()].at(-1).delay, 60000);
  await b.load();
  assert.equal([...b.timers.values()].at(-1).delay, 120000);
  b.context.TaniumKbSync.request = async () => snapshot(true, true);
  await b.load();
  assert.equal(b.element("kbSyncStatus").className, "kb-sync-status ok");
  assert.equal([...b.timers.values()].at(-1).delay, 15 * 60 * 1000);
  assert.equal(b.read("kbSyncFailures"), 0);
});

test("wrong Server association is rejected without overwriting last valid catalog", async () => {
  const b = browser();
  b.context.TaniumKbSync.request = async () => snapshot(true, true);
  await b.load();
  const invalid = snapshot(true, true);
  invalid.catalog["2016"] = invalid.catalog["2025"];
  b.context.TaniumKbSync.request = async () => invalid;
  b.context.TaniumKbSync.synchronize = async () => { throw new Error("offline"); };
  await b.load();
  assert.equal(b.read('KB_CATALOG["2016"].kb'), "KB6000001");
  assert.equal(b.element("kbSyncStatus").className, "kb-sync-status warning");
});

test("partial sync incorporates newly published KBs, warns about source failure and retries", async () => {
  const b = browser();
  b.context.TaniumKbSync.request = async () => snapshot(false);
  const partial = snapshot(true, true);
  partial.sync.status = "degraded";
  partial.sync.errors = [{ source: "MSRC", message: "HTTP 503" }];
  b.context.TaniumKbSync.synchronize = async () => partial;
  await b.load();
  assert.equal(b.read('KB_CATALOG["2019"].kb'), "KB6000002");
  assert.equal(b.element("kbSyncStatus").className, "kb-sync-status warning");
  assert(b.element("kbSyncStatus").title.includes("MSRC: HTTP 503"));
  assert.equal([...b.timers.values()].at(-1).delay, 60000);
});

test("corrupt local cache is ignored; online and visible events restart synchronization", async () => {
  const b = browser();
  b.stored.set("tanium-kb-catalog-v2", "not-json");
  let calls = 0;
  b.context.TaniumKbSync.request = async () => { calls++; return snapshot(true, true); };
  await b.initialize();
  await b.events.get("online")();
  b.events.get("visibilitychange")();
  await b.load();
  assert.equal(calls, 3);
  assert.equal(b.read('KB_CATALOG["2025"].kb'), "KB6000004");
});

test("local file uses remote automatic catalog without a server or same-origin JSON", async () => {
  const b = browser();
  b.context.location = { protocol: "file:", href: "file:///C:/Manuais/gerador_tanium_hostnames_ips_v3.html" };
  const urls = [];
  b.context.TaniumKbSync.request = async url => { urls.push(url); return snapshot(true, true); };
  await b.load();
  assert.equal(urls.length, 1);
  assert(urls[0].startsWith("https://raw.githubusercontent.com/"));
  assert.equal(b.read('KB_CATALOG["2016"].kb'), "KB6000001");
});

test("pattern includes legacy machines while email keeps their eligibility separate", () => {
  for (const os of ["Windows Server 2012", "Microsoft Windows Server 2012 R2 (64-bit)", "WIN/2012 R2", "Microsoft Server 2012 x64"]) {
    for (const ipOnly of [false, true]) {
      const b = browser(true);
      const records = [
        {HostName:"VM-LEGACY01.example.test",IP:"192.0.2.12",Customer:"TEST",SO:os,Status:"ON"},
        {HostName:"VM-SUPPORTED01",IP:"192.0.2.22",Customer:"TEST",SO:"Windows Server 2022",Status:"ON"},
        {HostName:"VM-LINUX01",IP:"192.0.2.33",Customer:"TEST",SO:"Debian GNU/Linux 12",Status:"ON"}
      ];
      b.element("input").value = records.map(r => ipOnly ? r.IP : `${r.HostName} ${r.IP}`).join("\n");
      b.read(`isCmdbLoaded=true;cmdbDatabase=${JSON.stringify(records)};generate();`);
      const data = b.read("processInput()");
      assert.equal(data.activeVMs.length, 3, "inventory must retain the ON legacy VM");
      for (const id of ["cleanHostnames", "cleanIps", "hostnameRegex", "ipRegex", "windowsHostnameRegex", "windowsIpRegex", "linuxHostnameRegex", "linuxIpRegex"]) {
        const output = b.element(id).value.replace(/\\/g, "");
        assert.equal(output.includes("LEGACY01"), !/linux|ips|ipregex/i.test(id), id);
        assert.equal(output.includes("192.0.2.12"), !/linux|host/i.test(id), id);
      }
      assert(b.element("windowsHostnameRegex").value.includes("VM-SUPPORTED01"));
      assert(b.element("windowsIpRegex").value.includes("192.0.2.22"));
      assert(b.element("linuxHostnameRegex").value.includes("VM-LINUX01"));
      const email = b.element("emailText").innerHTML;
      assert(!email.split("fora do deploy")[0].includes("LEGACY01"));
      assert(email.includes("LEGACY01"));
      assert(email.includes("Não serão atualizados (fora do deploy)"));
    }
  }
});

test("all-2012 pattern is available independently of deploy eligibility", () => {
  const b = browser(true);
  b.element("input").value = "VM-LEGACY01 192.0.2.12";
  b.read('isCmdbLoaded=true;cmdbDatabase=[{HostName:"VM-LEGACY01",IP:"192.0.2.12",SO:"Windows Server 2012 R2",Status:"ON"}];generate();');
  for (const id of ["hostnameRegex", "ipRegex", "windowsHostnameRegex", "windowsIpRegex"]) assert(b.element(id).value);
  assert(b.element("emailText").innerHTML.includes("fora do deploy"));
  const target = b.read('buildDeploymentTargets(["VM-LEGACY01","VM-NEW01"],["192.0.2.12"],[createOsEntry("VM-LEGACY01",["192.0.2.12"],"Windows Server 2012"),createOsEntry("VM-NEW01",["192.0.2.12"],"Windows Server 2022")])');
  assert.equal(target.ips.length, 0);
  assert.equal(target.osGroups.windows.ips.length, 0);
  assert.equal(target.hostnames.join(","), "VM-NEW01");
});

test("each new catalog snapshot replaces previous KBs in suggestions, lookup, emails and PDF", () => {
  const b = browser(true);
  const versions = ["2016", "2019", "2022", "2025"];
  b.element("input").value = versions.map(v => `SV-KB-${v} Windows Server ${v}`).join("\n");
  const previous = snapshot(true);
  for (const current of [previous, snapshot(true, true)]) {
    b.context.nextSnapshot = current;
    b.read('applyKbSnapshot(nextSnapshot, "Microsoft automatico")');
    const outputs = ["kbSuggestions", "emailText", "closureEmailText"].map(id => b.element(id).innerHTML);
    outputs.push(b.read("buildClosureReportHtml()"));
    for (const version of versions) {
      for (const output of outputs) assert(output.includes(current.catalog[version].kb), version);
      b.element("serverKbLookupInput").value = version;
      b.read("renderServerKbLookup()");
      const lookup = b.element("serverKbLookupResult").innerHTML;
      assert(lookup.includes(current.catalog[version].kb), version);
      if (current !== previous) {
        for (const output of [...outputs, lookup]) assert(!output.includes(previous.catalog[version].kb), version);
      }
    }
  }
});

test("an emergency cached as the default KB remains the only recommendation when confirmed", () => {
  const b = browser(true);
  b.element("input").value = "SV-KB-2022 Windows Server 2022";
  b.element("serverKbLookupInput").value = "2022";
  b.read("generate(); renderServerKbLookup();");
  assert(!b.element("kbSuggestions").innerHTML.includes("KB5129237"));
  const cached = snapshot();
  const monthly = cached.catalog["2022"];
  cached.history = [monthly];
  cached.catalog["2022"] = engine.record("2022", "KB6000010", "2026-11-11", "oob", monthly.sourceUrl, "20348.9999");
  b.context.cached = cached;
  b.read('applyKbSnapshot(cached, "Cache")');
  const outputs = ["emailText", "closureEmailText"].map(id => b.element(id).innerHTML);
  outputs.push(b.read("buildClosureReportHtml()"));
  for (const output of outputs) {
    assert(!output.includes(monthly.kb));
    assert(output.includes("KB6000010"));
  }
  for (const id of ["kbSuggestions", "serverKbLookupResult"]) {
    const markup = b.element(id).innerHTML;
    assert(!markup.includes(monthly.kb));
    assert(markup.includes("KB6000010"));
    assert(markup.includes("Out-of-Band"));
  }
  assert.equal(JSON.parse(b.stored.get("tanium-kb-catalog-v2")).catalog["2022"].kb, monthly.kb);
});

test("official OOB history replaces the monthly recommendation throughout the GMUD", async () => {
  const time = new Date("2026-12-10T21:00:00Z");
  const b = browser(true, time);
  const versions = Object.keys(engine.SERVERS);
  b.element("input").value = versions.map(version => `SV-QA-${version} WIN/${version}`).join("\n");
  const feed = snapshot();
  feed.sync.lastSuccessfulAt = time.toISOString();
  feed.catalog = Object.fromEntries(versions.map((v, i) => [v,
    engine.record(v, `KB610000${i + 1}`, "2026-12-08", "security", engine.HISTORY, `${engine.SERVERS[v]}.100`)]));
  feed.history = versions.map((v, i) => engine.record(v, `KB620000${i + 1}`, "2026-12-10", "oob", engine.HISTORY, `${engine.SERVERS[v]}.101`));
  b.context.TaniumKbSync.request = async () => feed;
  await b.load();

  for (const [i, version] of versions.entries()) {
    b.element("serverKbLookupInput").value = version;
    b.read("renderServerKbLookup()");
    const kb = feed.history[i].kb;
    const lookup = b.element("serverKbLookupResult").innerHTML;
    assert(!lookup.includes(feed.catalog[version].kb));
    assert(lookup.includes(`data-kb="${kb}"`));
    assert(lookup.includes(`Search.aspx?q=${kb}`));
    for (const output of [b.element("kbSuggestions").innerHTML, b.element("emailText").innerHTML, b.element("closureEmailText").innerHTML, b.read("buildClosureReportHtml()")]) {
      assert(output.includes(kb));
      assert(!output.includes(feed.catalog[version].kb));
    }
  }
  b.element("input").value = "SV-QA-2022 WIN/2022";
  b.read("generate()");
  assert(!b.element("kbSuggestions").innerHTML.includes(feed.history[0].kb));
});

test("new month regenerates opening email, closure email and PDF report using only affected Servers", async () => {
  const b = browser(true);
  b.element("input").value = [
    "SV-KB-2016 Microsoft Windows Server 2016 (64-bit)",
    "SV-KB-2019 Microsoft Windows Server 2019 (64-bit)",
    "SV-KB-2022 Microsoft Windows Server 2022 (64-bit)",
    "SV-KB-2025 Microsoft Windows Server 2025 (64-bit)",
    "SV-KB-2012 Microsoft Windows Server 2012 (64-bit)",
    "SV-KB-LINUX Debian GNU/Linux 12 (64-bit)"
  ].join("\n");
  b.element("closureStatus").value = "Concluida com sucesso";
  b.element("schedGmud").value = "TEST-SYNC";
  b.element("schedGmudTitle").value = "GMUD TEST-SYNC - TEST | Atualizações de Segurança";
  b.element("closureClient").value = "TEST";
  b.context.TaniumKbSync.request = async () => snapshot(false);
  b.context.TaniumKbSync.synchronize = async () => snapshot(true, true);
  await b.load();
  const report = b.read("buildClosureReportHtml()");
  for (const markup of [b.element("emailText").innerHTML, b.element("closureEmailText").innerHTML, report]) {
    for (const kb of ["KB6000001", "KB6000002", "KB6000003", "KB6000004"]) assert(markup.includes(kb), `missing ${kb}`);
    assert(!markup.includes("KB5000001"));
    assert(markup.includes("2012"));
  }
  b.element("input").value = "SV-KB-2016 Microsoft Windows Server 2016 (64-bit)";
  b.read("generate()");
  assert(b.element("emailText").innerHTML.includes("KB6000001"));
  assert(!b.element("emailText").innerHTML.includes("KB6000004"));
});

test("GMUD 1010 WIN/2022 is deduplicated and never creates Server 2012 notices or unrelated KBs", () => {
  const b = browser(true);
  const row = "SRV-SQL 192.0.2.66 WIN/2022 DBA | GERENCIA CLIENTE | GARANTIR INTEGRIDADE";
  b.element("removeDuplicates").checked = true;
  b.element("gmudEmailRaw").value = ["GMUD 1010 - CLIENTE | ATUALIZACOES DE SEGURANCA",
    "Time Command: Executor", "Stop dos servicos de banco de dados", row,
    "Garantir snapshot via Virtualizador", row, "Reboot do servidor", row,
    "START dos servicos de banco de dados", row, "LISTAGEM COMPLETA DE SERVIDORES", row].join("\n");
  b.read("parseGmudEmail(); generateClosure()");
  assert.equal(b.element("schedGmud").value, "1010");
  assert.equal(b.element("input").value, row);
  assert.equal(b.read("processInput().hostnames.length"), 1);
  for (const markup of [b.element("emailText").innerHTML, b.element("closureEmailText").innerHTML, b.read("buildClosureReportHtml()")]) {
    assert(markup.includes("Windows Server 2022"));
    assert(!markup.includes("Windows Server 2012"));
    assert(!markup.includes("Windows Server 2025"));
  }
  assert.equal(b.read('getUnsupportedWindowsServerNotices(processInput().lines).length'), 0);
});

test("same hostname in another customer cannot replace the server identified by IP", () => {
  for (const reverse of [false, true]) {
    const b = browser(true);
    b.element("input").value = "SRV-SQL 192.0.2.66 WIN/2022 DBA";
    const records = [
      { ServerID: "target", HostName: "SRV-SQL", IP: "192.0.2.66", Customer: "TARGET", SO: "Windows Server 2022", Status: "Ligada" },
      { ServerID: "unrelated", HostName: "SRV-SQL", IP: "192.0.2.99", Customer: "OTHER", SO: "Windows Server 2012", Status: "Ligada" }
    ];
    b.read(`isCmdbLoaded = true; cmdbDatabase = ${JSON.stringify(reverse ? records.reverse() : records)}; generate(); generateClosure();`);
    const info = b.read("processInput().activeVMs[0].info");
    assert(info.includes("TARGET"));
    assert(info.includes("192.0.2.66"));
    assert(!b.element("emailText").innerHTML.includes("Windows Server 2012"));
    assert(!b.read("buildClosureReportHtml()").includes("Windows Server 2012"));
  }
});

test("CMDB overrides the invitation in both emails and the report after connection", () => {
  const b = browser(true);
  b.element("input").value = "SRV-SQL 192.0.2.66 WIN/2016 DBA";
  b.read('generate()');
  assert.match(b.element("emailText").innerHTML, /Windows Server 2016/);
  b.read('isCmdbLoaded = true; cmdbDatabase = [{HostName:"SRV-SQL",IP:"192.0.2.66",SO:"Microsoft Windows Server 2022 (64-bit)",Status:"Ligada"}]; generate();');
  assert(b.read("processInput().activeVMs[0].osConflict").includes("Validar cadastro"));
  assert(b.element("gmudReviewItems").innerHTML.includes("SO informado na GMUD"));
  for (const html of [b.element("emailText").innerHTML, b.element("closureEmailText").innerHTML, b.read("buildClosureReportHtml()")]) {
    assert.match(html, /Windows Server 2022/);
    assert.doesNotMatch(html, /Windows Server 2016/);
  }
  b.read('cmdbDatabase[0].SO = "N/A"; cmdbDatabase[0].CommvaultSO = "Windows Server 2019 Datacenter"; generate();');
  assert.match(b.element("closureEmailText").innerHTML, /Windows Server 2019/);
});

test("ambiguous hostname or mismatched IP never silently selects a different CMDB machine", () => {
  const b = browser(true);
  b.read('isCmdbLoaded = true; cmdbDatabase = [{HostName:"SRV-SQL",IP:"192.0.2.1",SO:"Windows Server 2012",Status:"Ligada"},{HostName:"SRV-SQL",IP:"192.0.2.2",SO:"Windows Server 2012",Status:"Ligada"}];');
  for (const line of ["SRV-SQL WIN/2022", "SRV-SQL 192.0.2.66 WIN/2022"]) {
    b.element("input").value = line;
    assert.equal(b.read("processInput().activeVMs.length"), 0);
    assert.equal(b.read("processInput().unknownVMs.length"), 1);
    b.read("generate()");
    assert(!b.element("emailText").innerHTML.includes("Windows Server 2012"));
  }
});

test("OS formats accept WIN slash years, preserve actual 2012 notices, and do not infer 2012 from a hostname", () => {
  const b = browser();
  for (const year of ["2016", "2019", "2022", "2025"]) {
    for (const format of [`WIN/${year}`, `WIN ${year}`, `WIN${year}`, `Windows Server ${year}`]) {
      assert.equal(b.read(`getOsLabelFromText(${JSON.stringify(format)})`), `Windows Server ${year}`);
    }
  }
  assert.equal(b.read('detectWindowsServer2012("SRV1201 192.0.2.66 WIN/2022")'), false);
  assert.equal(b.read('detectWindowsServer2012("SRV12 192.0.2.66 WIN/2022")'), false);
  assert.equal(b.read('detectWindowsServer2012("SERVER12022")'), false);
  assert.equal(b.read('detectWindowsServer2012("WIN/2012 R2")'), true);
  assert.equal(b.read('getUnsupportedWindowsServerNotices(["WIN/2022", "WIN/2012 R2"]).length'), 1);
});

test("any SQL hostname is automatically a database across alerts, scope, emails and PDF", () => {
  for (const name of ["SRV-SQL", "APPSQL01", "MSSQL-02", "postgresql01", "srv-sql.example.test"]) {
    const b = browser(true);
    b.element("input").value = `${name} 192.0.2.66 WIN/2022`;
    b.read("generate(); generateClosure()");
    assert.equal(b.read("getMonitoredVmAlerts(processInput()).length"), 1);
    assert(b.element("monitoredVmAlerts").innerHTML.includes("Banco de Dados"));
    assert(b.element("scopeTableBody").innerHTML.includes("Banco de dados"));
    for (const markup of [b.element("emailText").innerHTML, b.element("closureEmailText").innerHTML, b.read("buildClosureReportHtml()")]) {
      assert(markup.includes("[BANCO DE DADOS]"), `${name} must be highlighted`);
    }
    b.element("input").value = "";
    b.read("generate()");
    assert.equal(b.read("getMonitoredVmAlerts(processInput()).length"), 0);
  }
});

test("SQL rule is restricted to VM hostname, not observations or domain suffix", () => {
  const b = browser(true);
  for (const line of ["SV-WEB-01 192.0.2.66 WIN/2022 OBS: validar servico SQL", "SV-WEB-01.sql.example 192.0.2.66 WIN/2022"]) {
    b.element("input").value = line;
    b.read("generate(); generateClosure()");
    assert.equal(b.read("getMonitoredVmAlerts(processInput()).length"), 0);
    assert(!b.element("emailText").innerHTML.includes("[BANCO DE DADOS]"));
  }
  assert.equal(b.read('getMonitoredVmAlertByName("rdgw.other.example")'), null);
});

test("SQL classification preserves configured priority and never duplicates a registered database", () => {
  const b = browser(true);
  b.read('MONITORED_VM_ALERTS.push({name:"PRIORITY-SQL01",type:"VM prioritaria",message:"Acompanhamento prioritario"})');
  b.element("input").value = "PRIORITY-SQL01 192.0.2.66 WIN/2022";
  b.read("generate()");
  assert(b.element("emailText").innerHTML.includes("[VM PRIORITÁRIA / BANCO DE DADOS]"));
  assert(b.read('getMonitoredVmAlertByName("PRIORITY-SQL01").message').includes("Acompanhamento prioritario"));
  b.element("input").value = "SV-SQL3 192.0.2.67 WIN/2022\nsv-sql3.example.test 192.0.2.67 WIN/2022";
  assert.equal(b.read("getMonitoredVmAlerts(processInput()).length"), 1);
});

test("powered-off SQL VM stays in review but not in client emails", () => {
  const b = browser(true);
  b.element("onlyPoweredOn").checked = true;
  b.element("input").value = "SRV-SQL 192.0.2.66 WIN/2022";
  b.read('isCmdbLoaded = true; cmdbDatabase = [{HostName:"SRV-SQL.example.test",IP:"192.0.2.66",SO:"Windows Server 2022",Status:"Desligada"}]; generate()');
  assert(!b.element("emailText").innerHTML.includes("SRV-SQL"));
  assert(b.element("scopeTableBody").innerHTML.includes("SRV-SQL"));
  assert(b.element("scopeTableBody").innerHTML.includes("Desligada"));
});

test("duplicate CMDB records always select the powered-on VM regardless of order or input style", () => {
  const on = {ServerID:"on",HostName:"VM-DUP01.example.test",IP:"192.0.2.114",Customer:"TEST",SO:"Windows Server 2022",Status:"Ligada"};
  const duplicates = [
    {...on,ServerID:"unknown",Status:"Desconhecido"},
    {...on,ServerID:"old1",IP:"-",Status:"Desligada"},
    {...on,ServerID:"old2",IP:"-",Status:"Desligada"},
    on
  ];
  for (const records of [duplicates, [...duplicates].reverse()]) {
    for (const line of ["VM-DUP01 192.0.2.114 WIN/2022", "VM-DUP01 WIN/2022", "192.0.2.114"]) {
      const b = browser(true);
      b.element("onlyPoweredOn").checked = true;
      b.element("input").value = `${line}\n${line}`;
      b.read(`isCmdbLoaded = true; cmdbDatabase = ${JSON.stringify(records)}; generate(); generateClosure();`);
      assert.equal(b.read("processInput().activeVMs.length"), 1);
      assert.equal(b.read("processInput().offlineVMs.length"), 0);
      assert.equal(b.read("processInput().unknownVMs.length"), 0);
      assert.equal(b.read("processInput().hostnames.length"), 1);
      assert.equal(b.read("processInput().ips[0]"), "192.0.2.114");
      assert.equal(b.read('getScopeInfoValue(processInput().activeVMs[0].info, "IP")'), "192.0.2.114");
      assert(b.element("cmdbCopyResult").value.includes("Status: Ligada"));
      assert(!b.element("cmdbCopyResult").value.includes("Status: Desligada"));
      assert(b.element("windowsHostnameRegex").value.includes("VM-DUP01"));
      assert(b.element("scopeTableBody").innerHTML.includes("Ligada"));
      assert(!b.element("scopeTableBody").innerHTML.includes("Desligada"));
      assert(b.element("emailText").innerHTML.includes("VM-DUP01"));
      assert(b.element("closureEmailText").innerHTML.includes("VM-DUP01"));
      assert(b.read("buildClosureReportHtml()").includes("VM-DUP01"));
    }
  }
});

test("restored ON alias overrides retired original with same IP and customer in every output", () => {
  const original = {ServerID:"old",HostName:"VM-DUP01",IP:"192.0.2.114",Customer:"TEST",Status:"Descontinuada",SO:"Windows Server 2019"};
  const on = {...original,ServerID:"restored",HostName:"VM-DUP01_R_24SET",Status:"Ligada"};
  const records = [original, {...original,ServerID:"off",HostName:"VM-DUP01-OLD",IP:null,Status:"Desligada"}, on];
  for (const ordered of [records, [...records].reverse()]) {
    for (const line of ["VM-DUP01", "VM-DUP01 192.0.2.114 WIN/2019", "192.0.2.114"]) {
      const b = browser(true);
      b.element("input").value = line;
      b.read(`isCmdbLoaded=true;cmdbDatabase=${JSON.stringify(ordered)};generate();generateClosure();`);
      assert.equal(b.read("processInput().activeVMs.length"), 1);
      assert.equal(b.read("processInput().unknownVMs.length"), 0);
      assert(b.element("emailText").innerHTML.includes(on.HostName));
      assert(!b.element("emailText").innerHTML.includes("Descontinuada"));
      assert(b.element("cmdbCopyResult").value.includes("Status: Ligada"));
      assert(b.element("closureEmailText").innerHTML.includes(on.HostName));
      assert(b.read("buildClosureReportHtml()").includes(on.HostName));
    }
  }
  for (const unsafe of [{...on,Customer:"OTHER"}, {...on,IP:"192.0.2.115"}, {...on,HostName:"VM-OTHER01"}]) {
    const b = browser();
    b.element("input").value = "VM-DUP01 192.0.2.114";
    b.read(`isCmdbLoaded=true;cmdbDatabase=${JSON.stringify([original,unsafe])};`);
    assert.equal(b.read("processInput().activeVMs.length"), 0);
  }
});

test("multiple powered-on snapshots with the same identity collapse to one deterministic VM", () => {
  const b = browser();
  const records = [
    {ServerID:"a",HostName:"VM-DUP01",IP:"192.0.2.114",Customer:"TEST",Status:" Ligada "},
    {ServerID:"b",HostName:"VM-DUP01",IP:"192.0.2.114",Customer:"TEST",Status:"LIGADA",SO:"Windows Server 2022"}
  ];
  b.element("input").value = "VM-DUP01 192.0.2.114";
  for (const ordered of [records, [...records].reverse()]) {
    b.read(`isCmdbLoaded = true; cmdbDatabase = ${JSON.stringify(ordered)};`);
    assert.equal(b.read("processInput().activeVMs.length"), 1);
    assert(b.read("processInput().activeVMs[0].info").includes("Windows Server 2022"));
  }
});

test("powered-on preference never crosses customer boundaries or replaces an explicitly different IP", () => {
  const b = browser();
  const off = {HostName:"VM-DUP01",IP:"192.0.2.114",Customer:"TEST",Status:"Desligada"};
  const on = {...off,IP:"192.0.2.115",Status:"Ligada"};
  b.read(`isCmdbLoaded = true; cmdbDatabase = ${JSON.stringify([off,on])};`);
  b.element("input").value = "VM-DUP01 192.0.2.114";
  assert.equal(b.read("processInput().activeVMs.length"), 0);
  assert.equal(b.read("processInput().offlineVMs.length"), 1);
  b.read(`cmdbDatabase = ${JSON.stringify([off,{...on,Customer:"OTHER"}])};`);
  b.element("input").value = "VM-DUP01";
  assert.equal(b.read("processInput().activeVMs.length"), 0);
  assert.equal(b.read("processInput().unknownVMs.length"), 1);
});

test("only powered-off duplicates remain powered off, without inventing an active VM", () => {
  const b = browser();
  b.element("onlyPoweredOn").checked = true;
  b.element("input").value = "VM-DUP01 192.0.2.114";
  b.read('isCmdbLoaded = true; cmdbDatabase = [{HostName:"VM-DUP01",IP:"192.0.2.114",Customer:"TEST",Status:"Desligada"},{HostName:"VM-DUP01",IP:"192.0.2.114",Customer:"TEST",Status:"Desligada"}];');
  assert.equal(b.read("processInput().activeVMs.length"), 0);
  assert.equal(b.read("processInput().offlineVMs.length"), 1);
  assert.equal(b.read("processInput().hostnames.length"), 0);
});

test("ON and poweredOn override discontinued/off duplicates in the opening email", () => {
  for (const state of ["ON", " on ", "PoweredOn", "Powered On", "Ligado"]) {
    const b = browser(true);
    b.element("onlyPoweredOn").checked = true;
    b.element("input").value = "VM-DUP01 192.0.2.114 WIN/2022";
    const record = {HostName:"VM-DUP01",IP:"192.0.2.114",Customer:"TEST",SO:"Windows Server 2022"};
    b.read(`isCmdbLoaded = true; cmdbDatabase = ${JSON.stringify([{...record,ServerID:"old",Status:"Descontinuada"},{...record,ServerID:"on",Status:state}])}; generate();`);
    assert.equal(b.read("processInput().activeVMs.length"), 1);
    assert.equal(b.read("processInput().unknownVMs.length"), 0);
    const html = b.element("emailText").innerHTML;
    assert(html.includes("Servidores LIGADOS (Patches"));
    assert(!html.includes("Servidores DESLIGADOS"));
    assert(!html.includes("Descontinuada"));
    assert(!html.includes("status não confirmado"));
    assert(b.element("cmdbCopyResult").value.includes("Status: Ligada"));
  }
});

test("missing and discontinued VMs are pending validation, never labelled powered off", () => {
  const b = browser(true);
  b.element("onlyPoweredOn").checked = true;
  b.element("input").value = "VM-MISSING01 192.0.2.1 WIN/2022\nVM-RETIRED01 192.0.2.2 WIN/2022";
  b.read('isCmdbLoaded = true; cmdbDatabase = [{HostName:"VM-RETIRED01",IP:"192.0.2.2",Status:"Descontinuada"}]; generate();');
  const html = b.element("emailText").innerHTML;
  assert(!html.includes("Servidores DESLIGADOS"));
  assert(!html.includes("Não serão atualizados"));
  assert(html.includes("Servidores sem confirmação no CMDB"));
  assert(html.includes("VM-MISSING01"));
  assert(!html.includes("VM-RETIRED01"));
  assert(!b.element("vmsList").innerHTML.includes("VM-MISSING01"));
  assert(b.element("scopeTableBody").innerHTML.includes("VM-MISSING01"));
});

test("opening email separates confirmed powered-off VMs from unconfirmed records", () => {
  const b = browser(true);
  b.element("input").value = "VM-ON01 192.0.2.1 WIN/2022\nVM-OFF01 192.0.2.2 WIN/2022\nVM-MISSING01 192.0.2.3 WIN/2022";
  b.read('isCmdbLoaded = true; cmdbDatabase = [{HostName:"VM-ON01",IP:"192.0.2.1",Status:"ON"},{HostName:"VM-OFF01",IP:"192.0.2.2",Status:"OFF"}]; generate();');
  const html = b.element("emailText").innerHTML;
  const active = html.split("Servidores DESLIGADOS")[0];
  const off = html.split("Servidores DESLIGADOS")[1].split("Servidores com status não confirmado")[0];
  const pending = html.split("Servidores com status não confirmado")[1];
  assert(active.includes("VM-ON01"));
  assert(off.includes("VM-OFF01"));
  assert(!off.includes("VM-ON01"));
  assert(!off.includes("VM-MISSING01"));
  assert(pending.includes("VM-MISSING01"));
});

test("a resolved ON VM does not remain duplicated as unknown from an earlier hostname-only line", () => {
  const b = browser(true);
  const record = {HostName:"VM-DUP01",IP:"192.0.2.114",Customer:"TEST",Status:"ON",SO:"Windows Server 2022"};
  b.element("input").value = "VM-DUP01\nVM-DUP01 192.0.2.114 WIN/2022";
  b.read(`isCmdbLoaded = true; cmdbDatabase = ${JSON.stringify([record,{...record,IP:"192.0.2.115",Customer:"OTHER"}])}; generate();`);
  assert.equal(b.read("processInput().activeVMs.length"), 1);
  assert.equal(b.read("processInput().unknownVMs.length"), 0);
  assert(!b.element("emailText").innerHTML.includes("status não confirmado"));
  b.element("input").value += "\nVM-DUP01 192.0.2.199 WIN/2022";
  assert.equal(b.read("processInput().unknownVMs.length"), 1);
});


for (const filename of ["gerador_tanium_hostnames_ips_v3.html", "claranet_validador_evidencias_gmud_piloto_pd.html"]) {
  test(filename + " generates patterns and both drafts regardless of CMDB availability or conflicts", () => {
    const b = inventoryBrowser(fs.readFileSync(require("node:path").join(__dirname, "..", filename), "utf8"));
    const line = "VM-APP01 192.0.2.1 WIN/2022";
    const row = { HostName: " VM-APP01.lab ", IP: "192.0.2.1", Status: "Ligada" };
    b.element("onlyPoweredOn").checked = true;
    function check(input, api, excel, confirmed = false) {
      b.element("input").value = input;
      b.read(`isCmdbLoaded = ${!!api}; cmdbDatabase = ${JSON.stringify(api || [])};
        excelCmdbIndex = ${excel ? "indexCmdbIdentities(" + JSON.stringify(excel) + ")" : "null"}; generate(); generateClosure();`);
      for (const id of ["hostnameRegex", "ipRegex", "cleanHostnames", "cleanIps"])
        assert(b.element(id).value, id + " " + b.element("identityStatus").textContent);
      for (const id of ["cleanHostnames","cleanIps"]) {
        const values=b.element(id).value.toLowerCase().split("\n");
        assert.equal(new Set(values).size,values.length);
      }
      assert.equal(b.element("identityStatus").textContent.includes("confirmados pela API"),confirmed);
      for (const id of ["emailText", "closureEmailText"])
        assert(b.element(id).innerHTML, id);
    }
    const typo="VM-AP01 192.0.2.1 WIN/2022";
    check(typo,[row],null);
    assert.equal(b.element("cleanHostnames").value,"VM-APP01");
    assert.match(b.element("identityStatus").textContent,/VM-AP01 → VM-APP01/);
    check([typo,line,"VM-AP01"].join("\n"),[row],[row]);
    assert.equal(b.element("cleanHostnames").value,"VM-APP01");
    assert.equal(b.element("cleanIps").value,"192.0.2.1");
    check(typo,[row],[{...row,HostName:"OTHER01"}]);
    assert.equal(b.element("cleanHostnames").value,"VM-AP01");
    check(line, [row], [row], true);
    const second="VM-APP02 192.0.2.2 WIN/2019";
    check([line,line,line.toLowerCase(),second].join("\n"),null,null);
    assert.equal(b.element("cleanHostnames").value,"VM-APP01\nVM-APP02");
    assert.equal(b.element("cleanIps").value,"192.0.2.1\n192.0.2.2");
    assert.equal(b.element("windowsHostnameRegex").value,"(VM-APP01|VM-APP02)");
    assert.equal((b.element("emailText").innerHTML.match(/VM-APP01/gi)||[]).length,1);
    assert(b.element("emailText").innerHTML.includes("VM-APP02"));
    b.element("gmudEmailRaw").value = ["GMUD 123 - TESTE",line,line+" Via Storage",second].join("\n");
    b.read('onGmudEmailInput(document.getElementById("gmudEmailRaw"))');
    assert.equal(b.element("cleanHostnames").value,"VM-APP01\nVM-APP02");
    assert.equal(b.element("cleanIps").value,"192.0.2.1\n192.0.2.2");
    assert(b.element("emailText").innerHTML.includes("VM-APP02"));
    check(line,null,[row]);
    check(line, [row], null);
    check(line, null, [row]);
    for (const change of [{}, { IP: "192.0.2.2" }, { HostName: "VM-APP02" }]) {
      const records = [row, {...row, ...change}];
      check(line, records, [row]);
      check(line, [row], records);
    }
    for (const extra of [line, "vm-app01 192.0.2.2", "VM-APP02 192.0.2.1"])
      check(line + "\n" + extra, [row], [row]);
    for (const input of ["VM-APP01", "192.0.2.1", "VM-APP02 192.0.2.1"]) check(input, [row], [row]);
    check(line, [row], [{...row, Status:"OFF"}]);
    check(line, [row], [{...row, IP:"192.0.2.2"}]);
  });
}
