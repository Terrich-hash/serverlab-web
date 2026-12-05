import {V86} from "v86";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {emulatorOptions,wireBoot} from "../site/guest.mjs";

const assets=resolve(process.argv[2] ?? "site/assets")+"/";
const [labctl,start]=await Promise.all(["labctl","start.sh"].map(f=>readFile(assets+f)));
const fixtures=[
  {id:"wrong-upstream",broken:502,fix:"printf '9000\\n' > upstream.conf; kill -HUP $(cat gateway.pid); sleep 1"},
  {id:"inventory-down",broken:502,fix:"./labctl inventory > inventory.log 2>&1 & sleep 1"},
  {id:"disk-full",broken:507,fix:"rm spool/verbose-debug.log"},
];

for(const {id,broken,fix} of fixtures){
  let tail="", stage=0;
  let finish;
  const complete=new Promise((resolve,reject)=>finish={resolve,reject});
  const vm=new V86(emulatorOptions(assets));
  const timeout=setTimeout(()=>finish.reject(new Error(`${id} VM timeout: ${tail}`)),80_000);
  wireBoot(vm,{labctl,start},c=>{
    if (c==="\r") return;
    tail=(tail+c).slice(-6000);
    if (stage===1 && tail.endsWith(`\nHTTP ${broken}`)) {
      stage=2; vm.serial0_send(fix+"; ./labctl check\n");
    } else if (stage===2 && tail.endsWith("\nREPAIR VERIFIED")) {
      try {assert.match(tail,/HTTP 200/); finish.resolve();}
      catch(error){finish.reject(error);}
    }
  },status=>{
    if(status==="fail"){finish.reject(new Error(id+" guest did not start: "+tail));return;}
    stage=1; vm.serial0_send("./labctl probe\n");
  },id);
  try {
    await complete;
    console.log(`Real Linux ${id}: reproduced HTTP ${broken}, repaired, and verified HTTP 200.`);
  } finally {
    clearTimeout(timeout);
    await vm.destroy();
  }
}
