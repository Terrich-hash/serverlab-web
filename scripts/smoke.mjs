import {V86} from "v86";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {emulatorOptions,wireBoot,guestFiles,repairCheckCommand} from "../site/guest.mjs";

const assets=resolve(process.argv[2] ?? "site/assets")+"/";
const readPrograms=async id=>Object.fromEntries(await Promise.all(guestFiles(id).map(async name=>[name,await readFile(assets+name)])));
const fixtures=[
  {id:"wrong-upstream",broken:502,fix:"printf '9000\\n' > upstream.conf; kill -HUP $(cat gateway.pid); sleep 1"},
  {id:"inventory-down",broken:502,fix:"./labctl inventory > inventory.log 2>&1 & sleep 1"},
  {id:"disk-full",broken:507,fix:"rm spool/verbose-debug.log"},
  {id:"stock-permissions",broken:503,
    loose:"cat inventory.log; chmod 0644 /tmp/serverlab-inventory/stock.json; cd /tmp; unset SERVERLAB_SCENARIO",
    fix:"chmod 0640 /tmp/serverlab-inventory/stock.json"},
];

for(const {id,broken,loose,fix} of fixtures){
  let tail="", stage=0;
  let finish;
  const complete=new Promise((resolve,reject)=>finish={resolve,reject});
  const vm=new V86(emulatorOptions(assets));
  const check=repairCheckCommand(id);
  const timeout=setTimeout(()=>finish.reject(new Error(`${id} VM timeout: ${tail}`)),80_000);
  wireBoot(vm,await readPrograms(id),c=>{
    if (c==="\r") return;
    tail=(tail+c).slice(-6000);
    if (stage===1 && tail.endsWith(`\nHTTP ${broken}`)) {
      if(loose){
        stage=3; vm.serial0_send(loose+"; "+check);
      }else{
        stage=2; vm.serial0_send(fix+"; "+check);
      }
    } else if (stage===3 && tail.endsWith("\nREPAIR VERIFIED")) {
      finish.reject(new Error(id+" accepted a world-readable stock snapshot"));
    } else if (stage===3 && tail.endsWith("\nNOT RECOVERED")) {
      try{
        assert.match(tail,/uid=2001 gid=2001/);
        assert.match(tail,/stock\.json: permission denied/i);
        assert.match(tail,/HTTP 200/);
        stage=2; vm.serial0_send(fix+"; "+check);
      }catch(error){finish.reject(error);}
    } else if (stage===2 && tail.endsWith("\nREPAIR VERIFIED")) {
      try {
        assert.match(tail,/HTTP 200/);
        if(loose){
          stage=4;
          vm.serial0_send("kill -TERM $(cat /root/serverlab/gateway.pid); sleep 1; "+check);
        }else finish.resolve();
      }
      catch(error){finish.reject(error);}
    } else if (stage===4 && tail.endsWith("\nNOT RECOVERED")) {
      try {assert.match(tail,/connection refused/); finish.resolve();}
      catch(error){finish.reject(error);}
    }
  },status=>{
    if(status==="fail"){finish.reject(new Error(id+" guest did not start: "+tail));return;}
    stage=1; vm.serial0_send("./labctl probe\n");
  },id);
  try {
    await complete;
    console.log(`Real Linux ${id}: reproduced HTTP ${broken}, ${loose?"rejected the broad permission change, ":""}repaired, and verified HTTP 200.`);
  } finally {
    clearTimeout(timeout);
    await vm.destroy();
  }
}

const gitId="merge-conflict";
const gitVM=new V86(emulatorOptions(assets));
let gitTail="", gitStage=0, endGit;
const gitResult=new Promise((resolve,reject)=>endGit={resolve,reject});
const gitDeadline=setTimeout(()=>endGit.reject(new Error("Git lab timed out: "+gitTail)),80_000);
const verifyGit=repairCheckCommand(gitId);
wireBoot(gitVM,await readPrograms(gitId),c=>{
  if(c==="\r")return;
  gitTail=(gitTail+c).slice(-8000);
  if(c!=="\n")return;
  try{
    if(gitTail.endsWith("\nNOT RECOVERED\n")){
      if(gitStage===1){
        assert.match(gitTail,/CONFLICT \(content\)/);
        assert.match(gitTail,/git version 2\.56\.1/);
        assert.match(gitTail,/merge is still in progress/);
        gitStage=2;
        // Resolving by taking ours alone is clean Git history, but loses a teammate's fix.
        gitVM.serial0_send("git checkout --ours service.conf && git add service.conf && git commit -m 'Keep timeout only'; "+verifyGit);
      }else if(gitStage===2){
        assert.match(gitTail,/retain both fixes/);
        gitStage=3;
        gitVM.serial0_send("printf 'retry_count=3\\ntimeout_seconds=30\\n' >service.conf && git add service.conf && git commit --amend --no-edit && cd /tmp; "+verifyGit);
      }else throw new Error("Valid merge rejected: "+gitTail);
    }
    if(gitTail.endsWith("\nREPAIR VERIFIED\n")){
      assert.equal(gitStage,3,"Accepted an unresolved or half-fixed merge");
      assert.match(gitTail,/Both branch tips and both settings are intact/);
      endGit.resolve();
    }
  }catch(error){endGit.reject(error);}
},status=>{
  if(status==="fail"){endGit.reject(new Error("Git lab did not start: "+gitTail));return;}
  gitStage=1;
  gitVM.serial0_send("git status --short; "+verifyGit);
},gitId);
try{
  await gitResult;
  console.log("Real Git merge-conflict: rejected an unresolved merge and a lost fix, then verified both fixes and both parent commits.");
}finally{
  clearTimeout(gitDeadline);
  await gitVM.destroy();
}
