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
      if(!line || titleFrom(line))continue;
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

  function buildSchedule(subject,lines){
    const header='HOSTNAME:\tIP:\tSO:\tOBS:';
    const storage=lines.filter(l=>/via\s+storage/i.test(l));
    const virtual=lines.filter(l=>/via\s+virtualizador/i.test(l));
    const backup=lines.filter(l=>/\b(?:DBA|backup|banco de dados)\b/i.test(l));
    const teams=['Time de Command','Time de Backup','Time de CCP','Time Cliente'];
    const steps=[
      ['Time Command','- Abrir GMUD.','- Orquestrar equipes.'],
      ['Time Backup','- Confirmar a integridade dos backups dos servidores de banco de dados.',...(backup.length?[header,...backup]:[])],
      ['Time CCP','- Tirar o snapshot via storage dos servidores maiores que 3 TB, quando aplicável.',...(storage.length?[header,...storage]:[])],
      ['Time de Command Center','- Tirar snapshot via virtualizador.',...(virtual.length?[header,...virtual]:[])],
      ['Time de Command Center','- Colocar os ICs em manutenção.','- Reiniciar as VMs e verificar a integridade após a inicialização.','- Criar a política no Patch Manager e acompanhar a atividade.','- Em caso de erro, seguir com a aplicação manual dos patches.','- Reiniciar as máquinas que solicitarem.','- Validar a instalação dos KBs dentro da janela do cliente.','- Verificar se a atualização automática pelo Windows Update está desabilitada.'],
      ['Time Cliente','- Validar o funcionamento do ambiente.'],
      ['Time de Command Center','- Enviar ao cliente o relatório das máquinas atualizadas e pendentes conforme a seção Status das atualizações.','- Agendar a remoção dos snapshots do virtualizador após 48 horas.','- Cancelar a atividade de rollback caso não seja necessária.']
    ];
    return ['Olá, pessoal!','Tudo bem?','',
      'Estou organizando esta reunião para acompanhamento na execução da '+subject+', conforme cronograma abaixo.','',
      'IMPORTANTE: AVANÇAR A GMUD ATÉ CONCLUIR AS ETAPAS DE EXECUÇÃO E VERIFICAÇÃO.','',
      'Time de Command: responsável pela execução desta GMUD.',
      'OBS: Não esquecer de enviar o relatório ao cliente informando o status final da atividade.','',
      '============================ CRONOGRAMA =================================','','ATUAÇÕES:','',
      ...steps.flatMap((step,i)=>[(i+1)+'ª ETAPA',...step,'']),
      'PLANO DE ROLLBACK:','- Voltar o snapshot retirado no início da atividade.','',
      'LISTAGEM SERVIDORES','',header,...lines,'',
      'PATCHES DISPONIBILIZADOS','Atualizações de segurança aplicáveis aos sistemas da listagem.','',
      'REPORT:','','Status das atualizações:','Pré-requisitos:','= Aprovação da GMUD','= ICs em manutenção','= Snapshot','',
      'LEGENDAS','= Atualização concluída','= Pendente','= Em andamento','= Não realizadas | reagendar','',
      '============================ CONTATOS ====================================','','TIMES DE ATUAÇÃO',...teams];
  }

  function formattedInvitation(lines){
    const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const html=[];
    let table=false;
    const flat=lines.flatMap(s=>s.split(/\r?\n/));
    for(const [i,line] of flat.entries()){
      const header=/^\s*(?:SERVIDORES:\s*)?HOSTNAME:\s*IP:/i.test(line);
      if(header && flat[i+1]?.trim().startsWith('HOSTNAME:'))continue;
      const fields=line.trim().match(/^(\S+)\s+((?:\d{1,3}\.){3}\d{1,3})\s+(.+?)(?:\t+|\s{2,}|\s+(?=via\s))(.+)$/i);
      if(table && !fields){html.push('</table>');table=false;}
      if(header || fields){
        if(!table)html.push('<table style="border-collapse:collapse;width:100%;font:10pt Calibri,Arial,sans-serif">');
        table=true;
        const cells=header?['HOSTNAME','IP','SO','OBS']:fields.slice(1);
        html.push('<tr>'+cells.map(s=>'<td style="border:1px solid #bcc6d0;padding:5px 8px;'+(header?'background:#e8edf3;font-weight:bold;':'')+'">'+escape(s)+'</td>').join('')+'</tr>');
      }else{
        const value=escape(line).replace(/https?:\/\/[^\s<>]+?(?=&gt;|\s|$)/gi,url=>'<a href="'+url.replace(/"/g,'&quot;')+'">'+url+'</a>').replace(/\t/g,'&emsp;&emsp;').replace(/ {2,}/g,s=>'&nbsp;'.repeat(s.length));
        html.push((/^(?:\d+ª ETAPA|IMPORTANTE:|={3}|PLANO DE ROLLBACK|LISTA|PATCHES |REPORT:|LEGENDAS|TIMES DE ATUAÇÃO)/i.test(line)?'<strong>'+value+'</strong>':value)+'<br>');
      }
    }
    if(table)html.push('</table>');
    return html.join('');
  }

  function invitation(raw, rows, options={}) {
    const source=extract(raw);
    const short=name=>name.toLowerCase().split('.')[0];
    const byHost=new Map(rows.map(row=>[short(row.name),row]));
    const aliases=new Map();
    for(const row of rows)for(const original of row.correctedFrom || [])aliases.set(short(original),row);
    const number=source.number || options.number;
    const subject=String(options.name||'').trim() || titleFrom(raw) ||
      (number?'GMUD '+number:'GMUD DE ATUALIZAÇÕES PATCHES DE SEGURANÇA');
    const draft=email(rows,{...options,name:subject});
    if(draft.visa)return draft;
    const input=String(raw).split(/\r?\n/), lines=[], seen=new Map(), owners=new Map();
    const listOnly=options.complete && rows.length && !/^(?:\s*(?:Olá|Prezados|Senhores|Estou organizando|Time |OBS:|\d+ª ETAPA)|.*(?:CRONOGRAMA|ROLLBACK|CONTATOS|reunião do Microsoft Teams|PATCHES DISPONIBILIZADOS))/im.test(raw);
    const details=new Map();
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
      if(row && !row.missing && !row.ambiguous){
        if(row.previousIp && location.addresses.includes(row.previousIp))
          line=line.replace(row.previousIp,row.ip);
        const label=systemLabel(row);
        const offset=row.ip?line.indexOf(row.ip):-1;
        if(label && offset>=0){
          const end=offset+row.ip.length;
          const rest=line.slice(end);
          const field=rest.match(systemField);
          if(field && !rest.slice(0,field.index).replace(/[\s|:()=-]|\b(?:OS|SO)\b/gi,'')){
            const supplied=os(field[0]);
            if(supplied?.label!==os(row.os)?.label)line=line.slice(0,end)+rest.replace(systemField,label);
          }else if(!field && !rest.trim())line+='    '+label;
        }
      }
      if(!row || !row.ip || location.addresses.some(ip=>ip!==row.ip && ip!==row.previousIp))review=true;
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
      details.set(host,lines.length-1);
    }
    if(options.complete && listOnly){
      const records=rows.map(row=>{
        const original=lines[details.get(short(row.name))];
        if(original && ips(original).length)return original;
        return [row.name,row.ip!==row.name?row.ip:'',systemLabel(row)||row.os].filter(Boolean).join('    ');
      });
      lines.splice(0,lines.length,...buildSchedule(subject,records));
    }else if(options.complete && /GMUD\s*[-:#]?\s*\d+/i.test(subject)){
      const intro=lines.findIndex(line=>/execução da GMUD/i.test(line));
      if(intro>=0)lines[intro]=lines[intro].replace(/execução da GMUD(?: DE ATUALIZAÇÕES PATCHES DE SEGURANÇA|\s+\d+[^,]*)?/i,()=> 'execução da '+subject);
      else if(!lines.some(line=>line.includes(subject)))lines.unshift(subject,'');
    }
    const plain=lines.join(String(raw).includes('\r\n')?'\r\n':'\n');
    const html=formattedInvitation(lines);
    return {...draft,removed,review,text:plain,subject,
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
  const api={extract,compare,os,email,invitation,titleFrom};
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.CmdbGmud=api;
})(typeof window==='object'?window:globalThis);
