import test from "node:test";
import assert from "node:assert/strict";
import {attachLessonVideo} from "../site/lesson-video.mjs";
function player({mp4=true,fail=false}={}){
  const video=Object.assign(new EventTarget(),{
    paused:true,error:null, setAttribute(){},
    canPlayType(type){return !mp4&&type.startsWith("video/mp4")?"":"probably";},
    pause(){this.paused=true;this.dispatchEvent(new Event("pause"));},
    async play(){
      if(fail&&this.src.endsWith(".mp4"))throw new Error("Decoder failed");
      this.paused=false;this.dispatchEvent(new Event("playing"));
    },
  });
  const view={video,caption:{},play:new EventTarget(),alternate:new EventTarget(),direct:{},status:{}};
  const setLesson=attachLessonVideo(view);
  setLesson({id:"networking",title:"Find the failing hop"});
  return {view,setLesson};
}
test("playback failure keeps the alternate source and a direct link usable",async()=>{
  const {view:v}=player({fail:true});
  assert.match(v.video.src,/networking\.mp4$/);
  v.play.dispatchEvent(new Event("click"));
  await Promise.resolve();
  assert.match(v.status.textContent,/other format/);
  v.alternate.dispatchEvent(new Event("click"));
  assert.match(v.video.src,/networking\.webm$/);
  assert.match(v.direct.href,/networking\.webm$/);
  assert.match(v.caption.src,/networking\.vtt$/);
  assert.equal(v.play.textContent,"Pause video");
  assert.equal(v.status.textContent,"");
  v.play.dispatchEvent(new Event("click"));
  assert.equal(v.play.textContent,"Play video");
});
test("default selection respects supported formats and resets on a new lesson",()=>{
  const {view:v,setLesson}=player({mp4:false});
  assert.match(v.video.src,/networking\.webm$/);
  setLesson({id:"git",title:"Read history"});
  assert.match(v.video.src,/git\.webm$/);
  assert.match(v.caption.src,/git\.vtt$/);
});
