import {available} from "./catalog.mjs?v=git-1";
import {launchUrl} from "./routes.mjs?v=git-1";
import {getLesson,lessonHref,quickHint,guideContext,modelAvailability} from "./lesson-help.mjs?v=learn-1";

const by=id=>document.getElementById(id);
const make=(name,text,className)=>{
  const node=document.createElement(name);
  if(text!==undefined)node.textContent=text;
  if(className)node.className=className;
  return node;
};
const link=(title,href,className)=>{
  const a=make("a",title,className);a.href=href;return a;
};
const params=new URLSearchParams(location.search);
const ui=by("learn-library");
const drawer=by("lesson-help");
let lesson, session, availability="unavailable", epoch=0, abort;
const panelTitle=by("help-title"), guideLink=by("help-guide");
const helpToggle=by("help-toggle"), typer=by("help-question"), form=by("help-form");
const mode=by("help-mode"), enable=by("help-enable"), answer=by("help-answer"), ask=by("help-ask");
const quick=by("help-quick");

function drawHint(index){
  const hint=quickHint(lesson,index);if(!hint)return;
  answer.replaceChildren(make("strong",hint.title),make("p",hint.text),make("code",hint.example));
}
function useLesson(next){
  ++epoch;abort?.abort();abort=null;
  session?.destroy?.();session=null;
  lesson=next;
  panelTitle.textContent="Help: "+lesson.title;
  guideLink.href=lessonHref(lesson.id);
  guideLink.hidden=Boolean(ui);
  typer.hidden=form.hidden=true;
  enable.hidden=availability==="unavailable";enable.disabled=false;
  enable.textContent=availability==="available"?"Enable on-device AI":"Enable AI (model download)";
  ask.disabled=false;
  typer.value="";
  mode.textContent=availability==="unavailable"
    ?"Built-in hints are ready. On-device AI isn’t available in this browser."
    :"Built-in hints are ready. Optional AI runs on your device.";
  answer.replaceChildren(make("p","Choose a hint. It won’t run anything in your terminal."));
  quick.replaceChildren(...lesson.concepts.map(([title],index)=>{
    const button=make("button",title,"secondary");button.type="button";
    button.addEventListener("click",()=>drawHint(index));return button;
  }));
}
function toggle(show){
  drawer.hidden=!show;helpToggle.setAttribute("aria-expanded",String(show));
  if(show)by("help-close").focus();else helpToggle.focus();
}
helpToggle.disabled=true;
helpToggle.addEventListener("click",()=>toggle(drawer.hidden));
by("help-close").addEventListener("click",()=>toggle(false));
drawer.addEventListener("keydown",event=>{
  if(event.key==="Escape"){event.preventDefault();toggle(false);}
});
window.addEventListener("pagehide",()=>{abort?.abort();session?.destroy?.();session=null;});
window.addEventListener("pageshow",event=>{if(event.persisted&&lesson)useLesson(lesson);});

enable.addEventListener("click",async()=>{
  if(!lesson||availability==="unavailable")return;
  const key=epoch;
  enable.disabled=true;mode.textContent="Starting the on-device model…";
  abort=new AbortController();
  try{
    const active=await globalThis.LanguageModel.create({
      initialPrompts:[{role:"system",content:guideContext(lesson)}],signal:abort.signal,
      monitor(m){m.addEventListener("downloadprogress",e=>{
        if(key===epoch)mode.textContent="Downloading the model: "+Math.round(e.loaded*100)+"%.";
      });},
    });
    if(key!==epoch){active.destroy?.();return;}
    session=active;enable.hidden=true;form.hidden=typer.hidden=false;
    mode.textContent="On-device AI is ready. Your question stays on this device. Don’t paste credentials.";
    typer.focus();
  }catch{
    if(key!==epoch)return;
    enable.disabled=false;mode.textContent="Couldn’t start on-device AI. You can still use the built-in hints.";
  }
});
form.addEventListener("submit",async event=>{
  event.preventDefault();
  const question=typer.value.trim();
  if(!session||!question||ask.disabled)return;
  const key=epoch;ask.disabled=true;
  answer.textContent="Thinking…";
  try{
    const reply=await session.prompt(question,{signal:abort.signal});
    if(key===epoch)answer.textContent=reply?.trim()||"Try one of the built-in hints or rephrase your question.";
  }catch{
    if(key===epoch)answer.textContent="The model couldn’t answer. Try a built-in hint or a shorter question.";
  }finally{if(key===epoch)ask.disabled=false;}
});

