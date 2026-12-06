import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {available} from "../site/catalog.mjs";
import {getLesson,lessonHref,quickHint,guideContext,modelAvailability} from "../site/lesson-help.mjs";
const read=name=>readFileSync(new URL("../site/"+name,import.meta.url));
const lessons=JSON.parse(read("lessons/library.json"));
test("every live incident and all seven tracks have a guide, video, captions and transcript",()=>{
  assert.deepEqual(lessons.filter(l=>!l.code).map(l=>l.track),["Linux","Docker","Git","Kubernetes","Terraform","Cloud & AWS","Networking"]);
  assert.deepEqual(lessons.filter(l=>l.code).map(l=>l.id),available.map(l=>l.id));
  assert.equal(new Set(lessons.map(l=>l.id)).size,lessons.length);
  const handbook=read("handbook.html").toString();
  for(const lesson of lessons){
    assert.equal(lesson.concepts.length,3);
    assert.equal(lesson.narration.length,3);
    assert.ok(lesson.related.every(id=>available.some(l=>l.id===id)));
    assert.equal(read("lessons/media/"+lesson.id+".mp4").subarray(4,8).toString(),"ftyp");
    assert.ok(read("lessons/media/"+lesson.id+".jpg").length>1000);
    assert.match(read("lessons/media/"+lesson.id+".vtt").toString(),/^WEBVTT/);
    assert.ok(handbook.includes('id="'+lesson.id+'"'));
  }
});
test("lesson selection and hints are scoped to the current incident",()=>{
  const lesson=getLesson(lessons,"merge-conflict");
  assert.equal(lessonHref(lesson.id),"./learn.html?topic=merge-conflict");
  assert.match(quickHint(lesson,0).example,/git status/);
  assert.match(guideContext(lesson),/cannot see or control/);
  assert.equal(quickHint(lesson,5),null);
  assert.notEqual(getLesson(lessons,"not-real"),lesson);
});
test("missing or unsupported models never disable built-in hints",async()=>{
  assert.equal(await modelAvailability(undefined),"unavailable");
  assert.equal(await modelAvailability({availability:async()=>{throw Error("blocked");},create(){}}),"unavailable");
  assert.equal(await modelAvailability({availability:async()=>"downloadable",create(){}}),"downloadable");
  assert.equal(await modelAvailability({availability:async()=>"available",create(){}}),"available");
});
