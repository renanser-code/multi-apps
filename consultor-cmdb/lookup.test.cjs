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

const query=(text,api=db,excel=db)=>core.query(core.parse(text),api,excel);
const vm1={HostName:'VM01.lab',IP:'192.0.2.4',Status:'ON'};
const inventory=(...records)=>core.index(core.normalize(records));
const single=inventory(vm1);
test('short name, exact FQDN, IP and pair resolve to one VM',()=>{
  const r=query('vm01\nVM01.LAB\n192.0.2.4\nVM01;192.0.2.4',single,single);
  assert.equal(r.rows.length,1);
  assert.equal(r.rows[0].ip,vm1.IP);
  assert.equal(query('VM01.wrong',single,single).found,0);
  const corrected=query('VM01 192.0.2.5',single,single);
  assert.equal(corrected.rows[0].ip,'192.0.2.4');
  assert.equal(corrected.rows[0].previousIp,'192.0.2.5');
});
test('duplicates in either source cannot be resolved by power state or domain',()=>{
  assert.equal(query('SV-APP01.example.local').found,0);
  for(const patch of [{},{IP:'192.0.2.5'},{HostName:'VM02'},{HostName:''},{Status:'OFF'}]){
    const dup=inventory(vm1,{...vm1,...patch});
    for(const input of ['VM01','192.0.2.4']){
      assert.equal(query(input,dup,single).found,0);
      assert.equal(query(input,single,dup).found,0);
    }
  }
});
test('missing and incomplete records remain available for review and export',()=>{
  const r=query('REDIS-01 ABSENT01 VM-NOIP');
  assert.equal(r.found,1);assert.equal(r.missing,1);assert.equal(r.ambiguous,1);
  assert(core.csv(r.rows).includes('VM-NOIP'));assert.equal(r.rows.length,3);
});
test('conflicting input remains unconfirmed',()=>{
  assert.equal(query('VM01 192.0.2.4\nVM01 192.0.2.5',single,single).found,0);
});
test('reads Excel and rejects disagreement with API',()=>{
  const x=require('../scripts/vendor/sheetjs-0.20.3.min.js');
  const book=x.utils.book_new();
  x.utils.book_append_sheet(book,x.utils.json_to_sheet([vm1]),'Data');
  const sheet=core.spreadsheet(x.write(book,{type:'buffer',bookType:'xlsx'}),x);
  assert.equal(query('VM01',single,sheet).found,1);
  assert.equal(query('VM01',inventory({...vm1,IP:'192.0.2.6'}),sheet).found,0);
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

test('only identical VM identities with the same UUID may share registration rows',()=>{
  const vm={...vm1,ServerUUID:'uuid-a'};
  const same=inventory(vm,{...vm,ServerID:2});
  assert.equal(query('VM01',same,same).found,1);
  const other={...vm,ServerUUID:'uuid-b'};
  assert.equal(query('VM01',same,inventory(other)).found,0);
  assert.equal(query('VM01',inventory(vm,other),same).found,0);
});

test('Excel and API can be used independently, and neither is required for output',()=>{
  const input='VM01\n192.0.2.4  WIN/2019\nVia Commvault\nVM01 192.0.2.4';
  for(const [api,excel] of [[single,null],[null,single],[null,null]]){
    const result=query(input,api,excel);
    assert.equal(result.found,api||excel?1:0);
    assert.equal(result.rows.length,1);
    assert.equal(result.rows[0].ip,'192.0.2.4');
  }
  const mismatch=query(input,single,inventory({...vm1,IP:'192.0.2.5'}));
  assert.equal(mismatch.found,0);
  assert.equal(mismatch.rows.length,1);
  assert(mismatch.issues.length);
});

test('unknown names resolve by unique IP, keeping the input in a separate column',()=>{
  const note=query('- VM-TYPO01 (IP: 192.0.2.4 | OS: Windows Server 2022)',single,null);
  assert.equal(note.rows[0].name,vm1.HostName);
  for(const [api,excel] of [[single,null],[null,single],[single,single]]){
    const r=query('VM-ERROR01 192.0.2.4\nVM01.lab 192.0.2.4\nVM-ERROR01',api,excel);
    assert.equal(r.found,1);
    assert.equal(r.rows.length,1);
    assert.equal(r.rows[0].name,vm1.HostName);
    assert.deepEqual(plain(r.rows[0].correctedFrom),['VM-ERROR01']);
    assert(core.csv(r.rows).includes('"VM-ERROR01";"VM01.lab"'));
  }
});
test('known hostname, duplicated IP and contradictory sources do not trigger replacement',()=>{
  const other={...vm1,HostName:'VM-OTHER02'};
  for(const [api,excel] of [[inventory(vm1,other),null],[single,inventory(other)],
      [inventory(vm1,{HostName:'VM-BAD01',IP:'192.0.2.7'}),null],[null,null]]){
    const r=query('VM-BAD01 192.0.2.4',api,excel);
    assert.equal(r.rows[0].name,'VM-BAD01');
    assert.equal(r.rows[0].correctedFrom.length,0);
  }
});

test('a retired clone does not mask the single active IP owner',()=>{
  const retired={...vm1,HostName:'OLD-CLONE',Status:'Descontinuada'};
  for(const db of [inventory(vm1,retired),inventory(retired,vm1)]){
    assert.equal(query('TYPO01 192.0.2.4',db,db).rows[0].name,vm1.HostName);
  }
  const db=inventory(vm1,{...retired,Status:'OFF'});
  assert.equal(query('TYPO01 192.0.2.4',db,db).found,0);
});
