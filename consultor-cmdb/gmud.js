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
  function extract(raw) {
    const entries=new Map(), locations=new Map();
    let table=false, section=0, index=-1;
    const input=String(raw || '').split(/\r?\n/);
    for(const original of input) {
      index++;
      const line=text(original).replace(/\\/g,'').replace(/\*\*/g,'').trim().replace(/^[-*•]\s*/, '');
      if(!line)continue;
      if(/^(?:\d+\s*[ao]?\s*etapa|listagem\b)/i.test(line)){section++;table=false;continue;}
      if(/^(?:hostname|servidor(?:es)?|computer name)\s*[:|]/i.test(line)){table=true;continue;}
      if(/^(?:\d+\s*[ao]?\s*etapa|time(?:\s|:)|plano de rollback|listagem completa|patches(?:\s|:)|windows\s+server\b|linux\s*$|report(?:\s|:|$)|status das|legendas|pre-requisitos|contatos|={3,}|_{3,})/i.test(line)){table=false;continue;}
      if(/https?:\/\/|@|\b\d{2}\/\d{2}\/\d{4}\b/.test(line) && !ips(line).length)continue;
      const name=line.match(/^([a-z][a-z0-9_.-]{1,252})(?=\s|$)/i)?.[1];
      if(!name || /^(?:senhores|ola|tudo|hostname|ip|so|obs|email|telefone|gmud|kb\d+|patch|atualizacao|aprovacao|snapshot|snapshot[s]?|via|finalizada|reiniciar|validar|enviar|abrir|orquestrar|garantir|colocar|voltar|informar|agendar|agendem|cancelar|tirar|criar|acompanhar|para|as|os|ic[s]?)$/i.test(name))continue;
      const next=text(input[index+1]).trim();
      const split=line===name && /^(?:\d{1,3}\.){3}\d{1,3}(?:\s|$)/.test(next);
      const addresses=ips(split?next:line);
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

  function invitation(raw, rows, options={}) {
    const source=extract(raw);
    const short=name=>name.toLowerCase().split('.')[0];
    const byHost=new Map(rows.map(row=>[short(row.name),row]));
    const aliases=new Map();
    for(const row of rows)for(const original of row.correctedFrom || [])aliases.set(short(original),row);
    const draft=email(rows,options);
    if(draft.visa)return draft;
    const input=String(raw).split(/\r?\n/), lines=[], seen=new Map(), owners=new Map();
    let removed=0, review=!rows.length || rows.some(r=>r.missing || r.ambiguous || r.warnings?.length);
    for(let i=0;i<input.length;i++){
      const location=source.locations.get(i);
      if(!location){lines.push(input[i]);continue;}
      const original=short(location.key);
      const correction=aliases.get(original);
      const host=correction?short(correction.name):original, row=byHost.get(host);
      const id=location.section+'|'+host;
      let line=input.slice(i,location.end+1).join('\n');
      i=location.end;
      if(correction){
        const start=line.toLowerCase().indexOf(location.key);
        if(start>=0)line=line.slice(0,start)+correction.name+line.slice(start+location.key.length);
        else review=true;
      }
      if(!row || !row.ip || location.addresses.some(ip=>ip!==row.ip))review=true;
      const note=text(line).trim().replace(/^[-*•]\s*/,'').replace(/^\S+/,'')
        .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,'').replace(/\s+/g,' ').trim();
      if(seen.has(id)){
        const previous=seen.get(id);
        if(note && !previous.notes.has(note.toLowerCase())){
          lines[previous.at]+=' | '+note;
          previous.notes.add(note.toLowerCase());
          review=true;
        }
        removed++;continue;
      }
      seen.set(id,{at:lines.length,notes:new Set([note.toLowerCase()])});
      if(!location.addresses.length && row?.ip && !row.missing && !row.ambiguous){
        const token=correction?correction.name.toLowerCase():location.key;
        const start=line.toLowerCase().indexOf(token);
        if(start>=0){
          const end=start+token.length;
          line=line.slice(0,end)+'    '+row.ip+line.slice(end);
        }
      }
      line=line.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g,ip=>{
        const pair=location.section+'|'+ip;
        if(!owners.has(pair)){owners.set(pair,host);return ip;}
        if(owners.get(pair)===host)return '';
        review=true;return '[IP em revisão]';
      });
      lines.push(line);
    }
    const plain=lines.join(String(raw).includes('\r\n')?'\r\n':'\n');
    const html=lines.map(line=>line.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/\t/g,'&emsp;&emsp;').replace(/ {2,}/g,s=>'&nbsp;'.repeat(s.length))).join('<br>');
    return {...draft,removed,review,text:plain,
      subject:String(options.name||'').trim() || (source.number?'GMUD '+source.number:'GMUD DE ATUALIZAÇÕES PATCHES DE SEGURANÇA'),
      html:'<div lang="pt-BR" style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.4;color:#111;overflow-wrap:anywhere">'+html+'</div>'};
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
  const api={extract,compare,os,email,invitation};
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.CmdbGmud=api;
})(typeof window==='object'?window:globalThis);
