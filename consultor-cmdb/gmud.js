(function(root) {
  'use strict';
  const text = value => String(value || '').normalize('NFKC').replace(/[\u200b\uFEFF]/g, '').replace(/[\u2010-\u2015]/g, '-');
  function os(value) {
    const source=text(value).toLowerCase();
    const win=source.match(/\b(?:windows\s+server|microsoft\s+server|server|win|ws)\s*[/-]?\s*(2003|2008|2012|2016|2019|2022|2025)\b(?:\s*(r2))?/);
    if(win) return {family:'windows',version:win[1]+(win[2]?' R2':''),label:'Windows Server '+win[1]+(win[2]?' R2':''),uncertain:/or later|ou posterior|ou superior/.test(source)};
    const distro=[['debian','Debian Linux'],['ubuntu','Ubuntu Linux'],['rocky','Rocky Linux'],['almalinux','AlmaLinux'],['centos','CentOS'],['suse|sles','SUSE Linux'],['red hat|rhel','Red Hat Linux'],['oracle linux','Oracle Linux']].find(([pattern])=>new RegExp(pattern).test(source));
    if(distro) return {family:'linux',distro:distro[1],label:distro[1]};
    if(/\blinux\b/.test(source))return {family:'linux',label:'Linux'};
    if(/\bwindows\b/.test(source))return {family:'windows',label:'Windows'};
    return null;
  }
  function ips(value) {
    return [...new Set((value.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g)||[]).filter(ip=>ip.split('.').every(p=>Number(p)<=255)))];
  }
  function bodyFrom(raw){
    let body=String(raw||'');
    if((body.match(/\\(?=\r?\n)/g)||[]).length>=2)
      body=body.replace(/\\(?=\r?\n)/g,'').replace(/^\\(?=[=-])/gm,'').replace(/^&#x20;$/gm,' ');
    const greeting=body.search(/^[^\S\r\n]*(?:olá|ola|prezados?|senhores|bom dia|boa tarde|boa noite)(?=[,!.\s]|$)/im);
    if(greeting>=0)body=body.slice(greeting);
    else body=body.replace(/^(?:(?:(?:de|from|para|to|cc|assunto|subject|enviado em|sent|quando|onde)\s*:|GMUD\s*[-:#]?\s*\d+\s*[-–—])[^\r\n]*\r?\n(?:[ \t]*\r?\n)*)+/i,'');
    const footer=body.search(/^[ \t]*(?:_{10,}|(?:reunião do )?microsoft teams\b|participar da reunião agora|https?:\/\/teams\.microsoft\.com\/|[- ]{3,}(?:mensagem original|original message))/im);
    if(footer>=0)body=body.slice(0,footer).trimEnd();
    const contacts=body.search(/^[= \t]*contatos\b/im);
    if(contacts>=0){
      const last=[...body.slice(contacts).matchAll(/^[^\S\r\n]*telefone\s*:[^\r\n]+/gim)].pop();
      if(last)body=body.slice(0,contacts+last.index+last[0].length);
    }
    return body.replace(/[ \t]+<mailto:[^>\r\n]+>[ \t]*$/gim,'');
  }
  function extract(raw) {
    const entries=new Map(), locations=new Map();
    let table=false, section=0, index=-1;
    const input=bodyFrom(raw).split(/\r?\n/);
    for(const original of input) {
      index++;
      const line=text(original).replace(/\\/g,'').replace(/\*\*/g,'').trim().replace(/^[-*•]\s*/, '');
      if(!line || titleFrom(line))continue;
      if(/^(?:=*\s*contatos\b|patches disponibilizados\b)/i.test(line))break;
      if(/^(?:\d+\s*[ao]?\s*etapa|listagem\b|lista\s+(?:completa\s+)?de\s+servidores)/i.test(line)){section++;table=false;continue;}
      if(/^(?:hostname|servidor(?:es)?|computer name)\s*[:|]/i.test(line)){table=true;continue;}
      if(/^(?:\d+\s*[ao]?\s*etapa|time(?:\s|:)|plano de rollback|listagem completa|patches(?:\s|:)|windows\s+server\b|linux\s*$|report(?:\s|:|$)|status das|legendas|pre-requisitos|contatos|={3,}|_{3,})/i.test(line)){table=false;continue;}
      if(/https?:\/\/|@|\b\d{2}\/\d{2}\/\d{4}\b/.test(line) && !ips(line).length)continue;
      const name=line.match(/^([a-z][a-z0-9_.-]{1,252})(?=\s|$)/i)?.[1];
      if(!name || /^(?:senhores|ola|tudo|hostname|ip|so|obs|email|telefone|gmud|kb\d+|patch|atualizacao|aprovacao|snapshot|snapshot[s]?|via|finalizada|reiniciar|validar|enviar|abrir|orquestrar|garantir|colocar|voltar|informar|agendar|agendem|cancelar|tirar|criar|acompanhar|para|as|os|ic[s]?)$/i.test(name))continue;
      const next=text(input[index+1]).trim();
      const split=line===name && /^(?:\d{1,3}\.){3}\d{1,3}(?:\s|$)/.test(next);
      const addresses=ips(split?next:line).slice(0,1);
      const description=os(split?next:line.slice(name.length));
      let end=index;
      if(split){
        end++;
        if(/^via\s/i.test(text(input[end+1]).trim()))end++;
      }
      const standalone=line===name && (/[\d]/.test(name)||name.includes('-')||name.includes('.'));
      if(!table && !standalone && !addresses.length)continue;
      if(!table && !split && standalone && !/\d/.test(name))continue;
      if(!table && !standalone && !/[\d.-]/.test(name))continue;
      const key=name.replace(/\.$/,'').toLowerCase();
      locations.set(index,{key,section,addresses,end});
      if(!entries.has(key))entries.set(key,{name:name.replace(/\.$/,'').toUpperCase(),ips:[],systems:[],occurrences:0});
      const entry=entries.get(key);entry.occurrences++;
      entry.ips=[...new Set([...entry.ips,...addresses])];
      if(description && !entry.systems.includes(description.label))entry.systems.push(description.label);
    }
    const match=text(raw).match(/\b(?:GMUD|RFC)\s*[-:#]?\s*(\d{1,10})\b/i);
    const list=[...entries.values()];
    return {locations,number:match?.[1] || '',entries:list,duplicates:list.reduce((n,e)=>n+Math.max(0,e.occurrences-1),0)};
  }
  function compare(entry, record) {
    const issues=[]; let different=false;
    const add=(message,difference=false)=>{issues.push(message);different ||= difference;};
    if(entry.ips.length>1)add('IPs conflitantes no e-mail',true);
    if(entry.systems.length>1)add('SOs conflitantes no e-mail',true);
    if(record.missing)add('Não encontrado no CMDB');
    else {
      if(!record.ip)add('IP ausente no CMDB');
      else if(entry.ips.length && !entry.ips.includes(record.ip))add('IP divergente',true);
      const actual=os(record.os);
      if(!actual)add('SO não reconhecido no CMDB');
      for(const expected of entry.systems.map(os).filter(Boolean)) {
        if(!actual)break;
        if(actual.uncertain)add('Versão do SO não confirmada no CMDB');
        else if(expected.family!==actual.family || (expected.version && actual.version && expected.version!==actual.version) || (expected.distro && actual.distro && expected.distro!==actual.distro))add('SO divergente',true);
        else if(expected.version && !actual.version)add('Versão do SO ausente no CMDB');
      }
      if(record.status!=='Ligada')add('Estado CMDB: '+record.status);
      if(record.ambiguous)add('Múltiplos cadastros');
    }
    if(!entry.ips.length)add('IP não informado na GMUD');
    if(!entry.systems.length)add('SO não informado na GMUD');
    return {issues:[...new Set(issues)],level:different?'difference':issues.length?'review':'match'};
  }

  function titleFrom(raw){
    for(const line of String(raw||'').split(/\r?\n/)){
      const title=line.trim().replace(/^(?:assunto|subject)\s*:\s*/i,'');
      if(/^GMUD\s*[-:#]?\s*\d+\s*[-–—]\s*\S/i.test(title))return title;
      const trailing=title.match(/^(.+?)\s+[-–—]\s+GMUD\s*(\d+)$/i);
      if(trailing)return 'GMUD '+trailing[2]+' - '+trailing[1];
    }
    return '';
  }

  const systemField=/\b(?:(?:microsoft\s+)?windows\s+server|win|ws)\s*[/ -]?\s*(?:2003|2008|2012|2016|2019|2022|2025)(?:\s+R2)?(?:\s+\(64-bit\))?|\b(?:windows|debian|ubuntu|rocky|almalinux|centos|suse|sles|red hat|rhel|oracle linux|linux)(?:\s+linux)?\b/i;
  function systemLabel(row){
    const parsed=os(row?.os);
    if(!parsed || parsed.uncertain)return '';
    if(parsed.version)return 'WIN/'+parsed.version;
    return parsed.distro || '';
  }

  // Only format rows already identified as servers by the inventory parser.
  function serverCells(line){
    const match=line.trim().match(/^(\S+)[\s|]+((?:\d{1,3}\.){3}\d{1,3})(?:[\s|]+([\s\S]*))?$/);
    if(!match)return null;
    const [,host,ip,tail='']=match;
    const rest=tail.trim();
    const system=rest.match(systemField);
    const separated=rest.match(/^(.+?)(?:\s{2,}|\t|\s*\|\s*|\s+(?=via\s))/i);
    let so='';
    if(!/^via\s/i.test(rest)){
      if(separated)so=separated[1];
      else if(system?.index===0)so=system[0];
      else so=rest.split(/\s/)[0];
    }
    return [host,ip,so,rest.slice(so.length).replace(/^[\s|]+/,'')];
  }

  function formatBody(lines,servers,eol){
    const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const header=/^\s*(hostname:?)[\s|]+(IP:?)[\s|]+(S\.?O\.?:?)[\s|]+(OBS\.?:?)\s*$/i;
    const plain=[],html=[];
    const font='font:11pt Calibri,Arial,sans-serif;color:#000;';
    for(let i=0;i<lines.length;){
      const headings=lines[i].match(header);
      let j=i;
      if(headings)while(j<lines.length && header.test(lines[j]))j++;
      if(!servers.has(j)){
        const line=lines[i++];
        plain.push(line);
        html.push('<div style="white-space:pre-wrap;overflow-wrap:anywhere">'+(escape(line)||'<br>')+'</div>');
        continue;
      }
      const rows=headings?[headings.slice(1)]:[];
      while(servers.has(j))rows.push(servers.get(j++));
      i=j;
      const widths=[0,0,0];
      for(const cells of rows)widths.forEach((width,k)=>widths[k]=Math.max(width,cells[k].length));
      html.push('<table border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:auto;min-width:0;text-align:left">');
      rows.forEach((cells,index)=>{
        plain.push(cells.map((v,k)=>k===3?v:v.padEnd(widths[k]+3)).join('').trimEnd());
        const heading=headings && index===0;
        const tag=heading?'th':'td';
        const style=font+'border:0;background:#fff;padding:1pt 16pt 1pt 0;text-align:left;vertical-align:top;'+(heading?'font-weight:bold;':'');
        html.push('<tr>'+cells.map((v,k)=>'<'+tag+(heading?' scope="col"':'')+' style="'+style+(k<3?'white-space:nowrap;':'white-space:normal;')+'">'+escape(v)+'</'+tag+'>').join('')+'</tr>');
      });
      html.push('</table>');
    }
    return {alignedText:plain.join(eol),html:'<div lang="pt-BR" style="'+font+'">'+html.join('')+'</div>'};
  }

  function invitation(raw,rows,options={}){
    if(options.visa || rows.some(r=>/\b(?:visa|hyperativa|hiperativa)\b/i.test(r.client)||/^visa\d/i.test(r.query)))
      return email(rows,{visa:true});
    const body=bodyFrom(raw),source=extract(raw),eol=body.includes('\r\n')?'\r\n':'\n';
    const input=body.split(/\r?\n/),lines=[],servers=new Map(),seen=new Map(),byHost=new Map();
    const short=name=>name.toLowerCase().split('.')[0];
    for(const row of rows){
      byHost.set(short(row.name),row);
      for(const alias of row.correctedFrom||[])byHost.set(short(alias),row);
    }
    let removed=0,review=!rows.length;
    for(let i=0;i<input.length;i++){
      const loc=source.locations.get(i);
      if(!loc){lines.push(input[i]);continue;}
      let line=input.slice(i,loc.end+1).join(eol);
      i=loc.end;
      const row=byHost.get(short(loc.key)),ip=loc.addresses[0];
      if(!row || row.missing || row.ambiguous || !row.ip || (ip && ip!==row.ip && ip!==row.previousIp)){
        review=true;
      }else{
        if(row.warnings?.length)review=true;
        if(row.correctedFrom?.some(alias=>short(alias)===short(loc.key))){
          const start=line.toLowerCase().indexOf(loc.key);
          if(start>=0)line=line.slice(0,start)+row.name+line.slice(start+loc.key.length);
        }
        if(!ip && line.trim().toLowerCase()===loc.key)line+='    '+row.ip;
        if(ip){
          const pos=line.indexOf(ip);
          const rest=line.slice(pos+ip.length),field=rest.match(systemField);
          let suffix=rest;
          const label=systemLabel(row);
          if(label && field && /^[ \t\u00a0\u2000-\u200a|]*(?:S\.?O\.?\s*:\s*)?$/i.test(rest.slice(0,field.index)) && os(field[0])?.label!==os(label)?.label)
            suffix=rest.slice(0,field.index)+label+rest.slice(field.index+field[0].length);
          line=line.slice(0,pos)+row.ip+suffix;
        }
      }
      const id=loc.section+'|'+short(row?.name||loc.key);
      const signature=text(line).trim().replace(/\s+/g,' ').toLowerCase();
      if(!seen.has(id))seen.set(id,new Set());
      const variants=seen.get(id);
      if(variants.has(signature)){removed++;continue;}
      if(variants.size)review=true;
      variants.add(signature);
      const cells=serverCells(line);
      if(cells)servers.set(lines.length,cells);
      lines.push(line);
    }
    return {text:lines.join(eol),...formatBody(lines,servers,eol),review,removed,visa:false};
  }

  function email(rows, options={}) {
    const escape=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const font="font-family:'Times New Roman',Times,serif;";
    const bodyStyle=font+'font-size:12pt;line-height:150%;text-align:justify;text-indent:1.25cm;margin:0 0 12pt;';
    const paragraph=(value,indent=true)=>'<p style="'+(indent?bodyStyle:bodyStyle+'text-indent:0;text-align:left;')+'">'+value+'</p>';
    const cellStyle=font+'font-size:10pt;line-height:100%;text-align:left;text-indent:0;border:1px solid #000;padding:6px;color:#000;background-color:#fff;';
    const total=new Set(rows.map(r=>r.query)).size;
    const missing=new Set(rows.filter(r=>r.missing).map(r=>r.query)).size;
    const differences=new Set(rows.filter(r=>r.comparison.level==='difference').map(r=>r.query)).size;
    const review=new Set(rows.filter(r=>r.comparison.level==='review').map(r=>r.query)).size;
    const visa=Boolean(options.visa)||rows.some(r=>/\b(?:visa|hyperativa|hiperativa)\b/i.test(r.client)||/^visa\d/i.test(r.query));
    let name=String(options.name||'').trim() || (options.number?'GMUD '+options.number:'escopo de servidores');
    if(visa) {
      const identifiers=[...new Set(rows.flatMap(r=>[r.query,r.name,...r.expected.ips,r.ip]).filter(Boolean))].sort((a,b)=>b.length-a.length);
      for(const identifier of identifiers) name=name.replace(new RegExp(identifier.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),'');
      name=name.replace(/\bVISA\d+[\w.-]*\b/gi,'').replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,'').replace(/[\s|\-]+$/,'').trim();
    }
    const subject='Conferência de escopo - '+name;
    let plain='Prezados,\n\nEncaminhamos a conferência de '+name+', com base na lista recebida e no cadastro do CMDB.\n\nResumo da conferência:\n- VMs consultadas: '+total+'\n- Encontradas no CMDB: '+(total-missing)+'\n- Não encontradas: '+missing+'\n- Com dados divergentes: '+differences+'\n- Com revisão necessária: '+review+'\n';
    let html=paragraph('Prezados,',false)+paragraph('Encaminhamos a conferência de '+escape(name)+', com base na lista recebida e no cadastro do CMDB.')+paragraph('<strong>Resumo da conferência</strong><br>VMs consultadas: '+total+'<br>Encontradas no CMDB: '+(total-missing)+'<br>Não encontradas: '+missing+'<br>Com dados divergentes: '+differences+'<br>Com revisão necessária: '+review,false);
    if(!visa) {
      plain+='\nDetalhamento:\n';
      html+='<table style="border-collapse:collapse;width:100%;'+font+'font-size:10pt;line-height:100%;text-align:left;margin:0 0 12pt" border="1" cellpadding="6"><thead><tr>'+['VM','IP GMUD','SO GMUD','IP CMDB','SO CMDB','Cliente','Conferência'].map(label=>'<th scope="col" style="'+cellStyle+'font-weight:bold;">'+label+'</th>').join('')+'</tr></thead><tbody>';
      for(const r of rows){const values=[r.query,r.expected.ips.join(' | ')||'Não informado',r.expected.systems.join(' | ')||'Não informado',r.ip||'Não informado',r.os||'Não informado',r.client||'Não informado',r.comparison.issues.join('; ')||'Conferido'];plain+=values.join(' | ')+'\n';html+='<tr>'+values.map(v=>'<td style="'+cellStyle+'">'+escape(v)+'</td>').join('')+'</tr>';}
      html+='</tbody></table>';
    }
    const closing=(differences||review||missing?'Solicitamos a validação dos itens pendentes antes de utilizar o escopo na atividade.':'Não foram identificadas divergências nos dados comparados.')+'\n\nEsta conferência reflete os dados consultados no CMDB e não comprova a aplicação de patches.\n\nEm caso de dúvidas, estamos à disposição.\nAtenciosamente,';
    const closingHtml=closing.split('\n\n').map((value,index,all)=>paragraph(escape(value).replace(/\n/g,'<br>'),index!==all.length-1)).join('');
    return {subject,text:plain+'\n'+closing,html:'<div lang="pt-BR" style="'+font+'font-size:12pt;line-height:150%;text-align:justify;color:#000;background-color:#fff;">'+html+closingHtml+'</div>',visa,cc:'noc@br.clara.net; henrique.urbaninho@claranet.com; filipe.evangelista@claranet.com; aliffe.santos@claranet.com'};
  }
  const api={extract,compare,os,email,invitation,titleFrom};
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.CmdbGmud=api;
})(typeof window==='object'?window:globalThis);
