import {importChange} from './github.js';

export const limit=10;
function analyze(input){
  return new Promise((resolve,reject)=>{
    const worker=new Worker('worker.js');
    function finish(report,error){
      worker.terminate();
      clearTimeout(timeout);
      if(error)reject(Error(error));
      else resolve(report);
    }
    const timeout=setTimeout(()=>finish(null,'Analysis exceeded nine seconds.'),9000);
    worker.onerror=()=>finish(null,'Could not load the review engine.');
    worker.onmessage=({data})=>finish(data.report,data.error);
    worker.postMessage(input);
  });
}

export async function scan(pr,progress,active){
  const rows=[];
  for(const choice of pr.choices.slice(0,limit)){
    if(!active())return;
    progress(rows.length+1,choice.filename);
    try{
      const input=await importChange(pr,choice);
      if(!active())return;
      const report=await analyze(input);
      const changed=report.nodes.filter(n=>n.depth===0);
      const removed=changed.filter(n=>n.kind==='removed').length;
      const callers=report.nodes.length-changed.length;
      const priority=removed?3:report.findings.length?2:report.warnings.length?1:0;
      const label=removed?'Method removed':report.findings.length?'Comparison changed':
        report.warnings.length?'Review warnings':changed.length?'Method changed':'Inspect manually';
      rows.push({input,report,changed,callers,priority,label,file:choice.filename});
    }catch(e){
      rows.push({file:choice.filename,error:e.message,priority:-1,label:'Skipped'});
      if(e.message.includes('GitHub limited'))break;
    }
  }
  rows.sort((a,b)=>b.priority-a.priority||(b.callers||0)-(a.callers||0));
  return {pr,rows};
}

export function coverage({pr,rows}){
  const done=rows.filter(r=>r.report).length;
  return done+' analyzed · '+(rows.length-done)+' skipped · '+(pr.choices.length-rows.length)+' remaining among '+pr.choices.length+' eligible Java files in the first 100 changes. '+pr.total+' files changed overall.';
}

// Restrict externally supplied text to inline code, even for unusual Git paths.
const quote=s=>String.fromCharCode(96)+String(s).replace(/[\x00-\x1f\x60]/g,' ')+String.fromCharCode(96);
export function markdown(result){
  const {pr,rows}=result;
  const lines=['# PRScope review of '+pr.repo+' #'+pr.number,'',
    'https://github.com/'+pr.repo+'/pull/'+pr.number,'',
    'Merge base '+quote(pr.base)+' → head '+quote(pr.head),'',coverage(result),'',
    'Static review only. Caller counts are estimates within each file. No project tests ran.',''];
  for(const row of rows){
    lines.push('## '+row.label+' · '+quote(row.file),'');
    if(row.error){lines.push(quote(row.error),'');continue}
    lines.push(row.changed.length+' changed methods and '+row.callers+' affected callers.','');
    for(const n of row.changed)lines.push('- '+n.kind+' '+quote(n.id)+' at line '+n.line);
    for(const f of row.report.findings)lines.push('- Line '+f.line+' '+quote(f.from)+' → '+quote(f.to)+'. '+f.advice);
    for(const warning of row.report.warnings)lines.push('- '+quote(warning));
    lines.push('');
  }
  return lines.join('\n');
}
