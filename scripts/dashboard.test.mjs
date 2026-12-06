import test from "node:test";
import assert from "node:assert/strict";
import {catalog,available,matchIncidents} from "../site/catalog.mjs";
import {cleanProgress,readProgress,recordProgress,saveProgress,progressSummary,storageKey} from "../site/progress.mjs";
const timestamp="2026-12-05T15:20:00.000Z";

test("catalog shows all 12 entries and filters by availability, track, ID, or title",()=>{
  assert.equal(catalog.length,12);
  assert.equal(available.length,5);
  assert.deepEqual(matchIncidents({search:" lin-003 ",track:"linux",status:"live"}).map(x=>x.id),["disk-full"]);
  assert.deepEqual(matchIncidents({search:" lin-004 ",track:"linux",status:"live"}).map(x=>x.id),["stock-permissions"]);
  assert.deepEqual(matchIncidents({track:"git",status:"live"}).map(x=>x.id),["merge-conflict"]);
  assert.deepEqual(matchIncidents({track:"git",status:"planned"}).map(x=>x.id),["safe-revert"]);
  assert.equal(matchIncidents({track:"kubernetes",status:"planned"}).length,2);
  assert.equal(matchIncidents({track:"terraform",status:"live"}).length,0);
  assert.equal(matchIncidents({search:"load balancing"}).length,1);
});

test("reopening a completed incident never resets or double-counts it",()=>{
  let p=recordProgress({}, "inventory-down",false,timestamp);
  assert.equal(progressSummary(p).next.id,"inventory-down");
  p=recordProgress(p,"inventory-down",true,timestamp);
  p=recordProgress(p,"inventory-down",true,"2026-12-05T16:20:00.000Z");
  assert.equal(p.records["inventory-down"].completedAt,timestamp);
  assert.equal(progressSummary(p).complete,1);
  assert.equal(progressSummary(p).next.id,"wrong-upstream");
});

test("progress is resilient to malformed, inaccessible, and planned records",()=>{
  const m=new Map();
  const storage={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)};
  m.set(storageKey,"{bad");
  assert.equal(progressSummary(readProgress(storage)).complete,0);
  const p=recordProgress({}, "disk-full",true,timestamp);
  assert.equal(saveProgress(storage,p),true);
  assert.deepEqual(readProgress(storage),p);
  const unsafe={records:{"pod-not-ready":{completedAt:timestamp},"wrong-upstream":{completedAt:"nope"}},last:"pod-not-ready"};
  assert.deepEqual(cleanProgress(unsafe),{records:{},last:null});
  assert.equal(saveProgress({setItem(){throw new Error("blocked")}},p),false);
  assert.equal(progressSummary(readProgress(null)).started,0);
});
