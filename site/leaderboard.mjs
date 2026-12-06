import {available} from "./catalog.mjs?v=linux-4";
import {unlockedBadges} from "./rewards.mjs?v=linux-4";

export const repository="Terrich-hash/serverlab-web";
export const scoreLabels=available.map((_,index)=>"leaderboard-"+(index+1));
const marker="<!-- serverlab-score:v1 -->";
const ids=new Set(available.map(item=>item.id));
const issueOrigin=`https://github.com/${repository}`;
const validLogin=/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i;

export function submissionUrl(progress){
  const solved=unlockedBadges(progress).map(b=>b.id);
  if(!solved.length)return null;
  const url=new URL(issueOrigin+"/issues/new");
  url.searchParams.set("title","ServerLab leaderboard submission");
  const codeFence=String.fromCharCode(96,96,96);
  url.searchParams.set("body",`### Community leaderboard submission

This issue is public. I’m choosing to submit the completed ServerLab incidents below for review. Only my public GitHub handle and score will appear on the leaderboard if approved.

${marker}
${codeFence}json
${JSON.stringify({incidents:solved})}
${codeFence}

Please don’t add private information, tokens, or device logs.`);
  return url.href;
}

export function parseEntry(issue){
  if(!issue||issue.state!=="open"||issue.pull_request||typeof issue.body!=="string"||
    issue.body.length>8000||!Number.isSafeInteger(issue.number)||issue.number<=0||
    !Array.isArray(issue.labels))return null;
  const labels=issue.labels.map(label=>typeof label==="string"?label:label?.name);
  const approvals=labels.filter(label=>scoreLabels.includes(label));
  if(approvals.length!==1)return null;
  const approved=scoreLabels.indexOf(approvals[0])+1;
  const login=issue.user?.login;
  if(typeof login!=="string"||!validLogin.test(login)||issue.user?.type==="Bot")return null;
  const normalized=issue.body.replaceAll("\r\n","\n");
  const after=normalized.split(marker);
  if(after.length!==2)return null;
  const fence=String.fromCharCode(96,96,96);
  const block=after[1].trim().split("\n");
  if(block[0]!==fence+"json"||block[2]!==fence||typeof block[1]!=="string"||block[1].length>500)return null;
  let payload;try{payload=JSON.parse(block[1]);}catch{return null;}
  if(!payload||typeof payload!=="object"||Object.keys(payload).length!==1||!Array.isArray(payload.incidents)||
    !payload.incidents.length||payload.incidents.length>available.length||!payload.incidents.every(id=>ids.has(id)))return null;
  const unique=new Set(payload.incidents);
  if(unique.size!==payload.incidents.length||unique.size<approved)return null;
  return {
    login, completed:approved,
    issueNumber:issue.number, issueUrl:issueOrigin+"/issues/"+issue.number,
    profileUrl:"https://github.com/"+encodeURIComponent(login),
  };
}

export function rankEntries(issues){
  if(!Array.isArray(issues))return [];
  const byLogin=new Map();
  for(const issue of issues){
    const entry=parseEntry(issue);if(!entry)continue;
    const key=entry.login.toLowerCase(), prior=byLogin.get(key);
    if(!prior||entry.completed>prior.completed||
      (entry.completed===prior.completed&&entry.issueNumber<prior.issueNumber))byLogin.set(key,entry);
  }
  const rows=[...byLogin.values()].sort((a,b)=>b.completed-a.completed||a.login.localeCompare(b.login,"en"));
  let last=Infinity, rank=0;
  return rows.map((row,i)=>{
    if(row.completed!==last){rank=i+1;last=row.completed;}
    return {...row,rank};
  });
}

export async function fetchLeaderboard(fetcher=fetch){
  const batches=await Promise.all(scoreLabels.map(async label=>{
    const u=new URL(`https://api.github.com/repos/${repository}/issues`);
    u.search=new URLSearchParams({state:"open",labels:label,per_page:"100",sort:"updated",direction:"desc"});
    const r=await fetcher(u,{headers:{Accept:"application/vnd.github+json"},signal:AbortSignal.timeout(8500)});
    if(!r.ok)throw new Error("Leaderboard is temporarily unavailable.");
    const rows=await r.json();
    if(!Array.isArray(rows))throw new Error("Leaderboard returned an unexpected response.");
    return rows;
  }));
  const merged=new Map(batches.flat().map(issue=>[issue.number,issue]));
  return {rows:rankEntries([...merged.values()]),truncated:batches.some(batch=>batch.length>=100)};
}
