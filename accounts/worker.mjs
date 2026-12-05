import {available} from "../site/catalog.mjs";

const providers=Object.freeze({
  google:{authorize:"https://accounts.google.com/o/oauth2/v2/auth",token:"https://oauth2.googleapis.com/token",
    user:"https://openidconnect.googleapis.com/v1/userinfo",scope:"openid profile"},
  github:{authorize:"https://github.com/login/oauth/authorize",token:"https://github.com/login/oauth/access_token",
    user:"https://api.github.com/user",scope:""},
});
const live=new Set(available.map(incident=>incident.id));
const emailCookie="__Host-serverlab-email";
const loginCookie="__Host-serverlab-oauth", sessionCookie="__Host-serverlab-session";
const seconds=()=>Math.floor(Date.now()/1000);
const enc=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const hash=async text=>b64(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(text))));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const isToken=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{43}$/.test(v);
const cookie=(name,value,age)=>name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
const getCookie=(req,name)=>req.headers.get("Cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="))?.slice(name.length+1);
const buildCallback=(env,key)=>env.AUTH_ORIGIN+"/oauth/"+key+"/callback";
const hasProvider=(env,k)=>Boolean(env[k.toUpperCase()+"_CLIENT_ID"]&&env[k.toUpperCase()+"_CLIENT_SECRET"]);
const headers=()=>new Headers({"Cache-Control":"no-store","Referrer-Policy":"no-referrer",
  "X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"});
