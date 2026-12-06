import {readdir,readFile,access} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
async function walk(dir){return(await Promise.all((await readdir(dir,{withFileTypes:true})).map(e=>e.isDirectory()?walk(resolve(dir,e.name)):resolve(dir,e.name)))).flat();}
const files=await walk(resolve(root,'docs'));
for(const file of files.filter(p=>p.endsWith('.js'))){
  const check=spawnSync(process.execPath,['--check',file],{stdio:'inherit'});
  if(check.status!==0)process.exit(check.status||1);
  const body=await readFile(file,'utf8');
  for(const match of body.matchAll(/(?:from\s*|import\s*\()\s*['"](\.[^'"]+)['"]/g))await access(resolve(dirname(file),match[1]));
}
const html=await readFile(resolve(root,'docs/index.html'),'utf8');
for(const match of html.matchAll(/(?:src|href)="(\.\/[^"#?]+)"/g))await access(resolve(root,'docs',match[1]));
if(!html.includes('XR未実装')||!html.includes('架空'))throw new Error('The public prototype and synthetic-data labels are missing.');
for(const name of ['map-plan.svg','map-elevation.svg','map-canopy.svg'])await access(resolve(root,'docs/assets',name));
console.log('Syntax, module references, static assets and public-demo labels checked.');
