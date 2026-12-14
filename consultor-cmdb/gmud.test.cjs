const {test}=require('node:test');
const assert=require('node:assert/strict');
const gmud=require('./gmud.js');
const rows=Array.from({length:10},(_,i)=>`APPTEST${String(i+1).padStart(2,'0')}\u2002\u2002192.0.2.${i+1}\u2002WIN/2016\u2002Via Virtualizador`);
const mail=['Olá, pessoal!','Time Cliente: Nome de Teste','Email: teste@example.com','Telefone: 11 99999-0000','ATUAÇÕES:','2ª ETAPA','HOSTNAME: IP: SO: OBS:',...rows,'3ª ETAPA','Time Command Center: Equipe','- Criar politica no Patch Manager;','5ª ETAPA','Time Cliente: Equipe','LISTAGEM COMPLETA DE SERVIDORES:','HOSTNAME: IP: SO: OBS:',...rows,'PATCHES DISPONIBILIZADOS - NOVEMBRO/2026','Windows Server 2016','KB5131291','LEGENDAS','- Atualização concluída'].join('\n');
test('10 duplicated VM rows produce 10 unique entries without contacts or patch headers',()=>{
  const result=gmud.extract(mail);
  assert.equal(result.entries.length,10);assert.equal(result.duplicates,10);assert.equal(result.number,'');
  assert(result.entries.every(e=>e.systems[0]==='Windows Server 2016' && e.ips.length===1 && e.occurrences===2));
});
test('extracts GMUD number and standalone table names without assigning IP or OS',()=>{
  const result=gmud.extract('GMUD 1234 - CLIENTE\nHOSTNAME: IP: SO:\nVISA099-X\nREDIS-TEST01\nPLANO DE ROLLBACK:\n- Voltar snapshot');
  assert.equal(result.number,'1234');assert.equal(result.entries.length,2);
  assert(result.entries.every(e=>!e.ips.length && !e.systems.length));
});
test('conflicting repeats are preserved, not silently replaced',()=>{
  const result=gmud.extract('HOSTNAME: IP: SO:\nAPPTEST01 192.0.2.1 WIN/2016\nAPPTEST01 192.0.2.2 WIN/2022');
  assert.deepEqual(result.entries[0].ips,['192.0.2.1','192.0.2.2']);
  const r=gmud.compare(result.entries[0],{ip:'192.0.2.1',os:'Windows Server 2016',status:'Ligada'});
  assert.equal(r.level,'difference');assert(r.issues.includes('SOs conflitantes no e-mail'));
});
test('equal known IP and SO match, while changes are reported independently',()=>{
  const entry=gmud.extract(rows[0]).entries[0];
  assert.equal(gmud.compare(entry,{ip:'192.0.2.1',os:'Microsoft Windows Server 2016 (64-bit)',status:'Ligada'}).level,'match');
  const mismatch=gmud.compare(entry,{ip:'192.0.2.99',os:'Windows Server 2022',status:'Ligada'});
  assert(mismatch.issues.includes('IP divergente'));assert(mismatch.issues.includes('SO divergente'));
});
test('generic Linux matches a distro, but explicit distro differences do not',()=>{
  assert.equal(gmud.compare({ips:['192.0.2.1'],systems:['Linux']},{ip:'192.0.2.1',os:'Debian GNU/Linux 12',status:'Ligada'}).level,'match');
  assert.equal(gmud.compare({ips:['192.0.2.1'],systems:['Ubuntu Linux']},{ip:'192.0.2.1',os:'Debian GNU/Linux 12',status:'Ligada'}).level,'difference');
});
test('missing records, OFF states, ambiguities and uncertain versions require review',()=>{
  const entry={ips:['192.0.2.1'],systems:['Windows Server 2016']};
  assert.equal(gmud.compare(entry,{missing:true}).level,'review');
  for(const record of [{status:'Desligada'}, {status:'Ligada',ambiguous:true}, {status:'Ligada',os:'Windows Server 2016 or later (64-bit)'}]){
    assert.equal(gmud.compare(entry,{ip:'192.0.2.1',os:'Windows Server 2016',...record}).level,'review');
  }
});
test('no usable table produces no invented VM or GMUD number',()=>{
  assert.deepEqual(gmud.extract('Olá, pessoal!\nTime Command Center: Nome\nContato: nome@example.com\nCriar-politica\nWindows Server 2016\nKB5131291').entries,[]);
});
test('hostname prefixes resembling section labels are not discarded',()=>{
  assert.equal(gmud.extract('HOSTNAME: IP: SO:\nWINDOWS-SRV01 192.0.2.1 WIN/2016\nTIME-SRV02 192.0.2.2 LINUX').entries.length,2);
});
test('conference email preserves non-VISA details and does not claim patch execution',()=>{
  const entry={name:'APPTEST01',ips:['192.0.2.1'],systems:['Windows Server 2016']};
  const record={query:entry.name,name:entry.name,ip:'192.0.2.2',os:'Windows Server 2022',client:'CLIENTE TESTE',status:'Ligada',expected:entry};
  record.comparison=gmud.compare(entry,record);
  const draft=gmud.email([record],{name:'GMUD 1234 - CLIENTE TESTE | SEGURANÇA'});
  for(const value of ['APPTEST01','192.0.2.1','192.0.2.2','IP divergente','SO divergente'])assert(draft.text.includes(value));
  assert(draft.text.includes('não comprova a aplicação de patches'));
  assert(draft.cc.includes('noc@br.clara.net'));
  assert(!draft.cc.includes('ronald.magalhaes'));
  assert(draft.html.includes('<table'));
});
test('conference email for VISA is summary-only, including a clean subject without omission markers',()=>{
  const entry={name:'VISA099',ips:['192.0.2.1'],systems:['Windows Server 2016']};
  const record={query:entry.name,name:entry.name+'.example.local',ip:'192.0.2.2',os:'Windows Server 2022',client:'VISA-HYPERATIVA',status:'Ligada',expected:entry};
  record.comparison=gmud.compare(entry,record);
  const draft=gmud.email([record],{name:'GMUD 1234 - VISA | VISA099 192.0.2.1'});
  for(const value of [draft.subject,draft.text,draft.html]) assert(!/VISA099|192\.0\.2\.[12]|omitido/i.test(value));
  assert(!draft.html.includes('<table'));
});
module.exports={mail};
test('formatted client email carries inline academic-style typography independently of the preview CSS',()=>{
  const entry={name:'APPTEST01',ips:['192.0.2.1'],systems:['Windows Server 2016']};
  const record={query:entry.name,name:entry.name,ip:'192.0.2.1',os:'Windows Server 2016',client:'CLIENTE',status:'Ligada',expected:entry};
  record.comparison=gmud.compare(entry,record);
  const draft=gmud.email([record],{name:'GMUD 1234 - CLIENTE'});
  assert(draft.html.includes("font-family:'Times New Roman',Times,serif"));
  assert(draft.html.includes('font-size:12pt;line-height:150%;text-align:justify;text-indent:1.25cm'));
  assert(draft.html.includes('font-size:10pt;line-height:100%;text-align:left'));
  assert(!draft.html.includes('Arial'));
  assert(draft.text.includes('APPTEST01 | 192.0.2.1'));
});

