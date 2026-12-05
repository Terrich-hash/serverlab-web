import {V86} from "v86";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {emulatorOptions,wireBoot} from "../site/guest.mjs";

const assets=resolve(process.argv[2] ?? "site/assets")+"/";
const kv = await Promise.all(["labctl","start.sh"].map(f=>readFile(assets+f)));
let tail="", stage=0;
let finish;
const complete=new Promise((resolve,reject)=>finish={resolve,reject});
const vm=new V86(emulatorOptions(assets));
const timeout=setTimeout(()=>finish.reject(new Error("VM timeout: "+tail)),85_000);
wireBoot(vm,{labctl:kv[0],start:kv[1]},c=>{
  if (c==="\r") return;
  tail=(tail+c).slice(-6000);
  if (stage===1 && tail.endsWith("\nHTTP 502")) {
    stage=2;
    vm.serial0_send("printf '9000\\n' > upstream.conf; kill -HUP $(cat gateway.pid); sleep 1; ./labctl check\n");
  } else if (stage===2 && tail.endsWith("\nREPAIR VERIFIED")) {
    assert.match(tail,/HTTP 200/);
    finish.resolve();
  }
},status=>{
  if(status==="fail"){finish.reject(new Error("guest did not start: "+tail));return;}
  stage=1;
  vm.serial0_send("./labctl probe\n");
});

try {
  await complete;
  console.log("Real Linux guest booted with its TCP services; proxy returned 502, then 200 after config reload.");
} finally {
  clearTimeout(timeout);
  await vm.destroy();
}
