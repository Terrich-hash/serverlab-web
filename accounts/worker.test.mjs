import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {createHash} from "node:crypto";
import {test} from "node:test";
import assert from "node:assert/strict";
import worker,{handle} from "./worker.mjs";

const site="https://lab.terrich.dev", api="https://accounts.terrich.dev";
function sandbox({emailMigration=true}={}){
  const raw=new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  raw.exec(readFileSync(new URL("./migrations/0001_accounts.sql",import.meta.url),"utf8"));
  if(emailMigration)raw.exec(readFileSync(new URL("./migrations/0002_email_accounts.sql",import.meta.url),"utf8"));
  if(emailMigration)raw.exec(readFileSync(new URL("./migrations/0003_email_delivery_health.sql",import.meta.url),"utf8"));
  const DB={prepare(sql){return{bind(...args){
    const s=raw.prepare(sql);
    return {first:async()=>s.get(...args)??null,all:async()=>({results:s.all(...args)}),run:async()=>s.run(...args)};
  }}},async batch(statements){
    raw.exec("BEGIN");
    try{const out=[];for(const statement of statements)out.push(await statement.run());raw.exec("COMMIT");return out;}
    catch(e){raw.exec("ROLLBACK");throw e;}
  }};
  const env={DB,SITE_ORIGIN:site,AUTH_ORIGIN:api,GOOGLE_CLIENT_ID:"google-test",
    GOOGLE_CLIENT_SECRET:"google-placeholder",GITHUB_CLIENT_ID:"github-test",GITHUB_CLIENT_SECRET:"github-placeholder"};
  return {raw,env};
}
const digest=s=>createHash("sha256").update(s).digest("base64url");
const request=(path,{method="GET",cookie,id,body,origin=site}={})=>{
  const headers=new Headers({"Origin":origin});
  if(cookie)headers.set("Cookie",cookie);
  if(id)headers.set("X-ServerLab-Account",id);
  if(body!==undefined)headers.set("Content-Type","application/json");
  return new Request(api+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
};
function portal(key,id,setChallenge){
  const token=key==="google"?"https://oauth2.googleapis.com/token":"https://github.com/login/oauth/access_token";
  const user=key==="google"?"https://openidconnect.googleapis.com/v1/userinfo":"https://api.github.com/user";
  return async (u,init)=>{
    if(u===token){
      assert.equal(init.redirect,"error");
      assert.equal(digest(init.body.get("code_verifier")),setChallenge);
      assert.equal(init.body.get("redirect_uri"),api+"/oauth/"+key+"/callback");
      return Response.json({access_token:"unused-after-lookup"});
    }
    assert.equal(u,user);
    assert.equal(init.headers.Authorization,"Bearer unused-after-lookup");
    return Response.json(key==="google"?{sub:id,name:"Learner",email:"never-stored@example.test"}:{id,name:"Learner",login:"learner"});
  };
}
const activeCookie=r=>r.headers.getSetCookie().find(c=>c.startsWith("__Host-serverlab-session=")).split(";")[0];
async function start(env,key){
  const r=await handle(request("/oauth/"+key+"/start"),env);
  assert.equal(r.status,303);
  const target=new URL(r.headers.get("location"));
  assert.equal(target.searchParams.get("code_challenge_method"),"S256");
  const state=target.searchParams.get("state"), challenge=target.searchParams.get("code_challenge");
  const login=r.headers.getSetCookie()[0];
  assert.match(login,/; Path=\/; Secure; HttpOnly; SameSite=Lax/);
  return {target,challenge,state,browser:login.split(";")[0]};
}
async function signIn(env,key,id){
  const {challenge,state,browser}=await start(env,key);
  const callback="/oauth/"+key+"/callback?state="+state+"&code=mock-code";
  const r=await handle(request(callback,{cookie:browser}),env,portal(key,id,challenge));
  assert.equal(r.headers.get("location"),site+"/#account");
  const cookie=activeCookie(r);
  return {cookie,...await (await handle(request("/v1/session",{cookie}),env)).json()};
}
const update=(env,who,events,overrideId=who.account.id)=>handle(request("/v1/progress",{method:"POST",cookie:who.cookie,id:overrideId,body:{events}}),env);

test("both OAuth providers use PKCE; callbacks are browser-bound and single-use",async()=>{
  const {env,raw}=sandbox();
  const {target,challenge,state,browser}=await start(env,"google");
  assert.equal(target.searchParams.get("scope"),"openid profile");
  assert.notEqual(raw.prepare("SELECT state_hash FROM oauth_flows").get().state_hash,state);
  const url="/oauth/google/callback?state="+state+"&code=ok";
  const never=async()=>assert.fail("The callback must not reach the provider");
  assert.match((await handle(request(url),env,never)).headers.get("location"),/signin=retry/);
  const good=await handle(request(url,{cookie:browser}),env,portal("google","1111",challenge));
  assert.equal(good.headers.get("location"),site+"/#account");
  assert.match((await handle(request(url,{cookie:browser}),env,never)).headers.get("location"),/signin=retry/);
  assert.ok((await signIn(env,"github",1111)).account);
  const cols=raw.prepare("SELECT * FROM accounts").all();
  assert.equal(cols.length,2);assert.doesNotMatch(JSON.stringify(cols),/never-stored|unused-after-lookup/);
  assert.doesNotMatch(JSON.stringify(raw.prepare("SELECT * FROM sessions").all()),new RegExp(activeCookie(good).split("=")[1]));
});
test("private sessions enforce CORS, account ownership, idempotency and cascade deletion",async()=>{
  const {env,raw}=sandbox();
  const guest=await worker.fetch(request("/v1/session"),env,{});
  assert.deepEqual((await guest.json()).account,null);
  assert.equal((await handle(request("/v1/session",{origin:"https://other.terrich.dev"}),env)).status,403);
  const a=await signIn(env,"google","101");
  const b=await signIn(env,"github",101);
  assert.equal((await update(env,a,[{id:"wrong-upstream",complete:true}],b.account.id)).status,409);
  assert.equal((await update(env,a,[{id:"fake-incident",complete:true}])).status,400);
  assert.equal((await update(env,a,[{id:"wrong-upstream",complete:true}])).status,200);
  const replay=await (await update(env,a,[{id:"wrong-upstream",complete:false}])).json();
  assert.ok(replay.progress.records["wrong-upstream"].completedAt);
  const fourth=await update(env,a,[{id:"stock-permissions",complete:true},{id:"merge-conflict",complete:true}]);
  assert.equal(fourth.status,200);
  assert.ok((await fourth.json()).progress.records["stock-permissions"].completedAt);
  const a2=await signIn(env,"google","101");
  assert.ok(a2.progress.records["wrong-upstream"].completedAt);
  assert.ok(a2.progress.records["stock-permissions"].completedAt);
  assert.ok(a2.progress.records["merge-conflict"].completedAt);
  assert.equal((await update(env,a,[{id:"safe-revert",complete:true}])).status,400);
  const b2=await signIn(env,"github",101);
  assert.deepEqual(b2.progress.records,{});
  assert.equal((await handle(request("/v1/logout",{method:"POST",cookie:b2.cookie,id:b2.account.id}),env)).status,200);
  assert.equal((await update(env,b2,[{id:"wrong-upstream",complete:true}])).status,401);
  assert.equal((await handle(request("/v1/account",{method:"DELETE",cookie:a.cookie,id:a.account.id}),env)).status,200);
  assert.equal((await update(env,a2,[{id:"wrong-upstream",complete:true}])).status,401);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM progress").get().n,0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM accounts").get().n,1);
});
test("expired sign-in flows and sessions cannot be used and are purged",async()=>{
  const {raw,env}=sandbox(); const stale=await start(env,"google"); const current=await signIn(env,"google","101");
  raw.exec("UPDATE oauth_flows SET expires_at=0; UPDATE sessions SET expires_at=0");
  const cb="/oauth/google/callback?state="+stale.state+"&code=ok";
  assert.match((await handle(request(cb,{cookie:stale.browser}),env,()=>assert.fail())).headers.get("location"),/signin=retry/);
  assert.equal((await update(env,current,[{id:"wrong-upstream",complete:true}])).status,401);
  await worker.scheduled({},env);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM oauth_flows").get().n,0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM sessions").get().n,0);
});