function verified(raw) {
  return gmud.extract(raw).entries.map(expected=>({
    name:expected.name,query:expected.name,ip:expected.ips[0],client:'Teste',expected,
    comparison:{level:'match',issues:[]},status:'Ligada',os:'Windows Server 2016'
  }));
}
test('invitation keeps separate stages, contacts and notes, consolidating within each list',()=>{
  const duplicate=mail.replaceAll(rows[0],rows[0]+'\n'+rows[0].toLowerCase());
  const draft=gmud.invitation(duplicate,verified(duplicate),{name:'GMUD 123'});
  assert.equal(draft.removed,2);
  assert.equal(draft.text,mail);
  assert.equal(draft.subject,undefined);
  assert(!draft.html.includes('Resumo da conferência'));
});
test('partial results, different notes and inconsistent addresses still produce a draft',()=>{
  const records=verified(mail);
  assert.equal(gmud.invitation(mail,records.slice(1)).text,mail);
  const draft=gmud.invitation(mail.replace(rows[0],rows[0]+'\n'+rows[0]+' extra'),records);
  assert(draft.text.includes('extra'));assert(draft.review);
  assert(gmud.invitation(mail.replace('192.0.2.1','192.0.2.99'),records).review);
});
test('escaped invitation preserves text, includes missing confirmed IP and respects VISA privacy',()=>{
  const raw='<img src=x>\r\nHOSTNAME: IP: SO:\r\nAPPTEST01';
  const records=verified(raw);
  records[0].ip='192.0.2.1';
  const draft=gmud.invitation(raw,records);
  assert(!draft.html.includes('<img'));
  assert.equal(draft.text,raw+'    192.0.2.1');
  const summary=gmud.invitation(raw,records,{visa:true});
  assert(!/APPTEST01|192\.0\.2\.1|src=x/.test(summary.text+summary.html));
});

