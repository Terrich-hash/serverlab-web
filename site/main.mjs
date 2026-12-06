import {emulatorOptions,wireBoot,guestFiles,repairCheckCommand} from "./guest.mjs?v=git-1";
import {tracks,catalog,available,trackName,findIncident,matchIncidents} from "./catalog.mjs?v=git-1";
import {cleanProgress,readProgress,saveProgress,recordProgress,progressSummary} from "./progress.mjs?v=git-1";
import {unlockedBadges,captionFor,downloadBadge,badgeName} from "./rewards.mjs?v=git-1";
import {accountRequest} from "./accounts.mjs";
import {launchUrl,legacyDestination,badgeElementId,badgeUrl,completedRepairCopy} from "./routes.mjs?v=git-1";

const redirectTo=legacyDestination(window.location.href);
if(redirectTo)window.location.replace(redirectTo);
import {submissionUrl,fetchLeaderboard} from "./leaderboard.mjs?v=git-1";

const by = id => document.getElementById(id);
const page = document.body.dataset.page;
const on=(id,event,fn)=>by(id)?.addEventListener(event,fn);
const params=new URLSearchParams(window.location.search);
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
let account=null, accountSync=false, accountBusy=false, queue=new Map(), syncTimer;
let accountLoading=page!=="feedback", syncTask=null;
const attempts=value=>Object.entries(value.records).map(([id,row])=>({id,complete:Boolean(row.completedAt)}));
const guestProgress=()=>readProgress(storage);
let pendingEmailToken=null;
function readEmailLink(){
  const match=window.location.hash.match(/^#email=([A-Za-z0-9_-]{43})$/);
  if(!match||page!=="account")return;
  pendingEmailToken=match[1];
  history.replaceState(null,"",window.location.pathname+"#account");
  by("email-verify-status").textContent="";
  by("email-verify").hidden=Boolean(account);
  by("account").scrollIntoView();
}
window.addEventListener("hashchange",readEmailLink);
readEmailLink();
let emailEnabled=false;
const providerNames={google:"Google",github:"GitHub",email:"email"};
const selectedLab=findIncident(params.get("incident"));
let current=selectedLab?.live?selectedLab:available[0], nextSuggested=available[0];
let vm, unwire, ready=false, active=false, timeout, generation=0;
let verifyTimer, serialLine="";
const Terminal=globalThis.Terminal, FitAddon=globalThis.FitAddon?.FitAddon;
const terminalElement=by("terminal");
const xterm=Terminal&&terminalElement ? new Terminal({
  cols:80,rows:24,fontSize:13,scrollback:800,cursorBlink:true,
  theme:{background:"#0d1210",foreground:"#e3f1e0"},
}) : null;
if(xterm){
  const fit=FitAddon?new FitAddon():null;
  if(fit)xterm.loadAddon(fit);
  xterm.open(terminalElement);
  let scheduledFit;
  const scheduleFit=()=>{
    if(scheduledFit!==undefined)return;
    scheduledFit=requestAnimationFrame(()=>{
      scheduledFit=undefined;
      if(!terminalElement.clientWidth||!terminalElement.clientHeight)return;
      if(fit)fit.fit();
      else{
        const cols=Math.max(2,Math.floor((terminalElement.clientWidth-16)/8));
        const rows=Math.max(1,Math.floor(terminalElement.clientHeight/15));
        if(cols!==xterm.cols||rows!==xterm.rows)xterm.resize(cols,rows);
      }
    });
  };
  const observer=new ResizeObserver(scheduleFit);
  observer.observe(terminalElement);
  document.fonts?.ready.then(scheduleFit);
  scheduleFit();
  xterm.writeln("Choose an incident, then boot its Linux guest.");
  xterm.onData(value=>{if(ready) vm?.serial0_send(value);});
  bindTerminalExpansion(scheduleFit);
}

function bindTerminalExpansion(scheduleFit){
  const panel=by("terminal-panel"), control=by("terminal-expand");
  const temporarilyInert=new Set();
  const expanded=()=>document.fullscreenElement===panel||panel.hasAttribute("data-expanded");
  const update=()=>{
    const open=expanded();
    control.setAttribute("aria-pressed",String(open));
    control.textContent=open?"Exit full screen":"Full screen";
    scheduleFit();
  };
  function overlay(open){
    panel.toggleAttribute("data-expanded",open);
    document.body.classList.toggle("terminal-view-open",open);
    if(open){
      for(let node=panel;node!==document.body;node=node.parentElement){
        for(const other of node.parentElement.children){
          if(other===node||other.inert)continue;
          other.inert=true;temporarilyInert.add(other);
        }
      }
    }else{
      for(const other of temporarilyInert)other.inert=false;
      temporarilyInert.clear();
    }
    update();
    control.focus({preventScroll:true});
  }
  control.addEventListener("click",async()=>{
    if(panel.hasAttribute("data-expanded")){overlay(false);return;}
    if(document.fullscreenElement===panel){
      await document.exitFullscreen().catch(()=>{});
      return;
    }
    if(document.fullscreenEnabled&&typeof panel.requestFullscreen==="function"){
      try{await panel.requestFullscreen();return;}catch{}
    }
    overlay(true);
  });
  document.addEventListener("fullscreenchange",update);
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&panel.hasAttribute("data-expanded")){
      event.preventDefault();overlay(false);
    }
  },true);
  window.addEventListener("pagehide",()=>{if(panel.hasAttribute("data-expanded"))overlay(false);});
}
if(page==="incidents"){
  const select=by("track-filter");
  for(const track of tracks){
    const option=el("option","",track.name); option.value=track.id; select.append(option);
  }
  const track=params.get("track");
  if(tracks.some(item=>item.id===track))select.value=track;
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
    +(account?(queue.size?"Account progress has changes waiting to sync.":"Progress is saved to your account.")
      :(persistent?"Guest progress is saved on this device.":"Browser storage is unavailable; guest progress lasts for this tab."));
  by("complete-metric").textContent=summary.complete;
  by("live-metric").textContent=available.length;
  by("planned-metric").textContent=catalog.length-available.length;
  by("tracks-metric").textContent=tracks.length;
  by("clear-progress").disabled=!summary.started||accountSync||accountBusy||accountLoading;
  by("next-title").textContent=nextSuggested.title;
  by("next-description").textContent=nextSuggested.description;
  by("next-incident").textContent=summary.complete===summary.total ? "Replay a lab ↗" : "Open incident ↗";
  by("next-incident").href=launchUrl(nextSuggested.id);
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
      const link=el("a","button-link quiet-link",record?.completedAt?"Replay incident":"Open incident");
      link.setAttribute("aria-label",link.textContent+": "+item.title);
      link.href=launchUrl(item.id);card.append(link);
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
    const link=el("a","button-link quiet-link","View incidents");
    link.setAttribute("aria-label","View "+track.name+" incidents");
    link.href="./incidents.html?"+new URLSearchParams({track:track.id});
    card.append(link);grid.append(card);
  }
}
function drawProgress(){
  if(page==="dashboard")drawDashboard();
  else if(page==="incidents")drawCatalog();
  else if(page==="roadmap")drawRoadmap();
  else if(page==="badges")drawRewards();
  else if(page==="leaderboard")drawSubmission();
}
let lastFocusedBadge="";
function focusLinkedBadge(){
  if(page!=="badges")return;
  const requested=available.map(item=>badgeElementId(item.id)).find(id=>location.hash==="#"+id);
  for(const card of by("badge-grid").children)card.classList.toggle("linked-badge",card.id===requested);
  if(!requested){lastFocusedBadge="";return;}
  if(accountLoading)return;
  if(lastFocusedBadge===requested)return;
  const card=by(requested);
  if(!card)return;
  lastFocusedBadge=requested;
  card.focus({preventScroll:true});
  card.scrollIntoView({block:"center"});
}
if(page==="badges")window.addEventListener("hashchange",focusLinkedBadge);
function drawRewards(){
  const badges=unlockedBadges(progress);
  const grid=by("badge-grid");
  grid.replaceChildren();
  by("badge-count").textContent=badges.length
    ? `${badges.length} of ${available.length} badges unlocked`
    : "Verify a repair to earn your first badge.";
  for(const item of available){
    const badge=badges.find(x=>x.id===item.id);
    const card=el("article","panel reward-card"+(badge?" unlocked":" locked"));
    card.id=badgeElementId(item.id);
    card.tabIndex=-1;
    const icon=el("div","award-icon",badge?"✓":"○");icon.setAttribute("aria-hidden","true");
    card.append(icon,el("p","mono",item.code),el("h3","",item.title),el("p","muted",badge?"Incident repaired":"Locked until the repair check passes"));
    if(badge){
      const actions=el("div","reward-actions");
      const download=el("button","compact","Download PNG");
      download.type="button";download.setAttribute("aria-label","Download PNG badge: "+item.title);
      download.addEventListener("click",async()=>{
        const name=badgeName(badgeNameInput.value);
        if(!name){
          badgeNameInput.setAttribute("aria-invalid","true");
          badgeNameError.hidden=false;
          badgeNameError.textContent="Enter a display name to download your badge.";
          by("badge-message").textContent="";
          badgeNameInput.focus();
          return;
        }
        try {
          await downloadBadge(badge,name);
          by("badge-message").textContent="Badge downloaded. Add it as an image to your LinkedIn post.";
        } catch {by("badge-message").textContent="The badge image didn’t download. Try again in a desktop browser.";}
      });
      const copy=el("button","secondary compact","Copy LinkedIn caption");
      copy.type="button";copy.setAttribute("aria-label","Copy LinkedIn caption: "+item.title);
      copy.addEventListener("click",async()=>{
        const value=captionFor(badge);
        try{
          await navigator.clipboard.writeText(value);
          by("caption-fallback").hidden=true;
          by("badge-message").textContent="LinkedIn caption copied.";
        }catch{
          by("caption-fallback").hidden=false;
          by("caption-text").value=value;
          by("caption-text").focus();by("caption-text").select();
          by("badge-message").textContent="Select and copy the caption below.";
        }
      });
      actions.append(download,copy); card.append(actions);
    }
    grid.append(card);
  }
  focusLinkedBadge();
}
function drawSubmission(){
  const url=submissionUrl(progress), submit=by("submit-score");
  submit.hidden=!url;
  if(url){
    submit.href=url;
    by("submit-info").textContent="You’ll preview the public submission on GitHub before posting.";
  }else{
    submit.removeAttribute("href");
    by("submit-info").textContent="Verify at least one repair to submit a score.";
  }
}
let boardLoading=false;
async function loadBoard(){
  if(boardLoading)return;
  boardLoading=true;
  by("refresh-board").disabled=true;
  const msg=by("board-status");
  msg.textContent="Loading approved community scores…";
  try{
    const {rows,truncated}=await fetchLeaderboard();
    const body=by("board-body");
    body.replaceChildren();
    for(const row of rows){
      const tr=el("tr");
      const profile=el("a","",row.login);profile.href=row.profileUrl;profile.target="_blank";profile.rel="noopener noreferrer";
      const source=el("a","","View");source.href=row.issueUrl;source.target="_blank";source.rel="noopener noreferrer";
      const who=el("td");who.append(profile);const link=el("td");link.append(source);
      tr.append(el("td","",String(row.rank)),who,el("td","",String(row.completed)),link);
      body.append(tr);
    }
    by("board-table-wrap").hidden=!rows.length;
    msg.textContent=rows.length?`${rows.length} ranked learner${rows.length===1?"":"s"}${truncated?" · up to 100 recent submissions per score shown":""}.`
      :"No approved scores yet. Solve an incident and submit your score to be one of the first.";
  }catch{
    msg.textContent=by("board-body").children.length
      ?"Couldn’t refresh. Showing the last results from this visit."
      :"The public leaderboard is temporarily unavailable. Your local progress and badges are unaffected.";
  }finally{boardLoading=false;by("refresh-board").disabled=false;}
}
function updateAccountControls(){
  const retry=by("retry-sync");
  if(retry){
    retry.hidden=!account||!queue.size||accountSync;
    retry.disabled=accountBusy||accountSync;
  }
  if(page!=="account"){drawProgress();return;}
  by("account-controls").hidden=!account;
  by("email-account").hidden=Boolean(account)||!emailEnabled;
  if(account)by("email-verify").hidden=true;
  by("account-providers").hidden=Boolean(account)||(
    by("google-login").hidden&&by("github-login").hidden);
  by("import-progress").hidden=!account||!attempts(guestProgress()).length;
  for(const id of ["import-progress","sign-out","delete-account"])
    by(id).disabled=accountBusy||accountSync;
  if(account)by("account-detail").textContent="Signed in as "+account.name+" with "+(providerNames[account.provider]??"your account provider")+".";
  else by("account-detail").textContent="Sign in to sync lab progress and badge eligibility across devices. Guest practice is still available.";
  drawProgress();
}
const accountNote=value=>{
  const note=by("account-status")||by("sync-status");
  if(note)note.textContent=value;
  if(by("repair-completion")?.open)by("repair-sync-status").textContent=value;
};
function discardSignedInSession(){
  clearTimeout(syncTimer); queue.clear(); account=null; progress=guestProgress();persistent=Boolean(storage);
  if(by("reward-jump"))by("reward-jump").hidden=true;
  updateAccountControls();
}
function queueEvent(id,complete){
  queue.set(id,{id,complete:Boolean(complete||queue.get(id)?.complete)});
}
function flushProgress(){
  if(syncTask)return syncTask;
  if(!account||accountBusy||!queue.size)return Promise.resolve();
  syncTask=saveQueuedProgress().finally(()=>{syncTask=null;});
  return syncTask;
}
async function saveQueuedProgress(){
  accountSync=true; const expected=account.id, sent=[...queue.values()];
  updateAccountControls(); accountNote("Syncing account progress…");
  let success=false;
  try{
    const saved=await accountRequest("/v1/progress","POST",expected,{events:sent});
    for(const row of sent)if(queue.get(row.id)===row)queue.delete(row.id);
    progress=cleanProgress(saved.progress);
    for(const row of queue.values())progress=recordProgress(progress,row.id,row.complete);
    success=true;
    accountNote("Progress synced. Your badge name stays on this device.");
  }catch(error){
    if(error.status===401||error.status===409){
      accountNote("Your session changed. Refresh to sign in again. Any unsynced changes from this session were not saved.");
      discardSignedInSession();
    }else accountNote("Couldn’t sync yet. Keep this tab open and use Retry sync.");
  }finally{
    accountSync=false;updateAccountControls();
    if(success&&queue.size) scheduleSync();
  }
}
function scheduleSync(){clearTimeout(syncTimer); syncTimer=setTimeout(flushProgress,250);}
function writeProgress(complete=false){
  progress=recordProgress(progress,current.id,complete);
  if(account){queueEvent(current.id,complete);scheduleSync();}
  else persistent=saveProgress(storage,progress);
  drawProgress();
}
async function setupAccount(){
  let notice=new URL(window.location.href).searchParams.get("signin");
  try{
    const data=await accountRequest("/v1/session");
    emailEnabled=data.providers.includes("email");
    const social=data.providers.filter(id=>id!=="email");
    if(page==="account")for(const id of ["google","github"])by(id+"-login").hidden=!social.includes(id);
    if(data.account){
      account=data.account;
      progress=cleanProgress(data.progress);
      if(page==="account")accountNote("Account progress loaded. Import guest progress if you want to keep it.");
    }else{
      if(account){account=null;progress=guestProgress();}
      if(page==="account")accountNote({retry:"Sign-in could not be completed. Try again.",cancelled:"Sign-in canceled.",unavailable:"That sign-in provider is not available yet."}[notice]||
      (social.length===2||emailEnabled?"No account needed to try a lab.":social.includes("github")?"GitHub sign-in is available. Google sign-in isn’t set up yet.":social.includes("google")?"Google sign-in is available. GitHub sign-in isn’t set up yet.":"Account sign-in isn’t configured yet."));
    }
  }catch{accountNote("Sign-in is temporarily unavailable. Guest labs still work.");}
  finally{
    accountLoading=false;
    if(page==="workbench")renderButtons();
    updateAccountControls();
  }
}
async function accountAction(path,method,okMessage,done){
  if(!account||accountBusy||accountSync)return;
  accountBusy=true;updateAccountControls();
  try{const data=await accountRequest(path,method,account.id);done(data);accountNote(okMessage);}
  catch(error){if(error.status===401||error.status===409)discardSignedInSession();accountNote("This action could not be completed. Refresh and try again.");}
  finally{accountBusy=false;updateAccountControls();}
}
async function requestEmailLink(event,mode){
  event.preventDefault();
  if(!emailEnabled||account)return;
  const form=event.currentTarget, submit=form.querySelector('button[type="submit"]');
  const message=by("email-status");
  submit.disabled=true;
  message.textContent="Requesting a sign-in link…";
  try{
    const payload=mode==="signup"?{mode,identifier:by("signup-email").value,username:by("signup-username").value}
      :{mode,identifier:by("email-identifier").value};
    await accountRequest("/v1/email/start","POST",null,payload);
    message.textContent="If we can send a link, it will arrive by email. Open it in this same browser. Check Spam if needed.";
  }catch(error){
    message.textContent=error.status===400?"Check the email or username and try again.":error.status===409?"You’re already signed in.":"Email sign-in is unavailable right now.";
  }finally{submit.disabled=false;}
}
on("email-signin","submit",event=>requestEmailLink(event,"signin"));
on("email-signup","submit",event=>requestEmailLink(event,"signup"));
on("consume-email","click",async()=>{
  if(!pendingEmailToken||account)return;
  const button=by("consume-email"), message=by("email-verify-status");
  button.disabled=true;message.textContent="Verifying your link…";
  try{
    await accountRequest("/v1/email/consume","POST",null,{token:pendingEmailToken});
    pendingEmailToken=null;
    by("email-verify").hidden=true;
    await setupAccount();
  }catch(error){
    message.textContent=error.status===409?"The email or username is already in use, or you’re signed in. Return to Account to request a new link."
      :error.status===400?"This link expired, was used, or came from another browser. Request a new link here."
      :"Email sign-in is temporarily unavailable.";
    button.disabled=false;
  }
});
on("import-progress","click",()=>{
  if(!account||!window.confirm("Copy this browser’s guest progress into the signed-in account?"))return;
  for(const row of attempts(guestProgress())){queueEvent(row.id,row.complete);progress=recordProgress(progress,row.id,row.complete);}
  flushProgress();
});
on("retry-sync","click",flushProgress);
on("sign-out","click",()=>{
  if(queue.size&&!window.confirm("Sign out without saving pending changes?"))return;
  accountAction("/v1/logout","POST","Signed out. Guest progress is separate.",discardSignedInSession);
});
on("delete-account","click",()=>{
  if(!window.confirm("Permanently delete your ServerLab account and synced progress? Your Google or GitHub account will not be affected."))return;
  accountAction("/v1/account","DELETE","ServerLab account deleted.",discardSignedInSession);
});
window.addEventListener("online",()=>{if(queue.size)flushProgress();});

