const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
// This harness uses an isolated fake registry and fake npm binary. No credentials or network.
const repo=path.resolve(__dirname,'..'), artifacts=path.resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('Supply the verified bundle directory');
const receipt=JSON.parse(fs.readFileSync(path.join(artifacts,'release-bundle.json')));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pling-release-mock-'));
const mockRepo=path.join(tmp,'repo'), scripts=path.join(mockRepo,'scripts'), bin=path.join(tmp,'bin');
fs.mkdirSync(path.join(scripts,'lib'),{recursive:true});fs.mkdirSync(path.join(mockRepo,'.github'),{recursive:true});fs.mkdirSync(bin);
for(const file of ['scripts/npm-release.mjs','scripts/lib/pack-packages.mjs']) fs.copyFileSync(path.join(repo,file),path.join(mockRepo,file));
for(const entry of receipt.packages){const f=path.join('packages',entry.name.slice('@plingjs/'.length),'package.json');fs.mkdirSync(path.dirname(path.join(mockRepo,f)),{recursive:true});fs.copyFileSync(path.join(repo,f),path.join(mockRepo,f));}
const version=receipt.version,prev='0.0.0', tag=receipt.tag, stateFile=path.join(tmp,'state.json'),calls=path.join(tmp,'calls.jsonl');
fs.writeFileSync(path.join(mockRepo,'.github/npm-release.json'),JSON.stringify({version,previousVersion:prev,publish:true}));
fs.writeFileSync(path.join(tmp,'fetch.mjs'),`
import fs from 'node:fs';
const delay = JSON.parse(process.env.MOCK_DELAY || '{}');
let clock = 0, seen = 0;
// Advance a virtual monotonic clock instead of sleeping minutes in CI.
Object.defineProperty(globalThis, 'performance', {value:{now:()=>clock}});
globalThis.setTimeout = (callback, ms) => { clock += ms; queueMicrotask(callback); };
globalThis.fetch = async url => {
  if(!String(url).startsWith('https://registry.npmjs.org/')) throw Error('Unexpected URL');
  const pkg = decodeURIComponent(String(url).slice('https://registry.npmjs.org/'.length));
  const info = JSON.parse(fs.readFileSync(process.env.MOCK_STATE,'utf8'))[pkg];
  const receipt = JSON.parse(fs.readFileSync(process.env.MOCK_RECEIPT,'utf8'));
  if (pkg === delay.name && info?.versions[receipt.version]) {
    if (delay.kind === 'version' && seen++ < delay.polls) {
      delete info.versions[receipt.version];
      if (!delay.advertised) delete info['dist-tags'][receipt.tag];
    } else if (delay.kind === 'tag' &&
      info['dist-tags'].latest === receipt.version && info['dist-tags'].next === receipt.version &&
      seen++ < delay.polls) {
      info['dist-tags'].latest = '0.0.0';
    }
  }
  return new Response(JSON.stringify(info),{status:info?200:404});
};`);
fs.writeFileSync(path.join(bin,'npm'),`#!/usr/bin/env node
const fs=require('node:fs'),path=require('node:path');const args=process.argv.slice(2),state=JSON.parse(fs.readFileSync(process.env.MOCK_STATE)),receipt=JSON.parse(fs.readFileSync(process.env.MOCK_RECEIPT));fs.appendFileSync(process.env.MOCK_CALLS,JSON.stringify(args)+'\\n');if(args[0]==='publish'){const e=receipt.packages.find(p=>p.file===path.basename(args[1]));if(!e||args[args.indexOf('--tag')+1]!==receipt.tag||state[e.name].versions[receipt.version])process.exit(4);state[e.name].versions[receipt.version]={dist:{integrity:e.integrity}};state[e.name]['dist-tags'][receipt.tag]=receipt.version;}else if(args[0]==='dist-tag'&&args[1]==='add'){const at=args[2].lastIndexOf('@'),name=args[2].slice(0,at),v=args[2].slice(at+1);if(!state[name].versions[v])process.exit(5);state[name]['dist-tags'][args[3]]=v;}else process.exit(6);fs.writeFileSync(process.env.MOCK_STATE,JSON.stringify(state));
`,{mode:0o755});
const env={...process.env,PATH:bin+':'+process.env.PATH,GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'plingjs/pling',GITHUB_REF:'refs/heads/main',GITHUB_SHA:receipt.commit,MOCK_STATE:stateFile,MOCK_CALLS:calls,MOCK_RECEIPT:path.join(artifacts,'release-bundle.json')};
const blank=()=>Object.fromEntries(receipt.packages.map(e=>[e.name,{versions:{},'dist-tags':{latest:prev,next:prev}}]));
const save=s=>fs.writeFileSync(stateFile,JSON.stringify(s));const read=()=>JSON.parse(fs.readFileSync(stateFile,'utf8'));const callCount=()=>fs.existsSync(calls)?fs.readFileSync(calls,'utf8').trim().split('\n').filter(Boolean).length:0;
const execute=(mode,delay={})=>spawnSync(process.execPath,['--import',path.join(tmp,'fetch.mjs'),path.join(scripts,'npm-release.mjs'),mode,artifacts],{env:{...env,MOCK_DELAY:JSON.stringify(delay)},encoding:'utf8',timeout:60000});
try {
  let state=blank(), e=receipt.packages[0];
  state[e.name].versions[version]={dist:{integrity:'bad'}};save(state);
  let r=execute('publish');assert.notEqual(r.status,0);assert.equal(callCount(),0);console.log('Integrity mismatch prevents all mutations');
  state=blank();state[e.name]['dist-tags'].latest='999.0.0';save(state);r=execute('publish');assert.notEqual(r.status,0);assert.equal(callCount(),0);console.log('Unexpected latest tag prevents downgrade');
  state=blank();state[e.name].versions[version]={dist:{integrity:e.integrity}};state[e.name]['dist-tags'][tag]=version;save(state);
  r=execute('publish',{name:receipt.packages[1].name,kind:'version',polls:36});assert.equal(r.status,0,r.stderr);assert.equal(callCount(),receipt.packages.length-1);state=read();
  for(const p of receipt.packages){assert.equal(state[p.name].versions[version].dist.integrity,p.integrity);assert.equal(state[p.name]['dist-tags'].latest,prev);assert.equal(state[p.name]['dist-tags'].next,prev);}
  console.log('Partial matching publish resumes, accepts 3-minute registry delay, no default tags changed');
  r=execute('publish');assert.equal(r.status,0,r.stderr);assert.equal(callCount(),receipt.packages.length-1);console.log('Matching retry performs zero new publishes');
  r=execute('promote',{name:receipt.packages[0].name,kind:'tag',polls:36});assert.equal(r.status,0,r.stderr);assert.equal(callCount(),receipt.packages.length*3-1);state=read();for(const p of receipt.packages){assert.equal(state[p.name]['dist-tags'].latest,version);assert.equal(state[p.name]['dist-tags'].next,version);}
  r=execute('promote');assert.equal(r.status,0,r.stderr);assert.equal(callCount(),receipt.packages.length*3-1);console.log('Promotion waits for delayed tags, retry idempotent');
  // A successful write that stays invisible must stop, not retry or advance.
  state=blank();save(state);fs.writeFileSync(calls,'');
  r=execute('publish',{name:e.name,kind:'version',polls:1000});
  assert.notEqual(r.status,0);assert.match(r.stderr,/stop and reconcile before retry/);
  assert.equal(callCount(),1);assert.equal(read()[e.name].versions[version].dist.integrity,e.integrity);
  console.log('Visibility timeout stops after one accepted mutation');
  // A candidate tag already advertises the version; do not issue another publish.
  r=execute('publish',{name:e.name,kind:'version',polls:36,advertised:true});
  assert.equal(r.status,0,r.stderr);assert.equal(callCount(),receipt.packages.length);
  console.log('Advertised but not yet visible candidate resumes without duplicate publish');
  r=execute('promote',{name:e.name,kind:'tag',polls:1000});
  assert.notEqual(r.status,0);assert.match(r.stderr,/stop and reconcile before retry/);
  assert.equal(callCount(),receipt.packages.length*3); // all tag writes, no duplicate
  r=execute('promote');assert.equal(r.status,0,r.stderr);
  assert.equal(callCount(),receipt.packages.length*3);
  console.log('Tag visibility timeout stops; reconciled retry makes no writes');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
