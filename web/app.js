"use strict";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const paths={
  book:'M12 5C8 3 5 3 2 4v15c3-1 6-1 10 1 4-2 7-2 10-1V4c-3-1-6-1-10 1v15',
  down:'m6 9 6 6 6-6', right:'m9 6 6 6-6 6',x:'M6 6l12 12M6 18 18 6',
  open:'M3 8V5h6l2 2h10v3M3 9v10h16l3-8H6l-3 8',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  branch:'M6 3v13m0 4a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M18 8c0 7-4 10-10 10',
  merge:'M5 12h14m-6-6 6 6-6 6',clock:'M12 7v5l3 2M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0',
  yes:'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0m-14 0 3 3 5-6',
  no:'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M9 9l6 6M9 15l6-6',
  graph:'M3 9h6v6H3zM15 3h6v6h-6zm0 12h6v6h-6zM9 12h3V6h3m0 12h-3v-6',
  layers:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  check:'M8 5H4v16h16V5h-4M8 3h8v5H8zm0 11 3 3 5-6',
  code:'m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  copy:'M9 9h12v12H9zM5 15H3V3h12v2',
  file:'M6 2h8l5 5v15H6zM14 2v6h5m-10 5h7m-7 4h7',
  lab:'M9 3h6m-5 0v7L4 20q0 1 2 1h12q2 0 2-1l-6-10V3M8 14h8'
};
const icon=n=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[n]}"/></svg>`;
document.querySelectorAll('[data-i]').forEach(el=>el.innerHTML=icon(el.dataset.i));
const labels={repaired:"Patch verified",passed:"Checks passed",failed:"Needs review",blocked:"Blocked",analyzed:"Analyzed"};
const badge=r=>`<span class="badge ${esc(r.status)}">${icon(['passed','repaired'].includes(r.status)?'yes':r.status==='analyzed'?'graph':'no')}${esc(labels[r.status])}</span>`;
let initial, data, active, imported=false, timer;
const dialog=$('dialog');
function modal(title,body){
  $('heading').textContent=title;
  $('inside').innerHTML=body;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
$('close').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog && (e.clientX<dialog.getBoundingClientRect().left||e.clientX>dialog.getBoundingClientRect().right||e.clientY<dialog.getBoundingClientRect().top||e.clientY>dialog.getBoundingClientRect().bottom))dialog.close()};
function toast(message){clearTimeout(timer);$('toast').textContent=message;$('toast').hidden=false;timer=setTimeout(()=>$('toast').hidden=true,3200)}
function download(body,name){
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([body],{type:"text/plain;charset=utf-8"}));
  link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1500);
}
function choose(){
  modal("Select a review",data.reviews.map((r,i)=>`<button class="item" data-id="${i}"><span>${esc(r.title)}<small>${esc(r.key)} · ${esc(r.head)}</small></span>${badge(r)}</button>`).join("")+(imported?'<button id="reset">Back to original reviews</button>':''));
  document.querySelectorAll("[data-id]").forEach(b=>b.onclick=()=>{dialog.close();show(+b.dataset.id)});
  if($('reset'))$('reset').onclick=()=>{data=initial;imported=false;dialog.close();show(0)};
}
$('choose').onclick=choose;
document.querySelector('.brand').onclick=e=>{e.preventDefault();if(initial){data=initial;imported=false;show(0);scrollTo(0,0)}};
$('guide').onclick=()=>modal("How PRScope works",`
  <h3>Explore a review</h3><p>Choose a review in the header. Select a method to see its Java source, or open a test run to read the assertion that failed.</p>
  <h3>Trace changes with the compiler</h3><p>PRScope compares Java methods at two Git commits, resolves calls with javac and traces callers back from changed methods. Reflection and runtime dispatch can escape this graph.</p>
  <h3>Reproduce the failure</h3><p>The examples are recorded runs of a bundled Java shop. The laptop tool uses Docker to test other repositories. Comparison rules or an optional local model can propose a one-line edit. Only a candidate passing the original suite gets a patch.</p>
  <h3>Inspect your own report</h3><p>Run the Java CLI on your laptop. Use Open report to load reports/review.json. Files stay in this browser tab. Imported data is displayed as provided.</p>
  <h3>What counts as verified?</h3><p>Verification means the recorded tests passed. A developer still needs to review the code. PRScope never merges changes.</p>
  <button id="saveReport">${icon('download')} Save review JSON</button>`);
