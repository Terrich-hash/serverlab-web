#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
assets=site/assets
mkdir -p "$assets/licenses"
download() {
  local url=$1 filename=$2 hash=$3
  if [ ! -f "$assets/$filename" ] || ! printf '%s  %s\n' "$hash" "$assets/$filename" | sha256sum -c --status; then
    curl --compressed --retry 2 --max-time 70 --fail --silent --show-error --location "$url" -o "$assets/$filename.tmp"
    printf '%s  %s\n' "$hash" "$assets/$filename.tmp" | sha256sum -c -
    mv "$assets/$filename.tmp" "$assets/$filename"
  fi
}
download https://i.copy.sh/buildroot-bzimage68.bin linux.bin 507a759c70ab7a490a233be454d0b5b88bc667956a410b531cb4edc091e2eb1c
download https://raw.githubusercontent.com/copy/v86/3d290f2fcdde31e41a70374fc87fc6ba19bc6849/bios/seabios.bin seabios.bin 73e3f359102e3a9982c35fce98eb7cd08f18303ac7f1ba6ebfbe6cdc1c244d98
download https://raw.githubusercontent.com/copy/v86/3d290f2fcdde31e41a70374fc87fc6ba19bc6849/bios/vgabios.bin vgabios.bin a4bc0d80cc3ca028c73dafa8fee396b8d054ce87ebd8abfbd31b06b437607880
cp node_modules/v86/build/{libv86.js,v86.wasm,v86-fallback.wasm} "$assets/"
cp node_modules/v86/LICENSE "$assets/licenses/v86.txt"
cp node_modules/@xterm/xterm/{lib/xterm.js,css/xterm.css} "$assets/"
cp node_modules/@xterm/addon-fit/lib/addon-fit.js "$assets/"
cp node_modules/@xterm/addon-fit/LICENSE "$assets/licenses/xterm-addon-fit.txt"
cp node_modules/@xterm/xterm/LICENSE "$assets/licenses/xterm.txt"
cp "$(go env GOROOT)/LICENSE" "$assets/licenses/go.txt"
cp guest/{start.sh,git-incident.sh} "$assets/"
bash scripts/prepare-git.sh
CGO_ENABLED=0 GOOS=linux GOARCH=386 go build -buildvcs=false -trimpath -ldflags="-s -w" -o "$assets/labctl" guest/main.go
