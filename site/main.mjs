import {emulatorOptions,wireBoot} from "./guest.mjs";

const by = id => document.getElementById(id);
const status = message => {by("state").textContent=message;};
const note = message => {by("message").textContent=message;};
const dir = new URL("./assets/",import.meta.url).href;
let vm, unwire, ready=false, timeout, generation=0;
const Terminal = globalThis.Terminal;
const xterm = Terminal ? new Terminal({
  cols: Math.max(26, Math.min(83, Math.floor((by("terminal").clientWidth-22)/8))),
  rows:15, fontSize:13, scrollback:500, cursorBlink:true,
  theme:{background:"#0b100e",foreground:"#d8f6d0"},
}) : null;

if (xterm) {
  xterm.open(by("terminal"));
  xterm.writeln("Click Boot Linux lab to start. No backend is contacted.");
  xterm.onData(value => { if(ready) vm?.serial0_send(value); });
}

function render(active) {
  by("boot").disabled=active;
  by("reset").disabled=!active;
  by("grade").disabled=!ready;
}
async function close() {
  ++generation;
  clearTimeout(timeout);
  unwire?.();
  const old=vm;
  vm=undefined;
  ready=false;
  render(false);
  if(old) await old.destroy();
}

async function boot() {
  if(!xterm||!globalThis.V86) {
    status("Runtime unavailable");
    note("The Linux runtime files did not load. Refresh and try again.");
    return;
  }
  const key=++generation;
  render(true); xterm.reset();
  status("Downloading assets");
  note("Booting your private browser guest. Keep this tab open.");
  try {
    const [labctl,start]=await Promise.all(["labctl","start.sh"].map(async name=>{
      const r=await fetch(dir+name);
      if(!r.ok) throw new Error();
      return new Uint8Array(await r.arrayBuffer());
    }));
    if(key!==generation) return;
    vm=new globalThis.V86(emulatorOptions(dir));
    status("Booting Linux");
    unwire=wireBoot(vm,{labctl,start},c=>xterm.write(c),event=>{
      if(key!==generation) return;
      if(event==="ready"){
        clearTimeout(timeout);
        ready=true; status("Linux running"); render(true);
        note("Reproduce the incident with ./labctl probe, then read the logs.");
        xterm.focus();
      } else {
        status("Boot did not finish"); note("Reset the guest and try again.");
      }
    });
    timeout=setTimeout(()=>{
      if(!ready&&key===generation){status("Boot timed out");note("Reset the guest and try a recent desktop browser.");}
    },85000);
  } catch {
    if(key!==generation) return;
    await close();
    status("Boot failed"); note("The guest assets could not be loaded. Try refreshing the page.");
  }
}
by("boot").addEventListener("click",boot);
by("reset").addEventListener("click",async()=>{
  if(!window.confirm("Reset this Linux session and discard its changes?")) return;
  await close();
  await boot();
});
by("grade").addEventListener("click",()=>{
  if(ready){vm?.serial0_send("./labctl check\n");xterm?.focus();}
});
