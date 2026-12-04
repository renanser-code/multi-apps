const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const context=vm.createContext({});
vm.runInContext(html.split('// CORE-BEGIN')[1].split('// CORE-END')[0]+'\nthis.core=CmdbCore;',context);
const core=context.core;
const plain=value=>JSON.parse(JSON.stringify(value));
const db=core.index(core.normalize([
  {HostName:'SV-APP01.example.local',Customer:'CLIENTE A',IP:'192.0.2.1',SO:'Windows Server 2022',Status:'OFF'},
  {HostName:'SV-APP01.example.local',Customer:'CLIENTE A',IP:'192.0.2.1',SO:'Windows Server 2022',Status:'ON'},
  {HostName:'SV-APP01.example.local',Customer:'CLIENTE A',IP:'192.0.2.1',SO:'Windows Server 2022',Status:'ON'},
  {HostName:'SV-APP01.other.local',Customer:'CLIENTE B',IP:'192.0.2.2',SO:'Windows Server 2019',Status:'OFF'},
  {HostName:'REDIS-01',Customer:'CLIENTE A',IP:'192.0.2.3',SO:'Debian Linux',Status:'ON'},
  {HostName:'VM-NOIP',Customer:'CLIENTE A',IP:'-',Status:'Ligada'},
  {HostName:'SV-APP010',Customer:'CLIENTE C',IP:'192.0.2.10',Status:'ON'}
]));
test('parsing normalizes separators and duplicates without treating IPs or mail as hostnames',()=>{
  assert.deepEqual(plain(core.parse('SV-APP01\nsv-app01; REDIS-01, 192.0.2.1 admin@example.com')),['SV-APP01','REDIS-01']);
});
test('all customers remain visible and duplicate records prefer ON',()=>{
  const r=core.query(['SV-APP01'],db);
  assert.equal(r.rows.length,2); assert.equal(r.ambiguous,1);
  assert.equal(r.rows.find(x=>x.client==='CLIENTE A').status,'Ligada');
  assert.equal(r.rows.find(x=>x.client==='CLIENTE B').status,'Desligada');
  assert(!r.rows.some(x=>x.ip==='192.0.2.10'));
});
test('FQDN is exact, not a short-name fallback across domains',()=>{
  assert.equal(core.query(['SV-APP01.example.local'],db).rows.length,1);
  assert.equal(core.query(['SV-APP01.wrong.local'],db).missing,1);
});
test('missing and incomplete records remain explicit',()=>{
  const r=core.query(['REDIS-01','ABSENT01','VM-NOIP'],db);
  assert.equal(r.found,2);assert.equal(r.missing,1);assert.equal(r.total,3);
  assert.equal(r.rows.find(x=>x.name==='VM-NOIP').ip,'');
  assert.equal(r.rows.find(x=>x.name==='ABSENT01').status,'Não encontrado');
});
test('malformed API data is rejected',()=>{
  assert.throws(()=>core.normalize({records:[]}));
  assert.throws(()=>core.normalize([{bad:'shape'}]));
  assert.equal(core.normalize([]).length,0);
});
test('CSV quotes values and neutralizes spreadsheet formulas',()=>{
  const csv=core.csv([{query:'VM01',name:'VM01',ip:'192.0.2.1',client:'=CMD("x")',status:'ON',os:'Linux'}]);
  assert(csv.startsWith('\ufeff'));assert(csv.includes('"\'=CMD(""x"")"'));
});
test('the standalone page parses and includes no public CORS proxy or persistent inventory',()=>{
  for(const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(script[1]);
  assert(!/corsproxy|localStorage|sessionStorage/.test(html));
  assert(html.includes('src="claranet-logo.svg" alt="Claranet"'));
  assert(fs.readFileSync(path.join(__dirname,'claranet-logo.svg'),'utf8').includes('<svg'));
});
test('comparison CSV keeps GMUD and CMDB values in separate columns',()=>{
  const csv=core.csv([{query:'VM01',name:'VM01',ip:'192.0.2.2',client:'CLIENTE',status:'Ligada',os:'Windows Server 2022',expected:{ips:['192.0.2.1'],systems:['Windows Server 2016']},comparison:{issues:['IP divergente','SO divergente']}}]);
  assert(csv.includes('"IP GMUD";"SO GMUD";"IP CMDB";"SO CMDB"'));
  assert(csv.includes('"192.0.2.1";"Windows Server 2016";"192.0.2.2";"Windows Server 2022"'));
});
