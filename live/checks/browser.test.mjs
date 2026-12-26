import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {review} from '../src/engine.js';
import {listChanges,importChange,parseUrl} from '../src/github.js';

const before=`public class Shipping {
    static int fee(int subtotal) {
        return subtotal >= 500 ? 0 : 49;
    }
    static int total(int subtotal) {
        return subtotal + fee(subtotal);
    }
    static int invoice(int subtotal) {
        return total(subtotal);
    }
}
`;
const after=before.replace('>=','>');
const checks='fee(499) = 49\nfee(500) = 0\nfee(501) = 0\ntotal(500) = 500';
const run=(a=before,b=after,c=checks)=>review({before:a,after:b,checks:c});
test('browser runs four checks on all three versions',()=>{
  const {patched,report:r}=run();assert.equal(r.status,'repaired');assert.equal(patched,before);
  assert.deepEqual(r.runs.map(t=>t.checks.filter(c=>c.passed).length),[4,2,4]);
  assert.deepEqual(r.nodes.map(n=>n.depth),[0,1,2]);assert.equal(r.findings[0].line,3);
});
test('generated patch applies to the original proposed Java file using Git',()=>{
  const dir=mkdtempSync(join(tmpdir(),'prscope-app-'));
  try {
    const {report:r,patched}=run();
    writeFileSync(join(dir,'Shipping.java'),after);
    writeFileSync(join(dir,'candidate.patch'),r.patch);
    for(const args of [['init','-q'],['apply','--check','candidate.patch'],['apply','candidate.patch']])
      execFileSync('git',args,{cwd:dir});
    assert.equal(readFileSync(join(dir,'Shipping.java'),'utf8'),patched);
  } finally {rmSync(dir,{recursive:true,force:true})}
});
test('a broken baseline never generates a patch',()=>{
  const r=run(before,after,'fee(500)=99').report;
  assert.equal(r.status,'blocked');assert.equal(r.patch,'');
});
test('unsupported control flow is marked as blocked',()=>{
  const s='class A { static int f(int x){ while(x>0){x--;} return x; } }';
  assert.equal(run(s,s,'f(2)=0').report.status,'blocked');
});
test('comments do not cause a method-level change',()=>{
  assert.equal(run(before,before.replace('return subtotal','/* == */ return subtotal'),'').report.nodes.length,0);
});
test('a method fragment can be reviewed',()=>{
  const a='static boolean eligible(int n) { return n >= 18; }';
  const result=run(a,a.replace('>=','>'),'eligible(18)=true\neligible(17)=false');
  assert.equal(result.patched,a);assert.equal(result.report.attempts[0].line,1);
});
test('same class qualified calls, locals and integer expressions',()=>{
  const a='class Pay {static final int C=2; static int round(int x){int y=x*C; if (y > 0) return y/3; else return -1;} static int cost(int x){return Pay.round(x);} }';
  const result=run(a,a,'cost(5)=3\nround(-2)=-1');
  assert.equal(result.report.status,'passed');
});
test('detects an unresolved arithmetic regression',()=>{
  const a='int discount(int n){return n*5/100;}';
  assert.equal(run(a,a.replace('n*5/100','n/100*5'),'discount(199)=9').report.status,'failed');
});
test('static only review never invents a passing test',()=>{
  const r=run(before,after,'').report;
  assert.equal(r.status,'analyzed');assert.equal(r.runs.length,0);assert.equal(r.patch,'');
});
test('rejects malformed Java and invalid expected results',()=>{
  assert.throws(()=>run(before,'class Bad {', ''),/Check/);
  assert.throws(()=>run(before,after,'unknown'),/expected result/);
});
test('recursion is bounded',()=>{
  const s='int run(int x){return run(x);}';
  assert.equal(run(s,s,'run(0) = 0').report.status,'blocked');
});
test('unchanged and removed methods are handled',()=>{
  assert.equal(run(before,before,checks).report.status,'passed');
  assert.equal(run(before,'class Shipping {}','').report.nodes[0].kind,'removed');
});
test('rejects arbitrary URLs and accepts public PR paths',()=>{
  assert.throws(()=>parseUrl('https://example.net/a/b/pull/2'));
  assert.deepEqual(parseUrl('https://github.com/apache/commons-lang/pull/1392/files'),{repo:'apache/commons-lang',number:'1392'});
});
test('public PR importer uses merge base and actual head for renamed files',async t=>{
  const base='a'.repeat(40),head='b'.repeat(40),fork='c'.repeat(40);
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    urls.push(url);
    const result=url.endsWith('/pulls/7')?{base:{sha:base},head:{sha:head,repo:{full_name:'new/dev'}},changed_files:1}:
    url.includes('/compare/')?{merge_base_commit:{sha:fork}}:
    url.includes('/files?')?[{filename:'Shipping.java',previous_filename:'Old.java',status:'renamed',changes:2}]:
    {type:'file',encoding:'base64',content:btoa(url.includes('Old.java')?before:after),size:123};
    return {ok:true,json:async()=>result};
  });
  const pr=await listChanges('https://github.com/project/shop/pull/7');
  const result=await importChange(pr,pr.choices[0]);
  assert.equal(result.before,before);assert.equal(result.after,after);
  assert.ok(urls.some(s=>s.endsWith('Old.java?ref='+fork)));
  assert.ok(urls.some(s=>s.endsWith('Shipping.java?ref='+head)));
});

