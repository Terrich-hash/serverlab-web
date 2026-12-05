#!/bin/sh
set -eu
ifconfig lo 127.0.0.1 netmask 255.0.0.0 up
mkdir -p /root/serverlab /mnt/serverlab-assets
cp "$1/labctl" /root/serverlab/labctl
chmod 0755 /root/serverlab/labctl
cd /root/serverlab
printf '9001\n' > upstream.conf
./labctl inventory > inventory.log 2>&1 &
./labctl gateway > gateway.log 2>&1 &
echo "$!" > gateway.pid
# Check the proxy before presenting the shell.
for i in 1 2 3 4 5; do
  if ./labctl probe > /tmp/serverlab-probe 2>/dev/null; then
    if grep -q '^HTTP 502$' /tmp/serverlab-probe; then
      printf '\nSERVERLAB_READY\n'
      exec /bin/sh -i
    fi
  fi
  sleep 1
done
cat /tmp/serverlab-probe inventory.log gateway.log >&2 || :
printf '\nSERVERLAB_START_FAILED\n'
exit 1
