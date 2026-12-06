# ServerLab Web

The [dashboard](https://lab.terrich.dev/) focuses on progress and your next incident. Incidents, the Linux workbench, roadmap, badges, leaderboard, feedback, and accounts are separate pages. Only the workbench loads the Linux runtime. Existing section bookmarks and sign-in links still open the right page.

A DevOps practice dashboard that boots a real, disposable Linux guest in your browser using v86 and WebAssembly. No Docker install, account, or separate backend is required for visitors. The live terminal runs real programs and exercises real Linux processes, TCP sockets, log files, reload signals and filesystems.

## Dashboard and incident catalog

Use the dashboard for progress, next-incident suggestions, and track summaries. Filter the full catalog by difficulty keywords, title, skills, track, or availability. Progress records verified repairs in this browser only, counts completed live labs rather than roadmap items, and can be cleared from the dashboard. Resetting an incident clears the guest state but preserves your progress.

| Live lab | Initial symptom | What you practise |
|---|---|---|
| The Midnight 502 | Proxy points at the wrong TCP port | Logs, listening ports and config reload |
| The Missing Inventory Service | Upstream process is stopped | Process checks, ports and service recovery |
| The Full Spool | A limited Linux filesystem really runs out of space | Filesystem capacity, file usage and log cleanup |
| The Locked Inventory | A stock snapshot is unreadable by its unprivileged service | Service logs, numeric ownership and least-privilege permissions |
| Two Fixes, One Conflict | A Git merge stopped on a conflict in service.conf | Keep both changes, preserve both parent commits, and finish the merge |

The second Git lab and the Terraform, cloud, and Kubernetes entries are **planned**, not simulations or playable labs. The browser guest has no external network relay, host files, credentials, or persistent Linux disk attached.

## Development and publishing

```bash
npm ci
bash scripts/prepare.sh
npm test
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Use an x86-64 Linux builder with Node 24, Go 1.27, GNU Make, `curl`, `xz`, and `sha256sum`. The Git lab uses a pinned Zig toolchain to build actual Git for the guest. Only the Git lab downloads that Git binary when it boots; Git has no network transports. Build downloads are verified against pinned hashes. The GitHub Actions workflow checks the catalog and progress logic, then boots and repairs all five live incidents before publishing the site to Pages. The domain is managed in Pages and Cloudflare DNS. See [third-party notices and sources](site/notices.html).

When adding a live incident, deploy the accounts Worker from the tested revision before publishing Pages so its catalog allowlist accepts the new progress ID. No database migration is needed for new incident IDs.

## Badges and the community leaderboard

After the verified repair check, **Badges** unlocks a shareable PNG and a copyable LinkedIn caption. An optional name is rendered locally on the image only. ServerLab does not post to LinkedIn or upload badge images. These are practice achievements, not certified credentials.

**Leaderboard** is optional. After the first repair, **Submit my score on GitHub** opens a prefilled public issue for the learner to review and submit. The browser sends only the completed incident IDs in that draft, not the badge name, timestamps, or terminal logs. Rankings display the public GitHub handle and highest approved score; tied scores share a rank. An empty board is real and contains no sample scores.

### Moderation

1. Open a submitted issue, review the stated incidents, and reject spam or private details.
2. Apply **exactly one** moderator label: `leaderboard-1`, `leaderboard-2`, `leaderboard-3`, `leaderboard-4`, or `leaderboard-5`. That label caps the displayed score even if the issue author later changes their text. Remove the label or close the issue to pull it off the board.
3. If you add more live labs, add corresponding numbered labels. The public frontend reads open labeled issues directly from GitHub and scans up to the 100 most recently updated entries per score. Submissions are self-reported; moderation is not identity or credential verification.

## Learn library

Learn has seven foundation tracks and a guide for every live lab. Each includes written explanations, a short AI-assisted video with synthetic narration, English captions, a transcript, MP4 playback, and an alternate WebM format. Foundation lessons include essential commands, expected uses, and sandbox notes. The printable handbook is generated from the same lesson data. The hints drawer offers lesson-specific guidance without reading the terminal or running commands. No AI chat or backend service is included.

Edit `site/lessons/library.json`, then run `node scripts/render-handbook.mjs`. To rebuild the committed media, run `python3 scripts/render-lessons.py` with Pillow, DejaVu fonts, and FFmpeg with Flite, libx264, AAC, libvpx-vp9 and Opus support. Normal Pages builds serve the committed videos without a video-generation service or API key.
