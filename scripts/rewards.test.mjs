import test from "node:test";
import assert from "node:assert/strict";
import {badgeName,captionFor,downloadBadge,drawBadge,unlockedBadges} from "../site/rewards.mjs";
import {fetchLeaderboard,parseEntry,rankEntries,submissionUrl} from "../site/leaderboard.mjs";
const now="2026-12-05T15:20:00.000Z";
const prog={records:{"wrong-upstream":{completedAt:now},"inventory-down":{startedAt:now},"disk-full":{completedAt:now}}};
const marker="<!-- serverlab-score:v1 -->", fence=String.fromCharCode(96,96,96);
function issue(login,score,incidents,number=1){
  return {
    user:{login,type:"User"}, state:"open", number, labels:[{name:"leaderboard-"+score}],
    body:marker+"\n"+fence+"json\n"+JSON.stringify({incidents})+"\n"+fence,
    html_url:"https://elsewhere.test/untrusted",
  };
}
const labs=["wrong-upstream","inventory-down","disk-full","stock-permissions","merge-conflict"];

test("only repaired incidents yield a badge with a downloadable design and caption",()=>{
  const badges=unlockedBadges(prog);
  assert.deepEqual(badges.map(b=>b.code),["LIN-001","LIN-003"]);
  assert.match(captionFor(badges[0]),/I solved “The Midnight 502”/);
  assert.equal(badgeName("  Jamie\u202e\n  "),"Jamie");
  const strings=[];
  const ctx = new Proxy({
    createLinearGradient:()=>({addColorStop() {}}),
    measureText:s=>({width:s.length*13}), fillText:s=>strings.push(s),
  },{get:(t,k)=>t[k]??(()=>{})});
  const canvas={getContext:()=>ctx};
  drawBadge(canvas,badges[0],"Jamie");
  assert.deepEqual([canvas.width,canvas.height],[1200,630]);
  assert.ok(strings.includes("Jamie"));
  assert.ok(strings.includes("The Midnight 502"));
});

test("a badge download requires a visible display name",async()=>{
  const [badge]=unlockedBadges(prog);
  for(const name of ["","   ","\u200b\u2060","\u202e"]){
    await assert.rejects(downloadBadge(badge,name,{}),/display name is required/i);
  }
  assert.equal(badgeName("  जेमी  "),"जेमी");
});

test("the fourth repair earns its own badge and can be moderated as a 4/4 score",()=>{
  const fourth={records:{...prog.records,"stock-permissions":{completedAt:now}}};
  assert.deepEqual(unlockedBadges(fourth).map(b=>b.code),["LIN-001","LIN-003","LIN-004"]);
  assert.equal(parseEntry(issue("fourth-learner",4,labs)).completed,4);
  assert.equal(parseEntry(issue("fourth-learner",4,labs.slice(0,3))),null);
});

test("the Git lab earns a badge and counts in a moderated 5/5",()=>{
  const git={records:{"merge-conflict":{completedAt:now}}};
  assert.deepEqual(unlockedBadges(git).map(b=>b.code),["GIT-001"]);
  assert.equal(parseEntry(issue("git-learner",5,labs)).completed,5);
  assert.equal(parseEntry(issue("git-learner",5,labs.slice(0,4))),null);
});

test("submission is opt-in and contains only repaired IDs",()=>{
  assert.equal(submissionUrl({records:{}}),null);
  const link=new URL(submissionUrl(prog));
  assert.equal(link.origin,"https://github.com");
  assert.equal(link.pathname,"/Terrich-hash/serverlab-web/issues/new");
  assert.match(link.searchParams.get("body"),/"incidents":\["wrong-upstream","disk-full"\]/);
  assert.doesNotMatch(link.searchParams.get("body"),/2026-12|inventory-down|name"\s*:/);
});

test("moderator labels cap public scores even if a poster edits their incident list",()=>{
  const cases=[
    issue("learner-one",1,labs,3),issue("learner-two",2,labs.slice(0,2),5),
    issue("Learner-Two",1,labs.slice(0,1),9),issue("learner-three",2,labs,10),
    {...issue("unapproved",3,labs,11),labels:[]},issue("bad-list",3,["bad","bad","bad"],12),
  ];
  assert.deepEqual(rankEntries(cases).map(x=>[x.login.toLowerCase(),x.completed,x.rank]),
    [["learner-three",2,1],["learner-two",2,1],["learner-one",1,3]]);
  const row=parseEntry(cases[0]);
  assert.equal(row.issueUrl,"https://github.com/Terrich-hash/serverlab-web/issues/3");
  assert.equal(parseEntry({...cases[0],state:"closed"}),null);
  assert.equal(parseEntry({...cases[0],labels:[{name:"leaderboard-1"},{name:"leaderboard-3"}]}),null);
});

test("public fetch queries only moderator score labels and can display an empty board",async()=>{
  const labels=[];
  const data=await fetchLeaderboard(async u=>{
    labels.push(u.searchParams.get("labels"));
    assert.equal(u.origin,"https://api.github.com");
    return {ok:true,json:async()=>[]};
  });
  assert.deepEqual(labels,["leaderboard-1","leaderboard-2","leaderboard-3","leaderboard-4","leaderboard-5"]);
  assert.deepEqual(data,{rows:[],truncated:false});
});
