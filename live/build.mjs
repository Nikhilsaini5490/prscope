import {build} from 'esbuild';
import fs from 'node:fs';
fs.mkdirSync("dist",{recursive:true});
fs.cpSync("public","dist",{recursive:true});
const outputs=await build({entryPoints:['src/app.js','src/worker.js'],outdir:'dist',bundle:true,minify:true,platform:'browser',target:'es2022',metafile:true,legalComments:'inline'});
const packages=new Set(Object.keys(outputs.metafile.inputs).filter(s=>s.startsWith('node_modules/')).map(s=>s.split('/').slice(0,s.startsWith('node_modules/@')?3:2).join('/')));
let licenses='';
for(const pkg of [...packages].sort()){
  const file=['LICENSE','LICENSE.md','LICENSE.txt'].map(name=>pkg+'/'+name).find(p=>fs.existsSync(p));
  if(file)licenses+=pkg.slice(13)+'\n'+fs.readFileSync(file,'utf8')+'\n\n';
}
fs.writeFileSync('dist/licenses.txt',licenses);