function emailSandbox(options){
  const {env,raw}=sandbox(options);
  Object.assign(env,{RESEND_API_KEY:"test-no-network",EMAIL_FROM:"ServerLab <signin@mail.accounts.example.test>",EMAIL_RATE_KEY:"abcdefghijklmnopqrstuvwxyz0123456789"});
  const delivered=[];
  const upstream=async(url,opts)=>{
    assert.equal(url,"https://api.resend.com/emails");
    const body=JSON.parse(opts.body);
    const link=new URL(body.text.match(/https:[^\s]+/)[0]);
    assert.equal(link.origin,site);
    assert.equal(link.search,"");
    const token=link.hash.split("=")[1];
    assert.ok(raw.prepare("SELECT 1 AS good FROM email_flows WHERE token_hash=?").get(digest(token)).good);
    delivered.push({to:body.to[0],token});
    return Response.json({id:"mock-mail"});
  };
  const startEmail=(body,cookie)=>handle(request("/v1/email/start",{method:"POST",cookie,body}),env,upstream);
  const finishEmail=(token,cookie)=>handle(request("/v1/email/consume",{method:"POST",cookie,body:{token}}),env);
  return {env,raw,delivered,startEmail,finishEmail};
}
const emailBrowser=r=>r.headers.getSetCookie().find(c=>c.startsWith("__Host-serverlab-email=")).split(";")[0];

