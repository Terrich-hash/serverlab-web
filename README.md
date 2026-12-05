# ServerLab Web

A real, disposable Linux guest boots inside the visitor's browser via v86/WebAssembly. It runs two real Linux HTTP processes: a small Go reverse proxy and a separate Inventory service. No server-side runtime, paid plan, Docker install, or account is required for visitors.

## First incident: The Midnight 502

Boot the lab. The shell starts in `/root/serverlab`. Reproduce the 502 with `./labctl probe`, then inspect `gateway.log`, `netstat -lnt`, and `upstream.conf`. Correct the upstream and reload the running proxy. The browser sends the actual `./labctl check` command to verify the result. Reset destroys the guest and starts it clean.

Unlike the earlier guided Nginx simulation, this station's gateway is an actual Go process inside Linux, with real sockets, logs, HTTP, and reload signals. The separate local Docker version is still the Nginx exercise. No network relay, host files, credentials, or persistent storage are attached to the browser guest. The only synthetic component is the scenario and sample Inventory data.

## Development and publishing

```bash
npm ci
bash scripts/prepare.sh
npm test
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Use Node 24 and Go 1.27 on a machine providing `curl` and `sha256sum`. Build downloads are integrity-checked. Visitors download the guest assets once per cache lifetime; use a recent desktop browser for the best terminal experience.

The GitHub Actions workflow tests the boot and repair before publishing to GitHub Pages. Custom domain setup is managed in Pages and DNS, not by this repository. See [third-party components and source references](site/notices.html).
