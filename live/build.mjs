import {build} from 'esbuild';
import fs from 'node:fs';
fs.mkdirSync("dist",{recursive:true});
fs.cpSync("public","dist",{recursive:true});
const url=process.env.PRSCOPE_URL||'https://wrnpfznqzmvptkypxrfm.supabase.co',key=process.env.PRSCOPE_KEY||'sb_publishable_RyYB6GoJcR9qZAJKzx46nA_yY9TZMS4';
if((url||key)&&(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!key.startsWith('sb_publishable_')))throw Error('Set the project URL and publishable key.');
const outputs=await build({define:{PRSCOPE_URL:JSON.stringify(url),PRSCOPE_KEY:JSON.stringify(key)},entryPoints:['src/app.js','src/worker.js'],outdir:'dist',bundle:true,minify:true,platform:'browser',target:'es2022',metafile:true,legalComments:'inline'});
const packages=new Set(Object.keys(outputs.metafile.inputs).filter(s=>s.startsWith('node_modules/')).map(s=>s.split('/').slice(0,s.startsWith('node_modules/@')?3:2).join('/')));
let licenses='';
for(const pkg of [...packages].sort()){
  const file=['LICENSE','LICENSE.md','LICENSE.txt'].map(name=>pkg+'/'+name).find(p=>fs.existsSync(p));
  if(file)licenses+=pkg.slice(13)+'\n'+fs.readFileSync(file,'utf8')+'\n\n';
}
fs.writeFileSync('dist/licenses.txt',licenses);
// Give each deployed bundle its own cache key.
const revision=process.env.GITHUB_SHA;
if(/^[a-f0-9]{40}$/.test(revision||'')){
  const page='dist/index.html';
  fs.writeFileSync(page,fs.readFileSync(page,'utf8').replace('src="app.js"','src="app.js?v='+revision+'"'));
}
