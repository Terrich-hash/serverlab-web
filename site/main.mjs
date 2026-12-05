import {emulatorOptions,wireBoot} from "./guest.mjs";
import {tracks,catalog,available,trackName,findIncident,matchIncidents} from "./catalog.mjs";
import {cleanProgress,readProgress,saveProgress,recordProgress,progressSummary} from "./progress.mjs";

const by = id => document.getElementById(id);
const el = (tag,className,text) => {
  const node=document.createElement(tag);
  if(className) node.className=className;
  if(text!==undefined) node.textContent=text;
  return node;
};
const status = message => {by("state").textContent=message;};
const note = message => {by("message").textContent=message;};
const dir = new URL("./assets/",import.meta.url).href;
let storage;
try { storage=window.localStorage; } catch {}
let progress=readProgress(storage);
let persistent=Boolean(storage);
let current=available[0], nextSuggested=available[0];
let vm, unwire, ready=false, active=false, timeout, generation=0;
let verifyUntil=0, serialLine="";
const Terminal=globalThis.Terminal;
const xterm=Terminal ? new Terminal({
  cols:Math.max(26,Math.min(88,Math.floor((by("terminal").clientWidth-22)/8))),
  rows:15,fontSize:13,scrollback:500,cursorBlink:true,
  theme:{background:"#0d1210",foreground:"#e3f1e0"},
}) : null;

if(xterm){
  xterm.open(by("terminal"));
  xterm.writeln("Choose an incident, then boot its Linux guest.");
  xterm.onData(value=>{if(ready) vm?.serial0_send(value);});
  window.addEventListener("resize",()=>xterm.resize(Math.max(26,Math.min(88,Math.floor((by("terminal").clientWidth-22)/8))),15));
}
for(const track of tracks){
  const option=el("option","",track.name); option.value=track.id; by("track-filter").append(option);
}

function drawDashboard() {
  const summary=progressSummary(progress);
  nextSuggested=summary.next;
  by("progress-title").textContent=`${summary.complete} of ${summary.total} repaired`;
  const bar=by("progress-bar");
  bar.max=summary.total;
  bar.value=summary.complete;
  bar.textContent=summary.complete+" of "+summary.total;
  by("progress-detail").textContent=(summary.started ? `${summary.started} live incident${summary.started===1?"":"s"} attempted. ` : "No incidents started yet. ")
    +(persistent?"Progress is saved on this device.":"Browser storage is unavailable; progress lasts for this tab.");
  by("complete-metric").textContent=summary.complete;
  by("live-metric").textContent=available.length;
  by("planned-metric").textContent=catalog.length-available.length;
  by("tracks-metric").textContent=tracks.length;
  by("clear-progress").disabled=!summary.started;
  by("next-title").textContent=nextSuggested.title;
  by("next-description").textContent=nextSuggested.description;
  by("next-incident").textContent=summary.complete===summary.total ? "Replay a lab ↗" : "Open incident ↗";
}

function drawCatalog() {
  const tone=by("status-filter").value;
  const filtered=matchIncidents({
    search:by("search-incidents").value,
    track:by("track-filter").value,
    status:tone==="completed"?"live":tone,
  }).filter(item=>tone!=="completed"||progress.records[item.id]?.completedAt);
  by("catalog-count").textContent=`Showing ${filtered.length} of ${catalog.length} incidents`;
  const grid=by("incident-grid");
  grid.replaceChildren();
  if(!filtered.length) {
    grid.append(el("p","panel empty","No incidents match. Try another search or clear the filters."));
    return;
  }
  for(const item of filtered){
    const card=el("article","panel incident-card");
    const row=el("div","card-top"); row.append(el("span","mono",item.code));
    const record=progress.records[item.id];
    const badge=record?.completedAt ? ["badge completed","Repaired"] : item.live ?
      ["badge live",record?.startedAt?"Started":"Play now"] : ["badge planned","Planned"];
    row.append(el("span",...badge)); card.append(row);
    card.append(el("h3","",item.title),el("p","muted",item.description),
      el("p","skills",item.skills), el("p","metadata",`${trackName[item.track]} · ${item.level} · ~${item.minutes} min`));
    if(item.live){
      const button=el("button","secondary compact",record?.completedAt?"Replay incident":"Open incident");
      button.type="button";button.setAttribute("aria-label",button.textContent+": "+item.title);
      button.addEventListener("click",()=>selectLab(item.id));card.append(button);
    }else card.append(el("span","roadmap-note","Not playable yet"));
    grid.append(card);
  }
}