function renderLibrary(lessons,first){
  const nav=by("learn-tracks"), list=by("learn-incidents"), detail=by("lesson-detail");
  const video=by("lesson-video"), caption=by("lesson-captions");
  const media=by("lesson-media"), empty=by("learn-no-labs");
  let openLesson=first;
  function renderIndex(){
    for(const [target,subset] of [[nav,lessons.filter(x=>!x.code)],[list,lessons.filter(x=>x.code)]]){
      target.replaceChildren(...subset.map(l=>{
        const a=link(l.code?l.code+" · "+l.title:l.track,lessonHref(l.id));
        if(l.id===openLesson.id)a.setAttribute("aria-current","page");
        a.addEventListener("click",event=>{
          if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
          event.preventDefault();history.pushState(null,"",a.href);show(l,true);
        });return a;
      }));
    }
  }
  function show(l,focus=false){
    openLesson=l;renderIndex();useLesson(l);
    by("lesson-track").textContent=(l.code?l.code+" / ":"FOUNDATIONS / ")+l.track;
    by("lesson-title").textContent=l.title;
    by("lesson-summary").textContent=l.summary;
    video.poster="./lessons/media/"+l.id+".jpg";
    video.src="./lessons/media/"+l.id+".mp4";caption.src="./lessons/media/"+l.id+".vtt";
    video.setAttribute("aria-label",l.title+" lesson video");video.load();
    media.hidden=false;by("lesson-transcript").open=false;
    by("lesson-transcript-body").replaceChildren(...l.narration.map(line=>make("p",line)));
    detail.replaceChildren(...l.concepts.map(([t,d,c])=>{
      const box=make("section",undefined,"lesson-concept");
      const command=make("pre");command.append(make("code",c));
      box.append(make("h3",t),make("p",d),command);return box;
    }));
    const related=l.related.map(id=>available.find(x=>x.id===id)).filter(Boolean);
    empty.hidden=Boolean(related.length);
    by("learn-labs").replaceChildren(...related.map(item=>link(item.code+" · "+item.title,launchUrl(item.id))));
    if(focus)by("lesson-title").focus({preventScroll:true});
  }
  window.addEventListener("popstate",()=>show(getLesson(lessons,new URLSearchParams(location.search).get("topic"))));
  show(first);
}
try{
  const response=await fetch("./lessons/library.json?v=learn-1");
  if(!response.ok)throw new Error("Guide data unavailable");
  const lessons=await response.json();
  const first=getLesson(lessons,ui?params.get("topic"):available.find(item=>item.id===params.get("incident"))?.id||available[0].id);
  if(ui)renderLibrary(lessons,first);else useLesson(first);
  helpToggle.disabled=false;
  void modelAvailability(globalThis.LanguageModel).then(state=>{
    availability=state;
    if(state==="unavailable"||!lesson||session)return;
    enable.hidden=false;enable.textContent=state==="available"?"Enable on-device AI":"Enable AI (model download)";
    mode.textContent="Built-in hints are ready. Optional AI runs on your device.";
  });
}catch{
  helpToggle.disabled=true;
  if(ui) by("lesson-summary").textContent="The lesson couldn’t load. Refresh to try again.";
  else helpToggle.textContent="Help unavailable";
}
