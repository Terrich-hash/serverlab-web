import {readFileSync,writeFileSync} from "node:fs";
const root=new URL("../site/",import.meta.url);
const lessons=JSON.parse(readFileSync(new URL("lessons/library.json",root),"utf8"));
const escape=s=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const title=l=>escape((l.code?l.code+" / ":"")+l.title);
const commands=l=>l.commands?`<section class="command-reference"><h3>Essential commands</h3><p>${escape(l.commands.note)}</p>${l.commands.groups.map(group=>`<section class="command-group"><h4>${escape(group.title)}</h4><dl>${group.items.map(([c,d])=>`<div class="command-row"><dt><code>${escape(c)}</code></dt><dd>${escape(d)}</dd></div>`).join("")}</dl></section>`).join("")}</section>`:"";
const parts=lessons.map(l=>`<article id="${escape(l.id)}"><p class="kicker">${escape(l.track)}</p><h2>${title(l)}</h2><p>${escape(l.summary)}</p>${l.concepts.map(([t,d,c])=>`<section><h3>${escape(t)}</h3><p>${escape(d)}</p><pre><code>${escape(c)}</code></pre></section>`).join("\n")}${commands(l)}<p><a href="./learn.html?topic=${encodeURIComponent(l.id)}">Watch the lesson video</a></p></article>`).join("\n");
const source=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; base-uri 'none'">
<title>DevOps handbook | ServerLab</title><link rel="stylesheet" href="./style.css?v=git-1"><link rel="stylesheet" href="./learning.css?v=learn-3"></head>
<body class="handbook"><main><div class="learn-intro"><a href="./learn.html">← Learn library</a><p class="kicker">SERVERLAB / FIELD GUIDE</p><h1>DevOps handbook</h1><p>Seven foundation lessons and five lab field guides. Read them here, or use your browser’s Print → Save as PDF.</p></div>
<nav aria-label="Handbook contents"><ol>${lessons.map(l=>`<li><a href="#${escape(l.id)}">${title(l)}</a></li>`).join("")}</ol></nav>
${parts}</main></body></html>\n`;
writeFileSync(new URL("handbook.html",root),source);
