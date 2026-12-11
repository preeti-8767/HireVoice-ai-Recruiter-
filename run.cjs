const {execFileSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
if(Number(process.versions.node.split('.')[0])<22)throw new Error('Use Node.js 24 LTS. The installed frontend requires Node >=22.12.');
const root=__dirname;
function run(file,args=[],cwd=root){execFileSync(process.execPath,['--preserve-symlinks','--preserve-symlinks-main',path.resolve(cwd,file),...args],{cwd,stdio:'inherit'});}
const frontend=path.join(root,'frontend');
const mode=process.argv[2]||'start';
if(mode==='test'){
  execFileSync(process.execPath,['--preserve-symlinks','--preserve-symlinks-main','--test','backend/test/workflow.test.js'],{cwd:root,stdio:'inherit'});
  run('node_modules/eslint/bin/eslint.js',['.'],frontend);
}else if(mode==='seed')run('backend/seed.js');
else if(mode==='dev')run('node_modules/vite/bin/vite.js',[],frontend);
else if(['start','build'].includes(mode)){
  if(!fs.existsSync(path.join(frontend,'node_modules')))throw new Error('Install dependencies with npm --prefix frontend ci and npm --prefix backend ci.');
  run('node_modules/vite/bin/vite.js',['build'],frontend);
  if(mode==='start'){run('backend/seed.js');run('backend/server.js');}
}else throw new Error('Usage: start.cmd [start|build|test|seed|dev]');
