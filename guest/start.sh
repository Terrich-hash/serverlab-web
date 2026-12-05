#!/bin/sh
set -eu
ifconfig lo 127.0.0.1 netmask 255.0.0.0 up
mkdir -p /root/serverlab
cp /mnt/labctl /root/serverlab/labctl
chmod 0755 /root/serverlab/labctl
cd /root/serverlab
: > inventory.log
gateway_mode=gateway
case "${1:-}" in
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