function drawRoadmap(){
  const grid=by("roadmap-grid"); grid.replaceChildren();
  for(const [index,track] of tracks.entries()){
    const items=catalog.filter(x=>x.track===track.id);
    const live=items.filter(x=>x.live);
    const verified=live.filter(x=>progress.records[x.id]?.completedAt).length;
    const card=el("article","panel track-card");
    const head=el("div","card-top");
    head.append(el("span","mono",String(index+1).padStart(2,"0")),
      el("span",live.length?"badge live":"badge planned",live.length?"Available":"Planned"));
    card.append(head,el("h3","",track.name),el("p","muted",track.summary),
      el("p","roadmap-note",live.length?`${verified} of ${live.length} live labs repaired`:`${items.length} incidents on the roadmap`));
    const button=el("button","secondary compact","View incidents");
    button.type="button";button.setAttribute("aria-label","View "+track.name+" incidents");
    button.addEventListener("click",()=>{
      by("track-filter").value=track.id; by("search-incidents").value=""; by("status-filter").value="all";
      drawCatalog(); by("incidents").scrollIntoView({block:"start"});
    });
    card.append(button);grid.append(card);
  }
}
function drawProgress(){drawDashboard();drawCatalog();drawRoadmap();}
function writeProgress(complete=false){
  progress=recordProgress(progress,current.id,complete);
  persistent=saveProgress(storage,progress);
  drawProgress();
}
function renderButtons() {
  by("boot").disabled=active;
  by("reset").disabled=!active;
  by("grade").disabled=!ready;
}
function briefing(){
  by("lab-code").textContent=current.code+" / "+trackName[current.track];
  by("lab-title").textContent=current.title;
  by("lab-description").textContent=current.description;
  by("lab-steps").replaceChildren(...current.steps.map(step=>el("li","",step)));
  by("hint-one").textContent=current.hints[0]; by("hint-two").textContent=current.hints[1];
  by("detail-one").open=false; by("detail-two").open=false;
  status("Ready to boot");
  note("A desktop browser works best. The first boot downloads the Linux image.");
}
async function close(){
  ++generation;
  clearTimeout(timeout);
  unwire?.();
  const old=vm; vm=undefined; ready=false; active=false; verifyUntil=0; serialLine="";
  renderButtons();
  if(old) await old.destroy();
}
async function selectLab(id){
  const next=findIncident(id);
  if(!next?.live) return;
  if(next.id!==current.id){
    if(active&&!window.confirm("Switch incidents? Changes to this temporary Linux guest will be discarded.")) return;
    await close();
    current=next; briefing();
    xterm?.reset();
    xterm?.writeln("Boot this incident’s fresh Linux guest to begin.");
  }
  by("lab-title").focus();
  by("workbench").scrollIntoView({block:"start"});
}
function serial(character){
  xterm.write(character);
  if(character==="\r")return;
  if(character!=="\n"){serialLine=(serialLine+character).slice(-140);return;}
  if(Date.now()<=verifyUntil&&serialLine.trim()==="REPAIR VERIFIED"){
    verifyUntil=0;
    writeProgress(true);
    status("Repair verified");
    note("HTTP 200 received. This repair is recorded in your dashboard.");
  }else if(Date.now()<=verifyUntil&&serialLine.trim()==="NOT RECOVERED"){
    verifyUntil=0;
    note("Not recovered yet. Use the terminal output to keep investigating.");
  }
  serialLine="";
}
async function boot(){
  if(active)return;
  if(!xterm||!globalThis.V86){
    status("Runtime unavailable"); note("The Linux runtime files did not load. Refresh and try again."); return;
  }
  const key=++generation;
  active=true; ready=false; renderButtons(); xterm.reset();
  status("Downloading assets"); note("Booting your private browser guest. Keep this tab open.");
  try{
    const [labctl,start]=await Promise.all(["labctl","start.sh"].map(async name=>{
      const r=await fetch(dir+name); if(!r.ok) throw new Error();
      return new Uint8Array(await r.arrayBuffer());
    }));
    if(key!==generation)return;
    vm=new globalThis.V86(emulatorOptions(dir));
    status("Booting Linux");
    unwire=wireBoot(vm,{labctl,start},serial,event=>{
      if(key!==generation)return;
      if(event==="ready"){
        clearTimeout(timeout); ready=true; renderButtons(); writeProgress();
        status("Linux running"); note("Run ./labctl probe to reproduce the incident, then check the logs."); xterm.focus();
      }else{
        status("Boot did not finish"); note("Reset the guest and try again.");
      }
    },current.id);
    timeout=setTimeout(()=>{
      if(!ready&&key===generation){status("Boot timed out"); note("Reset the guest and try a recent desktop browser.");}
    },85000);
  }catch{
    if(key!==generation)return;
    await close(); status("Boot failed"); note("The guest files could not be loaded. Refresh and try again.");
  }
}
by("boot").addEventListener("click",boot);
by("reset").addEventListener("click",async()=>{
  if(!window.confirm("Reset the Linux guest? Your saved progress will be kept."))return;
  await close(); await boot();
});
by("grade").addEventListener("click",()=>{
  if(!ready)return;
  verifyUntil=Date.now()+12000;
  note("Checking the actual HTTP response from the Linux guest…");
  vm?.serial0_send("./labctl check\n"); xterm?.focus();
});
by("next-incident").addEventListener("click",()=>selectLab(nextSuggested.id));
by("clear-progress").addEventListener("click",()=>{
  if(!window.confirm("Clear completed and attempted incidents saved on this device?"))return;
  progress=cleanProgress(null); persistent=saveProgress(storage,progress); drawProgress();
});
by("search-incidents").addEventListener("input",drawCatalog);
by("track-filter").addEventListener("change",drawCatalog);
by("status-filter").addEventListener("change",drawCatalog);
by("clear-filters").addEventListener("click",()=>{
  by("search-incidents").value=""; by("track-filter").value="all"; by("status-filter").value="all"; drawCatalog();
});
briefing(); drawProgress(); renderButtons();