$('inside').addEventListener('click',e=>{if(e.target.closest('#saveReport'))download(JSON.stringify({version:1,reviews:[active]},null,2),'review.json')});
$('import').onclick=()=>$('upload').click();
function valid(d) {
  return d?.version===1 && Array.isArray(d.reviews) && d.reviews.length>0 && d.reviews.length<=30 &&
    d.reviews.every(r=>Object.hasOwn(labels,r.status) && ['title','key','head','base','summary','patch','runner','engine'].every(k=>typeof r[k]==='string') &&
    ['files','nodes','edges','runs','warnings','attempts'].every(k=>Array.isArray(r[k])) &&
    r.nodes.every(n=>typeof n.id==='string' && Number.isInteger(n.depth) && n.depth>=0) &&
    r.runs.every(t=>Array.isArray(t.checks)&&t.checks.every(c=>typeof c.passed==='boolean')) && r.edges.every(e=>typeof e.caller==='string'&&typeof e.callee==='string') &&
    r.attempts.every(a=>typeof a.after==='string'&&typeof a.before==='string'));
}
$('upload').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;e.target.value='';
  const prev=data,old=active,was=imported;
  try{
    if(f.size>20_000_000)throw Error();
    const parsed=JSON.parse(await f.text());
    if(!valid(parsed))throw Error();
    data={version:1,reviews:parsed.reviews};imported=true;show(0);toast("Opened locally in this tab");
  }catch{data=prev;imported=was;show(Math.max(0,prev.reviews.indexOf(old)));modal("Cannot open report","<p>Choose a PRScope v1 JSON report up to 20 MB. Use the report generated by the Java CLI.</p>")}
};
function details(i){
  const n=active.nodes[i];
  const callers=active.edges.filter(e=>e.callee===n.id).map(e=>e.caller);
  const versions=n.previous?`<h3>Original</h3><pre>${esc(n.previous)}</pre><h3>Proposed</h3><pre>${esc(n.source||"Method removed")}</pre>`:`<pre>${esc(n.source)}</pre>`;
  modal(n.id,`<p>${esc(n.file)} · line ${esc(n.line)}</p>${versions}<h3>Direct callers in this graph</h3><p>${callers.map(esc).join("<br>")||"None resolved"}</p>`);
}
function allMethods(){
  modal("Affected methods",active.nodes.slice(0,500).map((n,i)=>`<button class="item" data-node="${i}"><span>${esc(n.id)}<small>${n.depth?'Caller · depth '+n.depth:'Changed method'}</small></span>${icon('right')}</button>`).join('')||'<p>No method change resolved.</p>');
}
function logs(i){
  const run=active.runs[i],edit=active.attempts[i-2];
  modal(run.label,`<p>${esc(run.ms)} ms · ${esc(active.runner)}</p>${edit?`<pre>− ${esc(edit.before)}\n+ ${esc(edit.after)}</pre>`:""}`+
    [...run.checks].sort((a,b)=>Number(a.passed)-Number(b.passed)).map(c=>`<h3 class="pair ${c.passed?'yes':'no'}">${icon(c.passed?'yes':'no')}${esc(c.name)}</h3><pre>${esc(c.detail||(c.passed?'Passed':'Failed'))}</pre>`).join(""));
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-node]');if(b)details(+b.dataset.node);
  const r=e.target.closest('[data-run]');if(r)logs(+r.dataset.run);
});
document.addEventListener('keydown',e=>{
  if(['Enter',' '].includes(e.key) && e.target.matches('g[data-node]')) {e.preventDefault();details(+e.target.dataset.node);}
});
const small=matchMedia("(max-width:610px)");
small.onchange=()=>{if(active && $('canvas'))drawGraph()};
function drawGraph(){
  const r=active,mobile=small.matches;
  if(!r.nodes.length){$('canvas').textContent="No changed method resolved";return}
  const groups=[];
  for(const [i,n] of r.nodes.entries()){
    if(n.depth>3)continue;
    const group=groups[n.depth]??=[];
    if(group.length<3)group.push({...n,i});
  }
  const count=groups.length, width=mobile?360:800, height=mobile?count*92+20:254;
  const nodes=new Map(), nw=mobile?Math.min(154,Math.floor(330/Math.max(...groups.map(g=>g?.length||1)))):164,nh=58;
  groups.forEach((g,depth)=>g.forEach((n,k)=>{
    n.x=mobile?width*(k+.5)/g.length:(count===1?width/2:108+depth*(width-216)/(count-1));
    n.y=mobile?56+depth*92:height/2+(k-(g.length-1)/2)*(g.length===2?104:78);
    nodes.set(n.id,n);
  }));
  const links=r.edges.slice(0,4000).map(e=>{
    const a=nodes.get(e.callee),b=nodes.get(e.caller);
    if(!a||!b||b.depth<=a.depth)return '';
    const x1=a.x+(mobile?0:nw/2),y1=a.y+(mobile?nh/2:0),x2=b.x-(mobile?0:nw/2),y2=b.y-(mobile?nh/2:0);
    const x=(x1+x2)/2,y=(y1+y2)/2;
    return `<path d="M${x1} ${y1} C${mobile?x1:x} ${mobile?y:y1},${mobile?x2:x} ${mobile?y:y2},${x2} ${y2}" stroke="${a.depth?'#698587':'#77d6ab'}" stroke-width="1.75" fill="none"/>`;
  }).join('');
  const rects=[...nodes.values()].map(n=>{
    const [owner,method]=n.id.split('#'),isRoot=n.depth===0,x=n.x-nw/2,y=n.y-nh/2;
    const shorten=s=>s.length>Math.floor(nw/10)?s.slice(0,Math.floor(nw/10)-1)+'…':s;
    return `<g class="vertex" role="button" tabindex="0" data-node="${n.i}" aria-label="Inspect ${esc(n.id)}"><title>${esc(n.id)}</title>
      <rect x="${x}" y="${y}" width="${nw}" height="${nh}" rx="9" fill="${isRoot?'#88efbc':'#213435'}" stroke="${isRoot?'#b4ffda':'#496061'}"/>
      <text class="owner" x="${n.x}" y="${n.y-7}" text-anchor="middle" fill="${isRoot?'#285b45':'#b5c9ca'}">${esc(shorten(owner.split('.').at(-1)))}</text>
      <text x="${n.x}" y="${n.y+14}" text-anchor="middle" fill="${isRoot?'#102c21':'#f4fbfb'}">${esc(shorten((method||owner).split('(')[0]+'()'))}</text></g>`;
  }).join('');
  $('canvas').innerHTML=`<svg viewBox="0 0 ${width} ${height}" aria-label="Changed methods and their callers">${links}${rects}</svg>`;
  if(nodes.size<r.nodes.length)$('hint').textContent=`Showing ${nodes.size} of ${r.nodes.length} methods`;
}
function patch(r){
  const lines=r.patch.trimEnd().split('\n');
  const start=Number(lines[2]?.match(/-(\d+)/)?.[1]||1);
  let number=start;
  const code=lines.slice(3).map(l=>{
    const sign=l[0],kind=sign==='+'?'plus':sign==='-'?'minus':'';
    const num=number;if(sign!=='-')number++;
    let body=esc(l.slice(1));
    if(kind)body=body.replace(/(&gt;=?|&lt;=?|==|!=)/g,'<mark>$1</mark>');
    else body=body.replace(/\b(public|static|int|if|throw|new|return)\b/g,'<span class="kw">$1</span>');
    return `<div class="line ${kind}"><span class="num">${num}</span><span class="sign">${esc(sign)}</span><span class="snippet">${body}</span></div>`;
  }).join('');
  return `<section class="card"><div class="cardTitle"><div>${icon('code')}<h2>Suggested patch</h2></div><button id="copy" class="ghost">${icon('copy')}Copy diff</button></div>
  <div class="file">${icon("file")}${esc(r.attempts.at(-1)?.file||lines[1])}<span class="grow"></span><b class="yes">+1</b><b class="no">−1</b></div>
  <div class="diff"><div class="codeflow">${code}</div></div></section>`;
}
function lab(){
  return `<section class="card"><div class="cardTitle"><div>${icon('lab')}<h2>Try a subtotal</h2></div><span class="chip">Shipping fee</span></div>
  <div class="lab"><p>Delivery should be free from ₹500. Move the slider to compare the three versions.</p>
  <div class="space"><output id="amount" for="subtotal"></output><div class="quick">${[499,500,501].map(n=>`<button data-amount="${n}">₹${n}</button>`).join('')}</div></div>
  <input id="subtotal" aria-label="Order subtotal in rupees" type="range" min="0" max="1500" value="500" step="1"><div class="values" id="values"></div></div></section>`;
}
function updateLab(){
  const n=+$('subtotal').value;
  $('amount').textContent="₹"+n.toLocaleString('en-IN');
  document.querySelectorAll('[data-amount]').forEach(b=>b.classList.toggle('selected',+b.dataset.amount===n));
  $('values').innerHTML=['Base','Pull request','Patched'].map((v,i)=>{
    const price=data.probe[i][n];
    return `<div><span class="small">${v}</span><strong class="${i===2?'yes':i===1&&price!==data.probe[2][n]?'no':''}">₹${esc(price)}</strong></div>`;
  }).join("");
}
function show(idx){
  const r=active=data.reviews[idx],changed=r.nodes.filter(n=>!n.depth).length;
  const demo=!imported&&r.runner==='Bundled JVM',labEnabled=demo&&r.key==='#42'&&data.probe?.length===3;
  $('choice').textContent=imported==='compare'?"Source review":imported?"Imported review":demo?"Example reviews":"Git review";
  $('origin').textContent=imported==='compare'?"Local JDK · Static analysis":imported?"Local file · Data displayed as supplied":demo?"Recorded Java runs · Comparison rules":"Local Git · "+r.runner;
  const engine=r.engine==='rules'?'Comparison rules':r.engine==='ollama'?'Qwen · Ollama':r.engine==='vllm'?'Qwen · vLLM':'Analysis only';
  const timing=Number(r.ms)>=1000?(r.ms/1000).toFixed(2)+' s':Number(r.ms)+' ms';
  const results=r.runs.map((run,i)=>{
    const ok=run.checks.filter(c=>c.passed).length,total=run.checks.length,passed=ok===total&&total!==0;
    return `<button class="run" data-run="${i}"><span class="${passed?'yes':'no'}">${icon(passed?'yes':'no')}</span><span>${esc(run.label)}</span>
    <span class="segments">${run.checks.slice(0,20).map(c=>`<i class="${c.passed?'':'bad'}"></i>`).join("")}</span><span class="counts">${ok}/${total}</span>${icon('right')}</button>`;
  }).join('');
  const metrics=`<section class="card"><div class="cardTitle"><div>${icon('layers')}<h2>Review details</h2></div></div><div class="panel-text">
  <p>${esc(r.methods)} methods indexed · ${r.edges.length} affected call edges</p><p>${esc(engine)} · ${esc(r.tokens)} model tokens</p>
  <p>${esc(r.runner)} · ${timing}</p></div><div class="note">${esc(r.summary)}</div></section>`;
  const files=`<section class="card"><div class="cardTitle"><div>${icon('file')}<h2>Changed Java files</h2></div></div>${r.files.slice(0,30).map(p=>`<div class="file">${esc(p)}</div>`).join('')||'<p class="panel-text">No tracked Java changes found.</p>'}</section>`;
  $('main').innerHTML=`<div class="title"><div><div class="headline"><h1>${esc(r.title)} <span>${esc(r.key)}</span></h1>${badge(r)}</div>
    <div class="meta">${icon('branch')}<code>${esc(r.head)}</code>${icon('merge')}<code>${esc(r.base)}</code><span class="dot">·</span>${icon('clock')}${timing}<span class="dot">·</span>${esc(engine)}</div></div>
    <button class="dark" id="save">${icon('download')}${r.patch?'Download patch':'Save report'}</button></div>
    ${r.warnings.length?`<div class="warn">${r.warnings.map(esc).join('<br>')}</div>`:''}
    <div class="grid"><section class="card graph"><div class="cardTitle"><div>${icon('graph')}<h2>Impact graph</h2></div>
    <div class="legend"><span>Changed</span><span>Caller</span></div></div>
    <div class="canvas" id="canvas"></div>
    <div class="footnote"><span><b>${changed}</b> changed · <b>${r.nodes.length-changed}</b> callers</span><span id="hint">Select a method to inspect</span>
    <button id="methods" class="ghost">All methods</button></div></section>
    ${r.status==='analyzed'?sourceReview(r):`<section class="card"><div class="cardTitle"><div>${icon('check')}<h2>Test runs</h2></div><span class="chip">${esc(r.runner)}</span></div>
    <div class="runBox">${results||'<p class="small">No test runs recorded.</p>'}</div>
    <div class="note">${labEnabled?'At ₹500, checkout added ₹49 for delivery. Candidate 2 restored free shipping at the new threshold.':esc(r.summary)}</div></section>`}
    ${r.patch?patch(r):files}${labEnabled?lab():metrics}</div>`;
  $('methods').onclick=allMethods;
  $('save').onclick=()=>r.patch?download(r.patch,'candidate.patch'):download(JSON.stringify({version:1,reviews:[r]},null,2),'review.json');
  if($('copy'))$('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(r.patch);toast("Diff copied")}
    catch{modal("Copy this diff",`<pre>${esc(r.patch)}</pre>`)}
  };
  if(labEnabled){
    $('subtotal').oninput=updateLab;
    document.querySelectorAll('[data-amount]').forEach(b=>b.onclick=()=>{$('subtotal').value=b.dataset.amount;updateLab()});
    updateLab();
  }
  drawGraph();
}
async function readReviews(){
  if($('bundle')){
    const raw=atob($('bundle').textContent);
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(raw,c=>c.charCodeAt(0))));
  }
  const response=await fetch('./reviews.json',{cache:'no-store'});
  if(response.headers.get('X-PRScope-Local')==='1')addCompareButton();
  return response.json();
}
readReviews().then(d=>{
  if(!valid(d))throw Error();
  data=initial=d;show(0);
}).catch(()=>{$('main').textContent="Review data unavailable. Serve the exported folder over HTTP, or launch java Build.java demo."});

