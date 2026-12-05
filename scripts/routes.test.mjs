import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {badgeElementId,badgeUrl,completedRepairCopy,launchUrl,legacyDestination} from "../site/routes.mjs";
const page=file=>readFileSync(new URL("../site/"+file,import.meta.url),"utf8");
const origin="https://lab.terrich.dev";
test("legacy public bookmarks and OAuth/mail links forward to standalone pages",()=>{
  for(const route of ["incidents","roadmap","badges","leaderboard","feedback","account"]){
    assert.equal(legacyDestination(origin+"/#"+route),origin+"/"+route+".html");
  }
  assert.equal(legacyDestination(origin+"/#workbench"),origin+"/lab.html");
  assert.equal(legacyDestination(origin+"/?signin=cancelled#account"),origin+"/account.html?signin=cancelled");
  const token="A".repeat(43);
  assert.equal(legacyDestination(origin+"/#email="+token),origin+"/account.html#email="+token);
  assert.equal(legacyDestination(origin+"/index.html#badges"),origin+"/badges.html");
  assert.equal(legacyDestination(origin+"/account.html#email="+token),null);
  assert.equal(legacyDestination(origin+"/#https://untrusted.test"),null);
  assert.equal(legacyDestination(origin+"/#dashboard"),null);
  assert.equal(launchUrl("disk-full"),"./lab.html?incident=disk-full");
});
test("each page serves real, distinct HTML and only the workbench loads Linux",()=>{
  const sections={"index.html":"dashboard","incidents.html":"incidents","roadmap.html":"roadmap","lab.html":"workbench",
    "badges.html":"badges","leaderboard.html":"leaderboard","feedback.html":"feedback","account.html":"account"};
  for(const [file,expected] of Object.entries(sections)){
    const html=page(file);
    for(const id of Object.values(sections))assert.equal(html.includes('<section id="'+id+'"'),id===expected,file+" has "+id);
    assert.equal(html.includes('assets/libv86.js'),expected==="workbench");
    assert.equal([...html.matchAll(/<h1(?:\s|>)/g)].length,1,file);
    assert.match(html,/aria-current="(?:page|location)"/);
    for(const target of Object.keys(sections).filter(x=>x!=="index.html"&&x!=="lab.html"))assert.ok(html.includes('href="./'+target+'"'),file+" missing nav "+target);
  }
  assert.match(page("index.html"),/id="next-incident"/);
  assert.match(page("lab.html"),/id="reward-jump" href="\.\/badges\.html"/);
  assert.match(page("privacy.html"),/href="\.\/account\.html"/);
});

test("verified incidents point directly to their own badge and distinguish replay",()=>{
  assert.equal(badgeElementId("wrong-upstream"),"badge-wrong-upstream");
  assert.equal(badgeUrl("inventory-down"),"./badges.html?incident=inventory-down#badge-inventory-down");
  assert.equal(completedRepairCopy("The Midnight 502",true).badge,"Badge unlocked");
  assert.equal(completedRepairCopy("The Midnight 502",false).badge,"Badge already earned");
  assert.match(page("lab.html"),/<dialog id="repair-completion"[^>]+aria-labelledby="repair-celebration-title"/);
  assert.match(page("lab.html"),/id="repair-badge-link"/);
});

test("only the workbench includes the fitted terminal and its full-screen control",()=>{
  assert.match(page("lab.html"),/assets\/addon-fit\.js/);
  assert.match(page("lab.html"),/id="terminal-expand"[^>]*aria-pressed="false"[^>]*>Full screen/);
  assert.match(page("lab.html"),/class="terminal-frame"><div id="terminal"><\/div>/);
  assert.doesNotMatch(page("index.html"),/addon-fit\.js|terminal-expand/);
});