import {suggestChecks} from '../src/engine.js';
import {markdown,coverage} from '../src/scan.js';

test('refund cutoff checks expose a change on day 30 and preserve existing checks',()=>{
  const before='class Returns { boolean eligible(int day){return day >= 0 && day <= 30;} }';
  const input={before,after:before.replace('<=','<'),checks:'eligible(30) = true'};
  const rows=suggestChecks(input);
  assert.deepEqual(rows.filter(x=>x.original!==x.proposed),[
    {call:'Returns.eligible(30)',original:true,proposed:false,included:true}
  ]);
  assert.equal(rows.length,6);
  assert.equal(review({...input,checks:rows.map(x=>x.call+' = '+x.original).join('\n')}).patched,before);
});
test('integer boundaries exclude overflow and unsupported signatures',()=>{
  const before='class Capacity { boolean room(int n){return n < 2147483647;} boolean skip(String s){return s.length() > 0;} }';
  const rows=suggestChecks({before,after:before.replace('<','<=').replace('>','>=')});
  assert.deepEqual(rows.map(r=>r.call),['Capacity.room(2147483646)','Capacity.room(2147483647)']);
});
test('Markdown includes coverage, failed files, revision identity and no test claim',()=>{
  const result={pr:{repo:'org/repo',number:7,base:'base123',head:'head456',total:105,choices:[1,2,3]},
    rows:[{file:'A.java',label:'Method changed',report:{findings:[],warnings:[]},changed:[{id:'A#fee(int)',kind:'modified',line:3}],callers:1},
    {file:'B.java',label:'Skipped',error:'File too large'}]};
  assert.match(coverage(result),/1 analyzed · 1 skipped · 1 remaining/);
  const report=markdown(result);
  for(const phrase of ['base123','head456','A#fee(int)','No project tests ran','File too large'])assert.ok(report.includes(phrase));
});
test('nested generic declarations retain real shifts and string contents',()=>{
  const before='class Report<T extends List<?>> {\n String sample="List<List<T>>";\n int half(int x) {return x >> 1;}\n}';
  const after=before.replace('>> 1','>> 2');
  const {report}=review({before,after});
  assert.equal(report.nodes.length,1);
  assert.ok(report.nodes[0].source.includes('x >> 2'));
  assert.ok(report.nodes[0].previous.includes('x >> 1'));
  assert.equal(report.patch,'');
});