const originalExample=`public class Delivery {
    static int fee(int subtotal) {
        return subtotal >= 500 ? 0 : 49;
    }

    static int total(int subtotal) {
        return subtotal + fee(subtotal);
    }

    static String invoice(int subtotal) {
        return "Due " + total(subtotal);
    }
}`;
let draft={before:originalExample,after:originalExample.replace(">= 500","> 500")};
function addCompareButton(){
  const b=document.createElement("button");
  b.id="compare";
  b.className="dark";
  b.innerHTML=icon("code")+"Compare Java";
  $('import').after(b);
  b.onclick=openEditor;
}
function openEditor(){
  modal("Compare Java",`
    <p>Paste two versions of a self-contained Java class or select two .java files. Your local JDK checks the source without running it.</p>
    <div class="editors">${[['before','Original'],['after','Proposed']].map(([side,title])=>`
      <div><div class="space"><label for="${side}"><strong>${title}</strong></label>
      <button class="ghost" id="pick${side}">${icon('open')}Choose file</button></div>
      <input type="file" accept=".java,text/x-java-source" id="file${side}" hidden>
      <textarea id="${side}" wrap="off" spellcheck="false" autocapitalize="off" maxlength="100000" aria-label="${title} Java source"></textarea></div>`).join('')}</div>
    <p role="alert" id="editError" hidden></p>
    <div class="editorActions"><button id="example">Use example</button><button id="clear" class="ghost">Clear</button>
    <div class="grow"></div><button id="analyze" class="dark">${icon('graph')}Analyze changes</button></div>`);
  const error=$('editError');
  const fail=msg=>{error.textContent=msg;error.hidden=false};
  function refresh(){for(const name of ['before','after'])$(name).value=draft[name];error.hidden=true}
  refresh();
  for(const side of ['before','after']){
    const input=$("file"+side),text=$(side);
    text.oninput=()=>{draft[side]=text.value;error.hidden=true};
    $("pick"+side).onclick=()=>input.click();
    input.onchange=async()=>{
      const file=input.files[0];input.value='';
      if(!file)return;
      if(file.size>400000||!file.name.toLowerCase().endsWith('.java'))return fail("Choose a .java file up to 100,000 characters.");
      try{
        const src=await file.text();
        if(src.length>100000)return fail("Source exceeds 100,000 characters.");
        text.value=draft[side]=src;error.hidden=true;
      }catch{fail("This file could not be read. Paste its source instead.")}
    };
  }
  $('example').onclick=()=>{draft={before:originalExample,after:originalExample.replace(">= 500","> 500")};refresh()};
  $('clear').onclick=()=>{draft={before:"",after:""};refresh();$('before').focus()};
  const run=$('analyze');
  run.onclick=async()=>{
    if(!draft.before.trim()||!draft.after.trim())return fail("Add Java code on both sides first.");
    run.disabled=true;run.textContent="Analyzing…";error.hidden=true;
    try {
      const result=await fetch("./compare",{method:'POST',headers:{'X-PRScope-Local':'1'},body:new URLSearchParams(draft)});
      if(!result.ok)throw new Error(await result.text());
      const report=await result.json();
      if(!valid(report))throw new Error('Unexpected review response.');
      if(!dialog.open||!run.isConnected)return;
      data=report;imported='compare';dialog.close();show(0);
    } catch(e){fail(e.message||'Unable to connect to the local JDK.')}
    finally{run.disabled=false;run.textContent="Analyze changes"}
  };
}
function sourceReview(r){
  const findings=Array.isArray(r.findings)?r.findings:[];
  const changes=r.nodes.map((n,i)=>({...n,i})).filter(n=>n.depth===0);
  const suggestions=findings.slice(0,15).map(f=>`<div class="suggestion"><h3>Check line ${esc(f.line)}</h3>
    <code>${esc(f.from)}</code> → <code>${esc(f.to)}</code><p>${esc(f.advice)}</p></div>`).join("");
  const methods=changes.slice(0,10).map(n=>`<button class="change" data-node="${n.i}"><span><b>${esc(n.id)}</b><small>${esc(n.kind||'changed')} · line ${esc(n.line)}</small></span>${icon('right')}</button>`).join("");
  return `<section class="card"><div class="cardTitle"><div>${icon('code')}<h2>Code review</h2></div><span class="chip">Static analysis</span></div>
  <div class="panel-text">${suggestions}${methods||'<p>No method changes found. Check fields and declarations separately.</p>'}</div>
  <div class="note">Select a changed method for the before and after code. No tests were executed.</div></section>`;
}