const result=(body,status=200,h=headers())=>{
  h.set("Content-Type","application/json; charset=utf-8");
  return new Response(JSON.stringify(body),{status,headers:h});
};
const redirect=(url,cookies=[])=>{
  const h=headers();h.set("Location",url);
  for(const c of cookies)h.append("Set-Cookie",c);
  return new Response(null,{status:303,headers:h});
};
async function readJSON(req){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")||"")||!req.body)return null;
  const reader=req.body.getReader();let size=0; const decoder=new TextDecoder(); let raw="";
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
    if(size>2048){await reader.cancel();return null;} raw+=decoder.decode(value,{stream:true});}
  try{return JSON.parse(raw+decoder.decode());}catch{return null;}
}
async function readEvents(req){
  const rows=(await readJSON(req))?.events;
  if(!Array.isArray(rows)||!rows.length||rows.length>live.size)return null;
  const seen=new Set();
  for(const row of rows){
    if(!live.has(row?.id)||typeof row?.complete!=="boolean"||seen.has(row.id))return null;
    seen.add(row.id);
  }
  return rows;
}
async function session(req,env){
  const token=getCookie(req,sessionCookie);
  if(!isToken(token))return null;
  return env.DB.prepare("SELECT a.id,a.provider,a.display_name,s.session_hash FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.session_hash=? AND s.expires_at>?").bind(await hash(token),seconds()).first();
}
async function issueSession(env,accountID,previous=null){
  const issued=random();
  const stmts=[env.DB.prepare("INSERT INTO sessions(session_hash,account_id,expires_at) VALUES(?,?,?)")
    .bind(await hash(issued),accountID,seconds()+7*86400)];
  if(previous)stmts.push(env.DB.prepare("DELETE FROM sessions WHERE session_hash=?").bind(previous.session_hash));
  await env.DB.batch(stmts);
  return issued;
}
async function snapshot(env,account){
  const {results}=await env.DB.prepare("SELECT incident_id,started_at,completed_at FROM progress WHERE account_id=? ORDER BY touched_at DESC,incident_id ASC").bind(account).all();
  const date=x=>new Date(x*1000).toISOString();
  return {records:Object.fromEntries(results.map(r=>[r.incident_id,{startedAt:date(r.started_at),...(r.completed_at?{completedAt:date(r.completed_at)}:{})}])),last:results[0]?.incident_id??null};
}
async function exchange(req,env,key,flow,code,upstream){
  const p=providers[key], prefix=key.toUpperCase();
  const token=await upstream(p.token,{method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},
    body:new URLSearchParams({client_id:env[prefix+"_CLIENT_ID"],client_secret:env[prefix+"_CLIENT_SECRET"],code,
      code_verifier:flow.verifier,redirect_uri:buildCallback(env,key),grant_type:"authorization_code"})});
  if(!token.ok)throw Error("oauth exchange failed");
  const {access_token}=await token.json();
  if(typeof access_token!=="string"||!access_token||access_token.length>8192)throw Error("unexpected OAuth response");
  const info=await upstream(p.user,{redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{"Authorization":"Bearer "+access_token,"Accept":"application/json","User-Agent":"ServerLab"}});
  if(!info.ok)throw Error("identity lookup failed");
  const data=await info.json();
  const id=key==="google"?data.sub:(Number.isSafeInteger(data.id)&&data.id>0?String(data.id):"");
  if(typeof id!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(id))throw Error("unexpected OAuth identity");
  const raw=key==="google"?data.name:(data.name||data.login);
  const name=typeof raw==="string"?raw.replace(/[\p{Cc}\p{Cf}]/gu,"").trim().slice(0,80):"";
  const now=seconds(), previous=await session(req,env);
  await env.DB.prepare("INSERT INTO accounts (id,provider,subject,display_name,created_at) VALUES (?,?,?,?,?) ON CONFLICT(provider,subject) DO UPDATE SET display_name=excluded.display_name")
    .bind(crypto.randomUUID(),key,id,name||"ServerLab learner",now).run();
  const row=await env.DB.prepare("SELECT id FROM accounts WHERE provider=? AND subject=?").bind(key,id).first();
  return issueSession(env,row.id,previous);
}
async function auth(req,env,url,match,upstream){
  const [,key,op]=match, p=providers[key];
  if(req.method!=="GET")return result({error:"method_not_allowed"},405);
  if(!hasProvider(env,key))return redirect(env.SITE_ORIGIN+"/?signin=unavailable#account");
  if(op==="start"){
    const state=random(), verifier=random(), browser=random();
    await env.DB.prepare("INSERT INTO oauth_flows (state_hash,browser_hash,provider,verifier,expires_at) VALUES(?,?,?,?,?)")
      .bind(await hash(state),await hash(browser),key,verifier,seconds()+600).run();
    const to=new URL(p.authorize);
    to.search=new URLSearchParams({client_id:env[key.toUpperCase()+"_CLIENT_ID"],
      redirect_uri:buildCallback(env,key),response_type:"code",state,code_challenge:await hash(verifier),code_challenge_method:"S256"}).toString();
    if(p.scope)to.searchParams.set("scope",p.scope);
    return redirect(to.href,[cookie(loginCookie,browser,600)]);
  }
  const browser=getCookie(req,loginCookie), state=url.searchParams.get("state"), code=url.searchParams.get("code");
  const failed=(why,clear=false)=>redirect(env.SITE_ORIGIN+"/?signin="+why+"#account",clear?[cookie(loginCookie,"",0)]:[]);
  if(!isToken(state)||!isToken(browser))return failed("retry");
  const flow=await env.DB.prepare("DELETE FROM oauth_flows WHERE state_hash=? AND browser_hash=? AND provider=? AND expires_at>? RETURNING verifier")
    .bind(await hash(state),await hash(browser),key,seconds()).first();
  if(!flow)return failed("retry");
  if(!code||code.length>2048||url.searchParams.has("error"))return failed("cancelled",true);
  try{
    const issued=await exchange(req,env,key,flow,code,upstream);
    return redirect(env.SITE_ORIGIN+"/#account",[cookie(loginCookie,"",0),cookie(sessionCookie,issued,7*86400)]);
  }catch{return failed("retry",true);}
}
const emailReady=env=>Boolean(env.RESEND_API_KEY&&env.EMAIL_FROM&&env.EMAIL_RATE_KEY?.length>=32);
const normal=value=>typeof value==="string"?value.trim().toLowerCase():"";
const validUsername=name=>/^[a-z0-9][a-z0-9_-]{2,23}$/.test(name);
const validEmail=email=>email.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email);
const bucketKey=(env,value)=>hash(env.EMAIL_RATE_KEY+"\0"+value);
async function allowEmailBucket(env,label,value,period,max,now){
  const window=Math.floor(now/period);
  const key=await bucketKey(env,label+":"+window+":"+value);
  return Boolean(await env.DB.prepare("INSERT INTO email_buckets(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<? RETURNING count").bind(key,(window+2)*period,max).first());
}
async function sendEmailLink(env,dest,token,upstream){
  const url=new URL(env.SITE_ORIGIN);
  url.hash="email="+token;
  return upstream("https://api.resend.com/emails",{method:"POST",redirect:"manual",signal:AbortSignal.timeout(6000),
    headers:{"Authorization":"Bearer "+env.RESEND_API_KEY,"Content-Type":"application/json","User-Agent":"ServerLab/1.0"},
    body:JSON.stringify({from:env.EMAIL_FROM,to:[dest],subject:"Your ServerLab sign-in link",
      text:"Open this one-time link in the same browser you used to request it, then choose Finish signing in. It expires in 15 minutes.\n\n"+url.href+"\n\nIf you didn’t request this, ignore this email."})});
}
async function startEmail(req,env,h,upstream,ctx){
  const payload=await readJSON(req), signUp=payload?.mode==="signup";
  if(!signUp&&payload?.mode!=="signin")return result({error:"invalid_email_request"},400,h);
  const key=normal(payload.identifier), username=signUp?normal(payload.username):null;
  if(signUp?(!validEmail(key)||!validUsername(username)):(!validEmail(key)&&!validUsername(key)))
    return result({error:"invalid_email_request"},400,h);
  const now=seconds(), browser=random();
  const prior=getCookie(req,emailCookie);
  h.append("Set-Cookie",cookie(emailCookie,isToken(prior)?prior:browser,900));
  const browserToken=isToken(prior)?prior:browser;
  // Uniform responses do not reveal whether an email or username exists.
  const accepted=()=>result({ok:true},202,h);
  const ip=req.headers.get("CF-Connecting-IP")||"missing-ip";
  if(!await allowEmailBucket(env,"ip",ip,900,6,now))return accepted();
  const record=await env.DB.prepare("SELECT account_id,email FROM email_identities WHERE "+(key.includes("@")?"email":"username")+"=?").bind(key).first();
  if(signUp?Boolean(record):!record)return accepted();
  const email=signUp?key:record.email;
  if(!await allowEmailBucket(env,"dest",email,300,1,now))return accepted();
  if(!await allowEmailBucket(env,"daily-limit","all",86400,80,now))return accepted();
  const token=random(), tokenHash=await hash(token);
  await env.DB.prepare("INSERT INTO email_flows(token_hash,browser_hash,email,username,account_id,expires_at) VALUES (?,?,?,?,?,?)")
    .bind(tokenHash,await hash(browserToken),email,username,signUp?null:record.account_id,now+900).run();
  const deliver=(async()=>{
    let status=0, kind="network_error";
    try{
      const response=await sendEmailLink(env,email,token,upstream);status=response.status;
      kind=response.ok?"accepted":"provider_rejected";
      if(!response.ok){
        const info=await response.json().catch(()=>null);
        if(["invalid_api_key","missing_api_key","restricted_api_key","validation_error","not_found",
          "rate_limit_exceeded","daily_quota_exceeded","monthly_quota_exceeded","application_error",
          "invalid_from_address","invalid_parameter","invalid_access","security_error"].includes(info?.name))kind=info.name;
      }
    }catch(error){
      const detail=String(error?.message||"");
      if(error?.name==="TimeoutError"||error?.name==="AbortError")kind="timeout";
      else if(/illegal invocation|incompatible receiver/i.test(detail))kind="fetch_binding_error";
      else if(/certificate|TLS|SSL/i.test(detail))kind="tls_error";
      else if(/DNS|resolve/i.test(detail))kind="dns_error";
      else if(/denied|blocked|restricted|disallowed|not allowed/i.test(detail))kind="egress_denied";
      else if(/connection|network|fetch failed|fetch error/i.test(detail))kind="connection_error";
      else if(/header|invalid url/i.test(detail))kind="request_error";
    }
    if(kind!=="accepted")await env.DB.prepare("DELETE FROM email_flows WHERE token_hash=?").bind(tokenHash).run();
    await env.DB.prepare("INSERT INTO email_delivery_health(singleton,observed_at,http_status,result_kind) VALUES(1,?,?,?) ON CONFLICT(singleton) DO UPDATE SET observed_at=excluded.observed_at,http_status=excluded.http_status,result_kind=excluded.result_kind")
      .bind(seconds(),status,kind).run();
  })().catch(()=>{});
  if(ctx?.waitUntil)ctx.waitUntil(deliver);else await deliver;
  return accepted();
}
async function consumeEmail(req,env,h){
  const token=(await readJSON(req))?.token,browser=getCookie(req,emailCookie);
  if(!isToken(token)||!isToken(browser))return result({error:"invalid_or_expired_link"},400,h);
  const flow=await env.DB.prepare("DELETE FROM email_flows WHERE token_hash=? AND browser_hash=? AND expires_at>? RETURNING email,username,account_id")
    .bind(await hash(token),await hash(browser),seconds()).first();
  if(!flow)return result({error:"invalid_or_expired_link"},400,h);
  h.append("Set-Cookie",cookie(emailCookie,"",0));
  let accountId=flow.account_id;
  if(!accountId){
    accountId=crypto.randomUUID();
    try{
      await env.DB.batch([
        env.DB.prepare("INSERT INTO accounts(id,provider,subject,display_name,created_at) VALUES(?,'email',?,?,?)").bind(accountId,accountId,flow.username,seconds()),
        env.DB.prepare("INSERT INTO email_identities(account_id,email,username) VALUES(?,?,?)").bind(accountId,flow.email,flow.username)
      ]);
    }catch(error){
      const collides=await env.DB.prepare("SELECT 1 FROM email_identities WHERE email=? OR username=?").bind(flow.email,flow.username).first();
      if(collides)return result({error:"account_or_username_taken"},409,h);
      throw error;
    }
  }
  const issued=await issueSession(env,accountId);
  h.append("Set-Cookie",cookie(sessionCookie,issued,7*86400));
  return result({ok:true},200,h);
}