test('multiline input survives without CMDB, removing only repeated blocks',()=>{
  const block='VM-DEMO01\n192.0.2.5 WIN/2019\nVia Commvault';
  const input=block+'\n'+block;
  assert.deepEqual(gmud.extract(input).entries[0].ips,['192.0.2.5']);
  const draft=gmud.invitation(input,[]);
  assert.equal(draft.text,block);
  assert(draft.review);
  assert.equal(gmud.invitation('Olá, pessoal!',[]).text,'Olá, pessoal!');
});

test('corrected hostname is used once per stage, preserving observation and untouched input',()=>{
  const raw='2ª ETAPA\nVM-BAD01 192.0.2.1 WIN/2022\nVM-NEW01 192.0.2.1 WIN/2022\nLISTAGEM SERVIDORES\nVM-BAD01\n192.0.2.1 WIN/2022\nVia Storage';
  const row=verified(raw)[0];
  row.name='VM-NEW01';row.correctedFrom=['VM-BAD01'];
  const draft=gmud.invitation(raw,[row]);
  assert.equal(draft.removed,1);
  assert.equal(draft.text.match(/VM-NEW01/g).length,2);
  assert(!draft.html.includes('VM-BAD01'));
  assert(draft.text.includes('Via Storage'));
  assert(raw.includes('VM-BAD01'));
});

test('a bare list retains only its validated fields and notes',()=>{
  const title='GMUD 123 - TESTE | ATUALIZAÇÕES DE SEGURANÇA';
  const raw='VM-OLD01 192.0.2.1 WIN/2019 VIA VIRTUALIZADOR';
  const row=verified(raw)[0];
  Object.assign(row,{name:'VM-NEW01',correctedFrom:['VM-OLD01'],ip:'192.0.2.2',previousIp:'192.0.2.1',os:'Windows Server 2022'});
  const draft=gmud.invitation(raw,[row],{complete:true,name:title});
  assert.equal(draft.text,'VM-NEW01 192.0.2.2 WIN/2022 VIA VIRTUALIZADOR');
  assert(!/VM-OLD01|WIN\/2019/.test(draft.text));
  assert.equal(gmud.titleFrom('Assunto: '+title),title);
  assert.equal(gmud.titleFrom('TESTE | ATUALIZAÇÕES DE SEGURANÇA - GMUD 123'),title);
});
test('an existing invitation retains team and observation text',()=>{
  const raw='Olá, pessoal!\nTime Cliente: Teste\nVM-OLD01 192.0.2.1 WIN/2019 Via Storage | texto livre';
  const row=verified(raw)[0];row.os='Windows Server 2022';
  const draft=gmud.invitation(raw,[row],{complete:true,name:'GMUD 123 - TESTE'});
  assert.equal(draft.text,raw.replace('2019','2022'));
});

