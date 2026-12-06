import {attachLessonVideo} from "./lesson-video.mjs?v=learn-3";
import {available} from "./catalog.mjs?v=git-1";
import {launchUrl} from "./routes.mjs?v=git-1";
import {getLesson,lessonHref,quickHint} from "./lesson-help.mjs?v=learn-3";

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
let lesson;
const panelTitle=by("help-title"), guideLink=by("help-guide");
const helpToggle=by("help-toggle");
const mode=by("help-mode"), answer=by("help-answer");
const quick=by("help-quick");

function drawHint(index){
  const hint=quickHint(lesson,index);if(!hint)return;
  answer.replaceChildren(make("strong",hint.title),make("p",hint.text),make("code",hint.example));
}
function useLesson(next){
  lesson=next;
  panelTitle.textContent="Help: "+lesson.title;
  guideLink.href=lessonHref(lesson.id);
  guideLink.hidden=Boolean(ui);
  mode.textContent="Pick a topic for a hint that matches this lesson.";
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
function renderLibrary(lessons,first){
  const nav=by("learn-tracks"), list=by("learn-incidents"), detail=by("lesson-detail");
  const video=by("lesson-video"), caption=by("lesson-captions");
  const media=by("lesson-media"), empty=by("learn-no-labs");
  const showVideo=attachLessonVideo({video,caption,play:by("lesson-play"),alternate:by("lesson-format"),direct:by("lesson-direct"),status:by("lesson-video-status")});
  function showCommands(reference){
    by("lesson-commands").hidden=!reference;
    by("command-note").textContent=reference?.note||"";
    by("command-groups").replaceChildren(...(reference?.groups||[]).map(group=>{
      const section=make("section",undefined,"command-group");
      const items=make("dl");
      for(const [example,purpose] of group.items){
        const row=make("div",undefined,"command-row");
        const term=make("dt");term.append(make("code",example));
        row.append(term,make("dd",purpose));items.append(row);
      }
      section.append(make("h4",group.title),items);return section;
    }));
  }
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
    showVideo(l);showCommands(l.commands);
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
  const response=await fetch("./lessons/library.json?v=learn-3");
  if(!response.ok)throw new Error("Guide data unavailable");
  const lessons=await response.json();
  const first=getLesson(lessons,ui?params.get("topic"):available.find(item=>item.id===params.get("incident"))?.id||available[0].id);
  if(ui)renderLibrary(lessons,first);else useLesson(first);
  helpToggle.disabled=false;
}catch{
  helpToggle.disabled=true;
  if(ui) by("lesson-summary").textContent="The lesson couldn’t load. Refresh to try again.";
  else helpToggle.textContent="Hints unavailable";
}
