import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const project=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const latest=join(tmpdir(),'armstrong-feature-ui-latest.json')
const mode=process.argv[2]
if(process.argv.length>3 || (mode && !['--prepare','--open'].includes(mode))) throw new Error('Use ui:preview, ui:preview -- --prepare or ui:preview -- --open')
function run(command,args) {
  const result=spawnSync(command,args,{cwd:project,stdio:'inherit',timeout:1_200_000,env:{...process.env,CARGO_NET_OFFLINE:'true',CARGO_BUILD_JOBS:'2',CARGO_PROFILE_DEV_DEBUG:'0',CARGO_INCREMENTAL:'0'}})
  if(result.error || result.status!==0)throw new Error(`${command} failed: ${result.error?.message ?? result.status}`)
}
function prepare() {
  if(process.env.npm_execpath)run(process.execPath,[process.env.npm_execpath,'run','build:desktop'])
  else run('npm',['run','build:desktop'])
  run('cargo',['build','--manifest-path','src-tauri/Cargo.toml','--features','ui-smoke','--locked'])
  const directory=mkdtempSync(join(tmpdir(),'armstrong-ui-preview-'))
  chmodSync(directory,0o700)
  writeFileSync(join(directory,'.armstrong-feature-preview'),'isolated-sample-records-v1\n',{mode:0o600,flag:'wx'})
  const executable=join(directory,process.platform==='win32'?'armstrong-feature-preview.exe':'armstrong-feature-preview')
  copyFileSync(join(project,'src-tauri','target','debug',process.platform==='win32'?'armstrong-desktop.exe':'armstrong-desktop'),executable)
  chmodSync(executable,0o700)
  const result={directory,executable}
  writeFileSync(latest,JSON.stringify(result,null,2)+'\n',{mode:0o600})
  console.log('Feature preview prepared: '+directory)
  return result
}
function open(info) {
  const {directory,executable}=info
  const parent=realpathSync(tmpdir())
  if(dirname(directory)!==parent || !directory.startsWith(join(parent,'armstrong-ui-preview-')) || realpathSync(directory)!==directory || dirname(executable)!==directory || !lstatSync(executable).isFile() || lstatSync(executable).isSymbolicLink() || readFileSync(join(directory,'.armstrong-feature-preview'),'utf8')!=='isolated-sample-records-v1\n' || existsSync(join(directory,'desktop-auth.json')))throw new Error('Choose a prepared isolated feature preview; production profiles are not accepted')
  console.log('Opening the real desktop UI with sample data. Data directory: '+directory)
  const child=spawn(executable,[],{cwd:directory,stdio:'inherit',env:{...process.env,ARMSTRONG_SMOKE_DIR:directory,ARMSTRONG_INTERACTIVE_PREVIEW:'1',XDG_DATA_HOME:join(directory,'data'),XDG_CACHE_HOME:join(directory,'cache')}})
  child.on('error',error=>{console.error(error.message);process.exitCode=1})
  child.on('exit',(code)=>{process.exitCode=code ?? 1})
}
const prepared=mode==='--open'?JSON.parse(readFileSync(latest,'utf8')):prepare()
if(mode!=='--prepare')open(prepared)
