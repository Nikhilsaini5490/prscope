const fail=message=>{throw new Error(message)};
export function parseUrl(value) {
  const input=value.trim();
  const m=input.match(/^https:\/\/github\.com\/([a-zA-Z0-9-]+)\/([a-zA-Z0-9_.-]+)\/pull\/([1-9]\d{0,8})(?:\/(?:files|commits)?)?(?:[?#].*)?$/i);
  if (!m||['.','..'].includes(m[2]))fail('Use a public link such as https://github.com/owner/repo/pull/123.');
  return {repo:m[1]+'/'+m[2],number:m[3]};
}
async function request(path) {
  const response=await fetch('https://api.github.com/repos/'+path,{
    headers:{Accept:'application/vnd.github+json'},credentials:'omit',
    referrerPolicy:'no-referrer',signal:AbortSignal.timeout(14000)
  }).catch(()=>fail('Could not reach GitHub. Check your connection or open two Java files here.'));
  if([403,429].includes(response.status))fail('GitHub limited this request. Try again later or open the files directly.');
  if(!response.ok)fail('GitHub could not load this public pull request or file. Check its visibility and URL.');
  return response.json();
}
export async function listChanges(url){
  const {repo,number}=parseUrl(url);
  const path=repo+'/pulls/'+number;
  const pr=await request(path);
  const [files,diff]=await Promise.all([
    request(path+'/files?per_page=100'),request(repo+'/compare/'+pr.base.sha+'...'+pr.head.sha+'?per_page=1')
  ]);
  const choices=files.filter(f=>['modified','renamed'].includes(f.status)&&f.filename.endsWith('.java')&&f.changes>0);
  if(!choices.length)fail('No modified Java file was found in the first 100 changes. Use a PR that edits an existing .java file.');
  return {repo,number,choices,total:pr.changed_files,base:diff.merge_base_commit.sha,head:pr.head.sha,headRepo:pr.head.repo?.full_name||repo};
}
async function readFile(repo,ref,path){
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!/^[0-9a-f]{40}$/.test(ref)||path.split('/').some(p=>['','.','..'].includes(p)))
    fail('Invalid GitHub file location.');
  const encoded=path.split('/').map(encodeURIComponent).join('/');
  const r=await request(repo+'/contents/'+encoded+'?ref='+ref);
  if(r.type!=='file'||r.encoding!=='base64'||r.size>120000)fail('Use a plain Java file under 120 KB.');
  return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(r.content),c=>c.charCodeAt(0)));
}
export async function importChange(pr,choice) {
  const [before,after]=await Promise.all([
    readFile(pr.repo,pr.base,choice.previous_filename||choice.filename),readFile(pr.headRepo,pr.head,choice.filename)
  ]);
  return {before,after,checks:'',file:choice.filename,title:pr.repo+' #'+pr.number,baseName:pr.base.slice(0,8),headName:pr.head.slice(0,8)};
}
