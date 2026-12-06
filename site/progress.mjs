import {available} from "./catalog.mjs?v=linux-4";

export const storageKey = "serverlab-progress-v1";
const valid=new Set(available.map(x=>x.id));
const safeDate = value => typeof value==="string" && value.length<=32 && Number.isFinite(Date.parse(value));

export function cleanProgress(value) {
  const out={records:{},last:null};
  if (!value || typeof value!=="object") return out;
  if (valid.has(value.last)) out.last=value.last;
  for (const id of valid) {
    const row=value.records?.[id];
    if (!row || typeof row!=="object") continue;
    const rowOut={};
    if(safeDate(row.startedAt)) rowOut.startedAt=row.startedAt;
    if(safeDate(row.completedAt)) rowOut.completedAt=row.completedAt;
    if(rowOut.startedAt||rowOut.completedAt) out.records[id]=rowOut;
  }
  return out;
}
export function readProgress(storage) {
  try { return cleanProgress(JSON.parse(storage.getItem(storageKey)||"null")); }
  catch { return cleanProgress(null); }
}
export function recordProgress(before,id,complete=false,now=new Date().toISOString()) {
  const state=cleanProgress(before);
  if(!valid.has(id)||!safeDate(now)) return state;
  const row={...state.records[id]};
  if(!row.startedAt) row.startedAt=now;
  if(complete&&!row.completedAt) row.completedAt=now;
  state.records[id]=row;
  state.last=id;
  return state;
}
export function saveProgress(storage,value) {
  try { storage.setItem(storageKey,JSON.stringify(cleanProgress(value))); return true; }
  catch { return false; }
}
export function progressSummary(value) {
  const state=cleanProgress(value);
  const counts=Object.values(state.records);
  const complete=counts.filter(x=>x.completedAt).length;
  return {complete,started:counts.length,total:available.length,
    next: available.find(x=>x.id===state.last&&!state.records[x.id]?.completedAt)
      || available.find(x=>!state.records[x.id]?.completedAt)
      || available[0]};
}
