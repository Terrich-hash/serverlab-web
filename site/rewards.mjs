import {available} from "./catalog.mjs?v=linux-4";

export function unlockedBadges(progress){
  return available.filter(x=>progress?.records?.[x.id]?.completedAt).map(item=>({
    id:item.id, code:item.code, title:item.title, skills:item.skills,
    earnedAt:progress.records[item.id].completedAt,
  }));
}

export function captionFor(badge){
  const practice = badge.skills ? " Practised " + badge.skills.split(" · ").map(x=>x.toLowerCase()).join(", ") + "." : "";
  return `I solved “${badge.title}” (${badge.code}) in ServerLab’s hands-on Linux lab.${practice}\n\nTry the lab: https://lab.terrich.dev/\n\n#Linux #DevOps #LearningInPublic`;
}

export function badgeName(value){
  const cleaned=String(value||"").replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,"").trim().slice(0,42);
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(cleaned)?cleaned:"";
}

function fit(ctx,text,x,y,maxWidth,size,weight=600){
  let n=size;
  ctx.font=`${weight} ${n}px system-ui, sans-serif`;
  while(n>20&&ctx.measureText(text).width>maxWidth){n-=2;ctx.font=`${weight} ${n}px system-ui, sans-serif`;}
  ctx.fillText(text,x,y,maxWidth);
}

export function drawBadge(canvas,badge,displayName=""){
  canvas.width=1200; canvas.height=630;
  const g=canvas.getContext("2d");
  if(!g) throw new Error("Badge rendering is unavailable.");
  const backing=g.createLinearGradient(0,0,1200,630);
  backing.addColorStop(0,"#101714");backing.addColorStop(1,"#1c3728");
  g.fillStyle=backing;g.fillRect(0,0,1200,630);
  g.strokeStyle="#34523c";g.lineWidth=2;
  for(let i=900;i<1210;i+=37){g.beginPath();g.moveTo(i,0);g.lineTo(i-245,630);g.stroke();}
  g.strokeStyle="#6aa16e";g.strokeRect(29,29,1142,572);
  g.fillStyle="#bbff9b";fit(g,"SERVERLAB",75,115,670,28,820);
  g.fillStyle="#a9c7aa";fit(g,"HANDS-ON LINUX  /  INCIDENT REPAIR",75,158,700,23);
  g.fillStyle="#eefaed";fit(g,badge.title,75,282,795,65,800);
  const name=badgeName(displayName);
  if(name){g.fillStyle="#e1f5df";fit(g,name,75,340,760,34,680);}
  g.fillStyle="#b4d4b7";fit(g,badge.skills,75,name?400:351,785,22,560);
  const day=new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(badge.earnedAt));
  g.fillStyle="#bbff9b";fit(g,`${badge.code}  •  ${day}`,75,477,760,24,760);
  g.fillStyle="#a9c7aa";fit(g,"lab.terrich.dev   ·   Practice achievement",75,543,830,22,570);
  g.fillStyle="#baff9a";
  g.beginPath();g.arc(976,303,109,0,Math.PI*2);g.fill();
  g.strokeStyle="#203b2a";g.lineWidth=2;
  g.beginPath();g.arc(976,303,92,0,Math.PI*2);g.stroke();
  g.strokeStyle="#193625";g.lineWidth=15;g.lineCap="round";g.lineJoin="round";
  g.beginPath();g.moveTo(934,310);g.lineTo(963,338);g.lineTo(1018,271);g.stroke();
}

export async function downloadBadge(badge,name,doc=document){
  const displayName=badgeName(name);
  if(!displayName)throw new Error("A display name is required to download a badge.");
  const canvas=doc.createElement("canvas");
  drawBadge(canvas,badge,displayName);
  const file=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
  if(!file)throw new Error("Could not create the badge image.");
  const url=URL.createObjectURL(file);
  const a=doc.createElement("a");a.href=url;a.download=`serverlab-${badge.code.toLowerCase()}-badge.png`;
  doc.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  return a.download;
}
