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
    const entries=new Map(); let table=false;
    for(const original of String(raw || '').split(/\r?\n/)) {
      const line=text(original).replace(/\\/g,'').replace(/\*\*/g,'').trim().replace(/^[-*]\s+/, '');
      if(!line)continue;
      if(/^(?:hostname|servidor(?:es)?|computer name)\s*[:|]/i.test(line)){table=true;continue;}
      if(/^(?:\d+\s*[ao]?\s*etapa|time(?:\s|:)|plano de rollback|listagem completa|patches(?:\s|:)|windows\s+server\b|linux\s*$|report(?:\s|:|$)|status das|legendas|pre-requisitos|contatos|={3,}|_{3,})/i.test(line)){table=false;continue;}
      if(/https?:\/\/|@|\b\d{2}\/\d{2}\/\d{4}\b/.test(line))continue;
      const name=line.match(/^([a-z][a-z0-9_.-]{1,252})(?=\s|$)/i)?.[1];
      if(!name || /^(?:senhores|ola|tudo|hostname|ip|so|obs|email|telefone|gmud|kb\d+|patch|atualizacao|aprovacao|snapshot|snapshot[s]?|via|finalizada|reiniciar|validar|enviar|abrir|orquestrar|garantir|colocar|voltar|informar|agendar|agendem|cancelar|tirar|criar|acompanhar|para|as|os|ic[s]?)$/i.test(name))continue;
      const addresses=ips(line), description=os(line.slice(name.length));
      const standalone=line===name && (/[\d]/.test(name)||name.includes('-')||name.includes('.'));
      if(!table && !standalone && !(addresses.length && description))continue;
      if(!table && standalone && !/\d/.test(name))continue;
      if(!table && !standalone && !/[\d.-]/.test(name))continue;
      const key=name.replace(/\.$/,'').toLowerCase();
      if(!entries.has(key))entries.set(key,{name:name.replace(/\.$/,'').toUpperCase(),ips:[],systems:[],occurrences:0});
      const entry=entries.get(key);entry.occurrences++;
      entry.ips=[...new Set([...entry.ips,...addresses])];
      if(description && !entry.systems.includes(description.label))entry.systems.push(description.label);
    }
    const match=text(raw).match(/\b(?:GMUD|RFC)\s*[-:#]?\s*(\d{1,10})\b/i);
    const list=[...entries.values()];
    return {number:match?.[1] || '',entries:list,duplicates:list.reduce((n,e)=>n+Math.max(0,e.occurrences-1),0)};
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
  const api={extract,compare,os};
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.CmdbGmud=api;
})(typeof window==='object'?window:globalThis);