function renderButtons() {
  by("boot").disabled=active||accountLoading;
  by("reset").disabled=!active;
  by("grade").disabled=!ready||verifyTimer!==undefined;
}
function briefing(){
  document.title=current.title+" | ServerLab";
  by("lab-code").textContent=current.code+" / "+trackName[current.track];
  by("lab-title").textContent=current.title;
  by("lab-description").textContent=current.description;
  by("lab-steps").replaceChildren(...current.steps.map(step=>el("li","",step)));
  by("hint-one").textContent=current.hints[0]; by("hint-two").textContent=current.hints[1];
  by("detail-one").open=false; by("detail-two").open=false;
  status("Ready to boot");
  by("reward-jump").hidden=true;
  note("A desktop browser works best. The first boot downloads the Linux image.");
}
async function close(){
  ++generation;
  clearTimeout(timeout);
  unwire?.();
  const old=vm; vm=undefined; ready=false; active=false; serialLine="";
  finishVerification();
  if(old) await old.destroy();
}
function finishVerification(){
  clearTimeout(verifyTimer);
  verifyTimer=undefined;
  renderButtons();
}
function celebrateRepair(earned){
  const dialog=by("repair-completion");
  const copy=completedRepairCopy(current.title,earned,current.track);
  by("repair-celebration-summary").textContent=copy.summary;
  by("repair-badge-state").textContent=copy.badge;
  by("repair-badge-detail").textContent=copy.detail;
  by("repair-badge-link").href=badgeUrl(current.id);
  by("repair-sync-status").textContent=account&&queue.size?"Saving your account progress…":"";
  if(typeof dialog.showModal==="function"&&!dialog.open)dialog.showModal();
}
on("dismiss-celebration","click",()=>by("repair-completion").close());
on("repair-completion","close",()=>by("grade").focus({preventScroll:true}));
function serial(character){
  xterm.write(character);
  if(character==="\r")return;
  if(character!=="\n"){serialLine=(serialLine+character).slice(-140);return;}
  if(verifyTimer!==undefined&&serialLine.trim()==="REPAIR VERIFIED"){
    finishVerification();
    const newlyEarned=!progress.records[current.id]?.completedAt;
    writeProgress(true);
    status("Repair verified");
    by("reward-jump").hidden=false;
    by("reward-jump").href=badgeUrl(current.id);
    by("reward-jump").textContent=newlyEarned?"Badge unlocked · view badges ↗":"View your badge ↗";
    const result=current.track==="git"?"Merge verified.":"HTTP 200 received.";
    note(result+(newlyEarned?" Your badge is ready to download.":" Your badge is already saved."));
    celebrateRepair(newlyEarned);
  }else if(verifyTimer!==undefined&&serialLine.trim()==="NOT RECOVERED"){
    finishVerification();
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
    const programs=Object.fromEntries(await Promise.all(guestFiles(current.id).map(async name=>{
      const r=await fetch(dir+name+"?v=git-1"); if(!r.ok) throw new Error();
      return [name,new Uint8Array(await r.arrayBuffer())];
    })));
    if(key!==generation)return;
    vm=new globalThis.V86(emulatorOptions(dir));
    status("Booting Linux");
    unwire=wireBoot(vm,programs,serial,event=>{
      if(key!==generation)return;
      if(event==="ready"){
        clearTimeout(timeout); ready=true; renderButtons(); writeProgress();
        status("Linux running"); note(current.track==="git"?"Run git status to inspect the interrupted merge.":"Run ./labctl probe to reproduce the incident, then check the logs."); xterm.focus();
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
on("boot","click",boot);
on("reset","click",async()=>{
  if(!window.confirm("Reset the Linux guest? Your saved progress will be kept."))return;
  await close(); await boot();
});
on("grade","click",()=>{
  if(!ready||verifyTimer!==undefined)return;
  verifyTimer=setTimeout(()=>{
    finishVerification();
    note("No result from the guest. Return to the shell prompt, then choose Verify repair again.");
  },12000);
  renderButtons();
  note(current.track==="git"?"Checking the merge commit in the Linux guest…":"Checking the actual HTTP response from the Linux guest…");
  vm?.serial0_send(repairCheckCommand(current.id)); xterm?.focus();
});
on("clear-progress","click",()=>{
  if(account){
    if(!window.confirm("Clear synced account progress and badges on all devices?"))return;
    accountAction("/v1/progress","DELETE","Account progress cleared.",()=>{
      clearTimeout(syncTimer);queue.clear();progress=cleanProgress(null);
    });
  }else{
    if(!window.confirm("Clear completed and attempted incidents saved on this device?"))return;
    progress=cleanProgress(null);persistent=saveProgress(storage,progress);drawProgress();
  }
});
on("search-incidents","input",drawCatalog);
on("track-filter","change",drawCatalog);
on("status-filter","change",drawCatalog);
on("clear-filters","click",()=>{
  by("search-incidents").value=""; by("track-filter").value="all"; by("status-filter").value="all"; drawCatalog();
});
const badgeNameInput=by("badge-name"), badgeNameError=by("badge-name-error");
const updateBadgeNamePreview=()=>{
  const name=badgeName(badgeNameInput.value), preview=by("badge-name-preview");
  preview.textContent=name||"Your name here";
  preview.parentElement.classList.toggle("has-name",Boolean(name));
  if(name){
    badgeNameInput.removeAttribute("aria-invalid");
    badgeNameError.hidden=true;
    badgeNameError.textContent="";
  }
};
if(badgeNameInput){
  on("badge-name","input",updateBadgeNamePreview);
  window.addEventListener("pageshow",updateBadgeNamePreview);
  updateBadgeNamePreview();
}
if(page==="leaderboard"){
  on("refresh-board","click",loadBoard);
  loadBoard();
}
if(page==="workbench"){
  briefing();renderButtons();
  window.addEventListener("pagehide",()=>{
    if(!active)return;
    if(by("repair-completion").open)by("repair-completion").close();
    void close().catch(()=>{});
    briefing();xterm?.reset();xterm?.writeln("Boot this incident’s fresh Linux guest to begin.");
  });
}
if(accountLoading&&!redirectTo)setupAccount();
drawProgress();

// A real page navigation can happen immediately after verifying a repair.
// Save account progress before leaving; guest progress is already in this browser.
let leaving=false;
document.addEventListener("click",async event=>{
  const anchor=event.target instanceof Element?event.target.closest("a[href]"):null;
  if(!anchor||!account||!queue.size||anchor.target||anchor.origin!==location.origin||
      anchor.pathname===location.pathname||event.button!==0||event.metaKey||event.ctrlKey||
      event.shiftKey||event.altKey||event.defaultPrevented)return;
  event.preventDefault();
  if(leaving)return;
  leaving=true;
  try{
    await flushProgress();
    if(!queue.size)location.assign(anchor.href);
    else accountNote("Progress hasn’t synced. Retry before leaving this page.");
  }finally{leaving=false;}
});
window.addEventListener("pageshow",event=>{
  if(!event.persisted||page==="feedback"||queue.size)return;
  if(!account)progress=guestProgress();
  drawProgress();setupAccount();
});
window.addEventListener("beforeunload",event=>{
  if(!account||!queue.size)return;
  event.preventDefault();
  event.returnValue="";
});