test("email signup proves inbox ownership; sign-in by either verified email or username uses the same account",async()=>{
  const {env,raw,delivered,startEmail,finishEmail}=emailSandbox();
  const miss=await startEmail({mode:"signin",identifier:"not-known"});
  assert.equal(miss.status,202);assert.deepEqual(await miss.json(),{ok:true});assert.equal(delivered.length,0);
  const pending=await startEmail({mode:"signup",identifier:"Learner@Example.test",username:"Test_User"});
  assert.equal(pending.status,202);assert.equal(delivered[0].to,"learner@example.test");
  assert.equal(raw.prepare("SELECT result_kind FROM email_delivery_health").get().result_kind,"accepted");
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM accounts").get().n,0);
  const cohort=emailBrowser(pending), token=delivered[0].token;
  assert.equal((await finishEmail(token,emailBrowser(miss))).status,400);
  const signup=await finishEmail(token,cohort);
  assert.equal(signup.status,200);
  assert.equal((await finishEmail(token,cohort)).status,400);
  const first=await (await handle(request("/v1/session",{cookie:activeCookie(signup)}),env)).json();
  assert.equal(first.account.name,"test_user");
  assert.equal(first.account.provider,"email");
  assert.equal(first.providers.includes("email"),true);
  assert.doesNotMatch(JSON.stringify(first),/learner@example/);
  assert.equal((await update(env,{...first,cookie:activeCookie(signup)},[{id:"wrong-upstream",complete:true}])).status,200);
  raw.exec("DELETE FROM email_buckets");
  const again=await startEmail({mode:"signin",identifier:"TEST_USER"});
  const login=await finishEmail(delivered[1].token,emailBrowser(again));
  const synced=await (await handle(request("/v1/session",{cookie:activeCookie(login)}),env)).json();
  assert.equal(synced.account.id,first.account.id);
  assert.ok(synced.progress.records["wrong-upstream"].completedAt);
  raw.exec("DELETE FROM email_buckets");
  const emailAgain=await startEmail({mode:"signin",identifier:"Learner@Example.test"});
  const byAddress=await finishEmail(delivered[2].token,emailBrowser(emailAgain));
  assert.equal(byAddress.status,200);
  assert.equal((await handle(request("/v1/account",{method:"DELETE",cookie:activeCookie(byAddress),id:first.account.id}),env)).status,200);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM email_identities").get().n,0);
});
test("email requests limit sends and expire without leaking registration information",async()=>{
  const {env,raw,delivered,startEmail,finishEmail}=emailSandbox();
  const data={mode:"signup",identifier:"test@example.test",username:"test"};
  const one=await startEmail(data);const another=await startEmail(data,emailBrowser(one));
  assert.equal(one.status,another.status);assert.equal(delivered.length,1);
  raw.exec("UPDATE email_flows SET expires_at=0; UPDATE email_buckets SET expires_at=0");
  assert.equal((await finishEmail(delivered[0].token,emailBrowser(another))).status,400);
  await worker.scheduled({},env);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM email_flows").get().n,0);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM email_buckets").get().n,0);
});
test("email migration preserves existing OAuth session and completed repairs",async()=>{
  const {env,raw}=sandbox({emailMigration:false});
  const a=await signIn(env,"github",1234);
  assert.equal((await update(env,a,[{id:"wrong-upstream",complete:true}])).status,200);
  raw.exec("BEGIN;"+readFileSync(new URL("./migrations/0002_email_accounts.sql",import.meta.url),"utf8")+"COMMIT;");
  assert.deepEqual(raw.prepare("PRAGMA foreign_key_check").all(),[]);
  const after=await (await handle(request("/v1/session",{cookie:a.cookie}),env)).json();
  assert.equal(after.account.id,a.account.id);
  assert.ok(after.progress.records["wrong-upstream"].completedAt);
});
