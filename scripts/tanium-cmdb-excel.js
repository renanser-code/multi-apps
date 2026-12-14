(function () {
  "use strict";

  const normalize = value => String(value ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const pageSize = 50;

  function parseInventory(bytes, xlsx) {
    const book = xlsx.read(bytes, { sheets: "Data", dense: true });
    const name = book.SheetNames.includes("Data") ? "Data" : book.SheetNames[0];
    const sheet = book.Sheets[name] || xlsx.read(bytes, { sheets: name, dense: true }).Sheets[name];
    if (!sheet?.["!ref"]) throw new Error("Planilha vazia.");
    const range = xlsx.utils.decode_range(sheet["!ref"]);
    range.s.r = 0;
    range.s.c = 0;
    const [first = [], ...rows] = xlsx.utils.sheet_to_json(sheet, { header: 1, range, defval: "", raw: false });
    const columns = first.map((label, index) => ({ label: label.trim(), index })).filter(column => column.label);
    const statusIndex = columns.find(column => normalize(column.label) === "status")?.index;
    if (statusIndex === undefined) throw new Error('A linha 1 precisa conter a coluna "Status".');
    const records = rows.filter(row => row.some(value => value.trim()));
    const statuses = new Map();
    for (const row of records) {
      const label = (row[statusIndex] || "").trim();
      const key = normalize(label);
      const entry = statuses.get(key) || { key, label: label || "Sem status", count: 0 };
      entry.count++;
      statuses.set(key, entry);
    }
    return { columns, records, statuses: [...statuses.values()], statusIndex, name };
  }

  function filterInventory(inventory, status, field, value) {
    const query = normalize(value);
    return inventory.records.filter(row =>
      (status === "*" || normalize(row[inventory.statusIndex]) === status) &&
      (!query || (field === "*" ? row.some(cell => normalize(cell).includes(query)) : normalize(row[field]).includes(query))));
  }

  function mount(document) {
    const anchor = document.getElementById("section-cmdb");
    if (!anchor) return;
    const panel = document.createElement("details");
    panel.className = "scope-table-panel";
    panel.id = "section-cmdb-excel";
    panel.innerHTML = `
      <summary>Excel do CMDB obrigatório para Tanium e e-mails</summary>
      <div class="scope-table-tools">
        <div><label for="cmdbExcelFile">Planilha CMDB (.xlsx)</label><input id="cmdbExcelFile" type="file" accept=".xlsx"></div>
        <div><label for="cmdbExcelStatus">Status</label><select id="cmdbExcelStatus" disabled></select></div>
        <div><label for="cmdbExcelField">Coluna</label><select id="cmdbExcelField" disabled></select></div>
        <div><label for="cmdbExcelSearch">Pesquisar</label><input id="cmdbExcelSearch" type="search" disabled></div>
        <button type="button" class="secondary mini-copy-btn" id="cmdbExcelClear" disabled>Limpar consulta</button>
      </div>
      <p class="hint" style="padding:0 12px" id="cmdbExcelMessage" role="status">Nenhuma planilha carregada.</p>
      <div class="scope-table-wrap" id="cmdbExcelResults" hidden>
        <table class="scope-table"><thead><tr></tr></thead><tbody></tbody></table>
      </div>
      <div class="scope-table-tools" id="cmdbExcelPaging" style="padding-top:9px;display:none">
        <button type="button" class="secondary mini-copy-btn" id="cmdbExcelPrevious">Anterior</button>
        <span id="cmdbExcelPage"></span>
        <button type="button" class="secondary mini-copy-btn" id="cmdbExcelNext">Próxima</button>
      </div>`;
    anchor.after(panel);

    const get = id => panel.querySelector("#cmdbExcel" + id);
    const file = get("File"), status = get("Status"), field = get("Field"), search = get("Search");
    const clear = get("Clear"), message = get("Message"), results = get("Results"), paging = get("Paging");
    const previous = get("Previous"), next = get("Next"), pageLabel = get("Page");
    const head = panel.querySelector("thead tr"), body = panel.querySelector("tbody");
    let inventory, page = 0, revision = 0;

    function option(select, value, label) {
      const item = document.createElement("option");
      item.value = value;
      item.textContent = label;
      select.append(item);
    }

    function render() {
      if (!inventory) return;
      const selected = field.value;
      const filtered = filterInventory(inventory, status.value, selected, search.value);
      const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
      page = Math.min(page, pages - 1);
      const preferred = ["hostname", "ip", "customer", "status", "so", "lastupdate"];
      const columns = preferred.map(name => inventory.columns.find(column => normalize(column.label) === name)).filter(Boolean);
      const searchedColumn = inventory.columns.find(column => String(column.index) === selected);
      if (searchedColumn && !columns.includes(searchedColumn)) columns.push(searchedColumn);
      head.replaceChildren();
      body.replaceChildren();
      for (const column of columns) {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = column.label;
        head.append(th);
      }
      for (const record of filtered.slice(page * pageSize, (page + 1) * pageSize)) {
        const row = document.createElement("tr");
        for (const column of columns) {
          const cell = document.createElement("td");
          cell.textContent = record[column.index] || (column.index === inventory.statusIndex ? "Sem status" : "-");
          row.append(cell);
        }
        body.append(row);
      }
      message.textContent = `Aba ${inventory.name}: ${filtered.length.toLocaleString("pt-BR")} de ${inventory.records.length.toLocaleString("pt-BR")} registros. Status do Excel, sem confirmação atual da API.`;
      pageLabel.textContent = `Página ${page + 1} de ${pages}`;
      previous.disabled = page === 0;
      next.disabled = page + 1 >= pages;
      results.hidden = filtered.length === 0;
      paging.style.display = filtered.length ? "" : "none";
    }

    function reset() {
      excelCmdbIndex = null;
      generate();
      inventory = null;
      page = 0;
      status.replaceChildren();
      field.replaceChildren();
      head.replaceChildren();
      body.replaceChildren();
      search.value = "";
      status.disabled = field.disabled = search.disabled = clear.disabled = true;
      results.hidden = true;
      paging.style.display = "none";
    }

    file.addEventListener("change", async () => {
      const selected = file.files[0];
      const attempt = ++revision;
      reset();
      if (!selected) { message.textContent = "Nenhuma planilha carregada."; return; }
      if (!/\.xlsx$/i.test(selected.name)) { message.textContent = "Selecione um arquivo .xlsx."; file.value = ""; return; }
      message.textContent = "Lendo planilha...";
      try {
        const bytes = await selected.arrayBuffer();
        if (attempt !== revision) return;
        if (!window.XLSX) throw new Error("Leitor de Excel indisponível.");
        inventory = parseInventory(bytes, window.XLSX);
        const columnIndex = key => {
          const matches = inventory.columns.filter(column => normalize(column.label) === key);
          if (matches.length !== 1) throw new Error("Confira a coluna " + key + ".");
          return matches[0].index;
        };
        const host = columnIndex("hostname"), ip = columnIndex("ip"), power = columnIndex("status");
        excelCmdbIndex = indexCmdbIdentities(inventory.records.map(row => ({
          HostName: row[host], IP: row[ip], Status: row[power]
        })));
        generate();
        option(status, "*", "Todos");
        for (const entry of inventory.statuses) option(status, entry.key, `${entry.label} (${entry.count.toLocaleString("pt-BR")})`);
        option(field, "*", "Todas as colunas");
        for (const column of inventory.columns) option(field, column.index, column.label);
        const hostname = inventory.columns.find(column => normalize(column.label) === "hostname");
        if (hostname) field.value = String(hostname.index);
        status.disabled = field.disabled = search.disabled = clear.disabled = false;
        render();
      } catch (error) {
        reset();
        file.value = "";
        message.textContent = "Não foi possível ler a planilha. " + error.message;
      }
    });
    clear.addEventListener("click", () => {
      revision++;
      reset();
      file.value = "";
      message.textContent = "Nenhuma planilha carregada.";
    });
    for (const [element, event] of [[status, "change"], [field, "change"], [search, "input"]]) {
      element.addEventListener(event, () => { page = 0; render(); });
    }
    previous.addEventListener("click", () => { page--; render(); });
    next.addEventListener("click", () => { page++; render(); });
  }

  if (typeof module === "object" && module.exports) module.exports = { parseInventory, filterInventory };
  else mount(document);
})();
