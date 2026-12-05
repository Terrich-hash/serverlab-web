# ServerLab Web

A DevOps practice dashboard that boots a real, disposable Linux guest in your browser using v86 and WebAssembly. No Docker install, account, or separate backend is required for visitors. The live terminal runs real programs and exercises real Linux processes, TCP sockets, log files, reload signals and filesystems.

## Dashboard and incident catalog

Use the dashboard for progress, next-incident suggestions, and track summaries. Filter the full catalog by difficulty keywords, title, skills, track, or availability. Progress records verified repairs in this browser only, counts completed live labs rather than roadmap items, and can be cleared from the dashboard. Resetting an incident clears the guest state but preserves your progress.

| Live lab | Initial symptom | What you practise |
|---|---|---|
| The Midnight 502 | Proxy points at the wrong TCP port | Logs, listening ports and config reload |
| The Missing Inventory Service | Upstream process is stopped | Process checks, ports and service recovery |
| The Full Spool | A limited Linux filesystem really runs out of space | Filesystem capacity, file usage and log cleanup |

The Git, Terraform, cloud, and Kubernetes catalog entries are **planned**, not simulations or playable labs. The browser guest has no external network relay, host files, credentials, or persistent Linux disk attached.

## Development and publishing

```bash
npm ci
bash scripts/prepare.sh
npm test
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Use Node 24 and Go 1.27 with `curl` and `sha256sum`. Build downloads are verified against pinned hashes. The GitHub Actions workflow checks the catalog and progress logic, then boots and repairs all three Linux incidents before publishing the site to Pages. The domain is managed in Pages and Cloudflare DNS. See [third-party notices and sources](site/notices.html).
