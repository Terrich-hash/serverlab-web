export const tracks = [
  {id:"linux", name:"Linux & Networking", summary:"Read logs, inspect sockets, recover services, and debug capacity or permission failures."},
  {id:"git", name:"Git & Version Control", summary:"Resolve conflicts and recover mistaken changes without rewriting shared history."},
  {id:"terraform", name:"Terraform", summary:"Debug an invalid plan and review infrastructure changes using a mock provider."},
  {id:"cloud", name:"Cloud & DevOps", summary:"Trace service routing, then practise deployment and incident response in bounded labs."},
  {id:"kubernetes", name:"Kubernetes", summary:"Diagnose unhealthy rollouts, mismatched selectors, and service recovery."},
];
export const catalog = [
  {id:"wrong-upstream", code:"LIN-001", track:"linux", live:true, title:"The Midnight 502",
    description:"Inventory is healthy, but requests through the gateway fail. Follow the traffic and restore the route.",
    level:"Beginner", minutes:10, skills:"Logs · TCP ports · config reload",
    steps:["Reproduce the HTTP 502 through the gateway.","Compare the gateway’s upstream with listening ports.","Correct the config, reload the running proxy, and verify HTTP 200."],
    hints:["Run ./labctl probe and tail gateway.log.","Compare netstat -lnt with cat upstream.conf. Reload the gateway with kill -HUP $(cat gateway.pid)."]},
  {id:"inventory-down", code:"LIN-002", track:"linux", live:true, title:"The Missing Inventory Service",
    description:"The gateway’s config looks right, but its upstream stopped. Work out which process is absent and bring it back.",
    level:"Beginner", minutes:8, skills:"Process checks · ports · service recovery",
    steps:["Reproduce the failure and check the gateway log.","Find which process or listening port is missing.","Start Inventory, then verify the original request succeeds."],
    hints:["Compare cat upstream.conf with netstat -lnt and ps.","Start the upstream with ./labctl inventory > inventory.log 2>&1 &. Don’t change the proxy’s correct port."]},
  {id:"disk-full", code:"LIN-003", track:"linux", live:true, title:"The Full Spool",
    description:"The gateway returns 507 even though Inventory is running. Find what filled a small Linux filesystem and restore writes.",
    level:"Intermediate", minutes:12, skills:"Mounted filesystems · disk usage · logs",
    steps:["Reproduce the HTTP 507 and inspect the gateway log.","Compare disk capacity and file usage under the lab’s spool directory.","Clear the disposable debug log and verify HTTP 200 without restarting services."],
    hints:["Run df -h spool, du -ah spool, and tail gateway.log.","The standalone debug log is a lab fixture. Free space in spool and run ./labctl check. No host files are involved."]},
  {id:"stock-permissions", code:"LIN-004", track:"linux", live:true, title:"The Locked Inventory",
    description:"Inventory is running, but its health check returns 503 after a snapshot refresh. Restore access for the service without exposing the file to everyone.",
    level:"Intermediate", minutes:12, skills:"Permissions · file ownership · service logs",
    steps:["Reproduce the HTTP 503 and read the Inventory service log.","Compare the worker’s user and group with the snapshot’s numeric ownership and permissions.","Restore only the necessary read access. Verify the request succeeds without opening access to everyone."],
    hints:["Run ./labctl probe and cat inventory.log. Check snapshot permissions with ls -ln /tmp/serverlab-inventory/stock.json.","The stock snapshot already belongs to the service’s group. Grant that group read access without changing the owner or giving permissions to others."]},
  {id:"merge-conflict", code:"GIT-001", track:"git", live:true, title:"Two Fixes, One Conflict",
    description:"Two teammates improved the Inventory worker on separate branches. Their changes conflict in service.conf. Finish the merge on main without losing either fix.",
    level:"Beginner", minutes:12, skills:"Git status · merge conflicts · merge commits",
    steps:["Run git status and inspect the conflict markers in service.conf.",
      "Compare both branch versions. Preserve the updated timeout from main and the updated retry count from release-retries.",
      "Stage service.conf and finish the merge commit on main. Verify that both changes survived and the working tree is clean."],
    hints:["Run git diff and cat service.conf. Compare git show HEAD:service.conf with git show MERGE_HEAD:service.conf.",
      "Set timeout_seconds=30 and retry_count=3 without conflict markers. Run git add service.conf and git commit -m 'Keep both worker fixes'."]},
  {id:"safe-revert", code:"GIT-002", track:"git", live:false, title:"Undo the Shared Commit", description:"Restore behavior with a revert that keeps shared branch history intact.", level:"Intermediate", minutes:15, skills:"Revert · log · review"},
  {id:"broken-plan", code:"IAC-001", track:"terraform", live:false, title:"The Broken Terraform Plan", description:"Trace invalid variables and failed checks without provisioning cloud resources.", level:"Beginner", minutes:15, skills:"Validate · plan · mock provider"},
  {id:"dangerous-plan", code:"IAC-002", track:"terraform", live:false, title:"Spot the Unexpected Replacement", description:"Review a plan that would replace a working resource and preserve it safely.", level:"Intermediate", minutes:18, skills:"Plan review · resource lifecycle"},
  {id:"service-routing", code:"CLD-001", track:"cloud", live:false, title:"The Unreachable Service", description:"Trace a sandbox request through DNS, load balancing and service health.", level:"Intermediate", minutes:18, skills:"DNS · routing · load balancing"},
  {id:"deployment-gate", code:"CLD-002", track:"cloud", live:false, title:"The Failed Deployment Gate", description:"Find why a release failed validation and promote the last healthy build.", level:"Intermediate", minutes:20, skills:"CI/CD · promotion · recovery"},
  {id:"pod-not-ready", code:"K8S-001", track:"kubernetes", live:false, title:"Running but Not Ready", description:"Trace a readiness probe failure and restore a healthy rollout in a disposable cluster.", level:"Intermediate", minutes:20, skills:"Pods · probes · events"},
  {id:"empty-service", code:"K8S-002", track:"kubernetes", live:false, title:"The Service With No Endpoints", description:"Follow the Service selector to the pods and repair a label mismatch.", level:"Intermediate", minutes:18, skills:"Services · selectors · EndpointSlices"},
];
export const available = catalog.filter(incident=>incident.live);
export const trackName = Object.fromEntries(tracks.map(t=>[t.id,t.name]));
export const findIncident = id => catalog.find(item=>item.id===id);
export function matchIncidents({search="",track="all",status="all"}={}) {
  const q=search.trim().toLowerCase();
  return catalog.filter(item=>
    (track==="all" || track===item.track) &&
    (status==="all" || status===(item.live?"live":"planned")) &&
    (!q || `${item.code} ${item.title} ${item.description} ${item.skills} ${trackName[item.track]}`.toLowerCase().includes(q)));
}
