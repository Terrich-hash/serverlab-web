const legacyPages=Object.freeze({
  "#incidents":"incidents.html","#roadmap":"roadmap.html","#workbench":"lab.html",
  "#badges":"badges.html","#leaderboard":"leaderboard.html","#feedback":"feedback.html",
  "#account":"account.html",
});

export function legacyDestination(href){
  const original=new URL(href);
  if(!original.pathname.endsWith("/")&&!original.pathname.endsWith("/index.html"))return null;
  const old=original.hash;
  const emailLink=/^#email=[A-Za-z0-9_-]{43}$/.test(old);
  const page=emailLink?"account.html":Object.hasOwn(legacyPages,old)?legacyPages[old]:null;
  if(!page)return null;
  const destination=new URL(page,original);
  destination.search=original.search;
  if(emailLink)destination.hash=old;
  return destination.href;
}

export function launchUrl(id){
  return "./lab.html?"+new URLSearchParams({incident:id});
}
