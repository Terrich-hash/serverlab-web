#!/usr/bin/env bash
# Build an offline, static i386 Git for the v86 guest. No network transports.
set -euo pipefail
cd "$(dirname "$0")/.."
assets="$(pwd)/site/assets"
cache="${SERVERLAB_GIT_CACHE:-${TMPDIR:-/tmp}/serverlab-git-build}"
mkdir -p "$cache" "$assets/licenses" "$assets/sources"
cache="$(cd "$cache" && pwd)"
cd "$cache"
fetch() {
  local url=$1 file=$2 hash=$3
  if ! printf '%s  %s\n' "$hash" "$file" | sha256sum -c --status 2>/dev/null; then
    curl --compressed --retry 2 --max-time 100 -fsSL "$url" -o "$file.tmp"
    printf '%s  %s\n' "$hash" "$file.tmp" | sha256sum -c --status
    mv "$file.tmp" "$file"
  fi
}
fetch https://ziglang.org/download/0.15.2/zig-x86_64-linux-0.15.2.tar.xz zig.tar.xz 02aa270f183da276e5b5920b1dac44a63f1a49e55050ebde3aecc9eb82f93239
fetch https://www.kernel.org/pub/software/scm/git/git-2.56.1.tar.xz git.tar.xz f0b0bf89264b9bd2e1c640363e7529643989da76281600473c50745cd34a607f
fetch https://zlib.net/zlib-1.4.tar.gz zlib.tar.gz 02dd159783677a749c04adbdd02b55b8a2bcc7e054f51b76b549199a916ad584
zig="$cache/zig-x86_64-linux-0.15.2/zig"
[ -x "$zig" ] || tar -xf zig.tar.xz
# Unpack each build from the checked originals. Keep the toolchain cache outside Pages.
build="$(mktemp -d "$cache/build.XXXXXXXX")"
trap 'rm -rf "$build"' EXIT
tar -xf git.tar.xz -C "$build"
tar -xf zlib.tar.gz -C "$build"
export ZIG_GLOBAL_CACHE_DIR="$cache/zig-global" ZIG_LOCAL_CACHE_DIR="$cache/zig-local"
cat > "$build/cc" <<WRAPPER
#!/bin/sh
exec "$zig" cc -target x86-linux-musl -mcpu=baseline "\$@"
WRAPPER
chmod +x "$build/cc"
jobs="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)"
(( jobs <= 4 )) || jobs=4
(
  cd "$build/zlib-1.4"
  CC="$build/cc" AR="$zig ar" RANLIB="$zig ranlib" CFLAGS="-O2 -ffunction-sections -fdata-sections" \
    ./configure --static --prefix="$build/sysroot"
  make -j"$jobs" install
)
(
  cd "$build/git-2.56.1"
  make -j"$jobs" git CC="$build/cc" AR="$zig ar" CFLAGS="-O2 -ffunction-sections -fdata-sections" \
    LDFLAGS="-static -s -Wl,--gc-sections" ZLIB_PATH="$build/sysroot" \
    NO_CURL=YesPlease NO_EXPAT=YesPlease NO_OPENSSL=YesPlease NO_GETTEXT=YesPlease \
    NO_TCLTK=YesPlease NO_PERL=YesPlease NO_PYTHON=YesPlease NO_ICONV=YesPlease \
    NO_RUST=YesPlease NO_LIBPCRE=YesPlease NO_REGEX=NeedsStartEnd NO_UNCOMPRESS2=YesPlease
  cp git "$assets/git-i386"
  cp COPYING "$assets/licenses/git.txt"
)
cp "$build/zlib-1.4/LICENSE" "$assets/licenses/zlib.txt"
cp "$cache/zig-x86_64-linux-0.15.2/lib/libc/musl/COPYRIGHT" "$assets/licenses/musl.txt"
cp "$cache/zig-x86_64-linux-0.15.2/LICENSE" "$assets/licenses/zig.txt"
cp git.tar.xz "$assets/sources/git-2.56.1.tar.xz"
cp zlib.tar.gz "$assets/sources/zlib-1.4.tar.gz"
