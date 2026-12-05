export const accountOrigin="https://accounts.terrich.dev";
export async function accountRequest(path,method="GET",accountId,body){
  const headers=new Headers();
  if(accountId)headers.set("X-ServerLab-Account",accountId);
  if(body!==undefined)headers.set("Content-Type","application/json");
  const response=await fetch(accountOrigin+path,{method,headers,
    body:body===undefined?undefined:JSON.stringify(body),credentials:"include",
    cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8500)});
  if(!response.ok){const error=new Error("Account request failed");error.status=response.status;throw error;}
  return response.json();
}