export async function handle(req,env,upstream=fetch,ctx){
  const url=new URL(req.url), method=req.method;
  const match=url.pathname.match(/^\/oauth\/(google|github)\/(start|callback)$/);
  if(match){
    try{return await auth(req,env,url,match,upstream);}catch{return redirect(env.SITE_ORIGIN+"/?signin=retry#account");}
  }
  const h=headers();
  const allowed=req.headers.get("Origin")===env.SITE_ORIGIN;
  if(!allowed)return result({error:"origin_not_allowed"},403,h);
  h.set("Access-Control-Allow-Origin",env.SITE_ORIGIN);h.set("Access-Control-Allow-Credentials","true");
  h.set("Vary","Origin");h.set("Access-Control-Allow-Methods","GET, POST, DELETE, OPTIONS");
  h.set("Access-Control-Allow-Headers","Content-Type, X-ServerLab-Account");
  if(method==="OPTIONS")return new Response(null,{status:204,headers:h});
  try{
    const active=await session(req,env);
    if(method==="POST"&&(url.pathname==="/v1/email/start"||url.pathname==="/v1/email/consume")){
      if(!emailReady(env))return result({error:"email_unavailable"},503,h);
      if(active)return result({error:"already_signed_in"},409,h);
      return await (url.pathname.endsWith("/start")?startEmail(req,env,h,upstream,ctx):consumeEmail(req,env,h));
    }
    if(url.pathname==="/v1/session"&&method==="GET"){
      const configured=Object.keys(providers).filter(k=>hasProvider(env,k));
      if(emailReady(env))configured.push("email");
      if(!active)return result({account:null,providers:configured},200,h);
      return result({account:{id:active.id,provider:active.provider,name:active.display_name},providers:configured,
        progress:await snapshot(env,active.id)},200,h);
    }
    if(!active)return result({error:"sign_in_required"},401,h);
    if(req.headers.get("X-ServerLab-Account")!==active.id)return result({error:"account_changed"},409,h);
    if(url.pathname==="/v1/logout"&&method==="POST"){
      await env.DB.prepare("DELETE FROM sessions WHERE session_hash=?").bind(active.session_hash).run();
      h.append("Set-Cookie",cookie(sessionCookie,"",0));
      return result({ok:true},200,h);
    }
    if(url.pathname==="/v1/account"&&method==="DELETE"){
      await env.DB.prepare("DELETE FROM accounts WHERE id=?").bind(active.id).run();
      h.append("Set-Cookie",cookie(sessionCookie,"",0));
      return result({ok:true},200,h);
    }
    if(url.pathname==="/v1/progress"){
      if(method==="POST"){
        const events=await readEvents(req);
        if(!events)return result({error:"invalid_progress"},400,h);
        const now=seconds();
        await env.DB.batch(events.map(event=>env.DB.prepare("INSERT INTO progress (account_id,incident_id,started_at,completed_at,touched_at) VALUES(?,?,?,?,?) ON CONFLICT(account_id,incident_id) DO UPDATE SET completed_at=COALESCE(progress.completed_at,excluded.completed_at),touched_at=excluded.touched_at")
          .bind(active.id,event.id,now,event.complete?now:null,now)));
        return result({progress:await snapshot(env,active.id)},200,h);
      }
      if(method==="DELETE"){
        await env.DB.prepare("DELETE FROM progress WHERE account_id=?").bind(active.id).run();
        return result({progress:{records:{},last:null}},200,h);
      }
    }
    return result({error:"not_found"},404,h);
  }catch{return result({error:"service_unavailable"},503,h);}
}
export default {fetch:(req,env,ctx)=>handle(req,env,(...args)=>globalThis.fetch(...args),ctx),async scheduled(_event,env){
  const now=seconds();
  await env.DB.batch([env.DB.prepare("DELETE FROM sessions WHERE expires_at<=?").bind(now),
    env.DB.prepare("DELETE FROM oauth_flows WHERE expires_at<=?").bind(now)]);
  await env.DB.batch([env.DB.prepare("DELETE FROM email_flows WHERE expires_at<=?").bind(now),
    env.DB.prepare("DELETE FROM email_buckets WHERE expires_at<=?").bind(now)]);
}};