test('copies only the body, preserving both lists, whitespace, observations, patches and contacts',()=>{
  const vm='VM-OLD01\u2002\u2002192.0.2.1\tWIN/2019  Via Storage & OBS: 192.0.2.9 WIN/2019';
  const header='HOSTNAME: IP: SO: OBS:';
  const body=['Olá, pessoal!','Tudo bem?','','2ª ETAPA',header,header,vm,'LISTA COMPLETA DE SERVIDORES:',header,vm,
    'PATCHES DISPONIBILIZADOS','Windows Server 2019: KB123','===== CONTATOS =====','Time: @Teste','Telefone  : 00 0000-0000'].join('\r\n');
  const raw='De: exemplo@example.org\r\nAssunto: GMUD 123 - TESTE\r\n\r\n'+body+'\r\n\r\nMicrosoft Teams\r\nVM-OTHER 192.0.2.8';
  const records=verified(raw);
  assert.equal(records.length,1);
  Object.assign(records[0],{name:'VM-NEW01',correctedFrom:['VM-OLD01'],previousIp:'192.0.2.1',ip:'192.0.2.2',os:'Windows Server 2022'});
  const draft=gmud.invitation(raw,records);
  assert.equal(draft.text,body.replaceAll(vm,'VM-NEW01\u2002\u2002192.0.2.2\tWIN/2022  Via Storage & OBS: 192.0.2.9 WIN/2019'));
  assert.equal(draft.removed,0);
  assert(!/Assunto:|Microsoft Teams|VM-OTHER/.test(draft.html));
  assert.equal(gmud.invitation(raw,[]).text,body);
  records[0].ambiguous=true;
  assert.equal(gmud.invitation(raw,records).text,body);
});
test('copying from a markdown message unwraps line breaks and preserves the greeting',()=>{
  const raw='Assunto: Teste\\\nOlá, pessoal!\\\n\\\n\\- Exemplo\\\n&#x20;\\\n\\=== CONTATOS\nTelefone: 0000\nRodapé';
  assert.equal(gmud.invitation(raw,[]).text,'Olá, pessoal!\n\n- Exemplo\n \n=== CONTATOS\nTelefone: 0000');
});

test('server lists align independently after correction, including repeated headers and wrapped rows',()=>{
  const header='HOSTNAME:\u2002\u2002IP:\tSO:   OBS:';
  const raw=['Olá, pessoal!',header,header,'VM-01 192.0.2.5 WIN/2019 Via Storage & <teste>',
    'VM-02','192.0.2.121 Windows Server 2019','Via Backup','3ª ETAPA','Texto original',header,'VM-03 192.0.2.4 WIN/2019 Via Storage'].join('\n');
  const records=verified(raw);
  Object.assign(records[0],{name:'VM-CORRECTED-001',correctedFrom:['VM-01']});
  const draft=gmud.invitation(raw,records);
  assert.equal(draft.html.match(/<table /g).length,2);
  assert.equal(draft.html.match(/<th /g).length,8);
  assert.equal(draft.html.match(/<td /g).length,12);
  assert(draft.html.includes('Via Storage &amp; &lt;teste&gt;'));
  const [,heading,first,second,stage,prose]=draft.alignedText.split('\n');
  assert.equal(stage,'3ª ETAPA');
  assert.equal(prose,'Texto original');
  assert(first.startsWith('VM-CORRECTED-001'));
  for(const line of [first,second]){
    assert.equal(line.indexOf('192.'),heading.indexOf('IP:'));
    assert.equal(line.indexOf('WIN/'),heading.indexOf('SO:'));
    assert.equal(line.indexOf('Via'),heading.indexOf('OBS:'));
  }
});
