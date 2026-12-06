#!/bin/sh
set -eu
mkdir -p /root/serverlab
cd /root/serverlab
if [ "${1:-}" = merge-conflict ]; then
  if ! cp /mnt/git-incident.sh /root/serverlab/git-incident.sh ||
     ! /bin/sh /root/serverlab/git-incident.sh start; then
    printf '\nSERVERLAB_START_FAILED\n'
    exit 1
  fi
  cd /root/serverlab/release-repo
  export PATH="/root/serverlab/tools:$PATH" GIT_CONFIG_NOSYSTEM=1 GIT_PAGER=cat
  printf '\nSERVERLAB_READY\n'
  exec /bin/sh -i
fi
ifconfig lo 127.0.0.1 netmask 255.0.0.0 up
cp /mnt/labctl /root/serverlab/labctl
chmod 0755 /root/serverlab/labctl
: > inventory.log
gateway_mode=gateway
export SERVERLAB_SCENARIO="${1:-}"
case "$SERVERLAB_SCENARIO" in
  wrong-upstream)
    printf '9001\n' > upstream.conf
    ./labctl inventory > inventory.log 2>&1 &
    expected=502
    ;;
  inventory-down)
    printf '9000\n' > upstream.conf
    expected=502
    ;;
  disk-full)
    printf '9000\n' > upstream.conf
    mkdir -p spool
    mount -t tmpfs -o size=1m tmpfs /root/serverlab/spool
    dd if=/dev/zero of=spool/verbose-debug.log bs=1024 count=1024 2>/dev/null
    ./labctl inventory > inventory.log 2>&1 &
    gateway_mode=gateway-spool
    expected=507
    ;;
  stock-permissions)
    printf '9000\n' > upstream.conf
    mkdir -p /tmp/serverlab-inventory
    chmod 0755 /tmp/serverlab-inventory
    printf '%s\n' '{"service":"inventory","status":"ok"}' > /tmp/serverlab-inventory/stock.json
    chown 0:2001 /tmp/serverlab-inventory/stock.json
    chmod 0600 /tmp/serverlab-inventory/stock.json
    ./labctl inventory-stock > inventory.log 2>&1 &
    expected=503
    ;;
  *)
    printf '\nSERVERLAB_START_FAILED\n'
    exit 1
    ;;
esac
./labctl "$gateway_mode" > gateway.log 2>&1 &
echo "$!" > gateway.pid
for i in 1 2 3 4 5; do
  if ./labctl probe > /tmp/serverlab-probe 2>/dev/null; then
    if grep -q "^HTTP $expected$" /tmp/serverlab-probe; then
      printf '\nSERVERLAB_READY\n'
      exec /bin/sh -i
    fi
  fi
  sleep 1
done
cat /tmp/serverlab-probe inventory.log gateway.log >&2 || :
printf '\nSERVERLAB_START_FAILED\n'
exit 1
