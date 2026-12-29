#!/bin/bash
# SPDX-License-Identifier: MIT OR Apache-2.0
set -euo pipefail
if [[ $# != 3 ]]; then echo 'Usage: build-deb.sh VERSION NODE_DISTRIBUTION OUTPUT.deb' >&2; exit 2; fi
version=$1
[[ $version =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
node_prefix=$(realpath "$2")
output=$(realpath -m "$3")
[[ $output == *.deb ]]
cd "$(dirname "$0")/../.."
test "$(dpkg --print-architecture)" = amd64
test -x "$node_prefix/bin/node"
test -s "$node_prefix/LICENSE"
test "$("$node_prefix/bin/node" -p 'process.version + ":" + process.platform + ":" + process.arch')" = v24.24.0:linux:x64
test "$("$node_prefix/bin/node" -p 'require("./package.json").version')" = "$version"
git diff --quiet HEAD -- dist team package.json LICENSE packaging/linux/build-deb.sh
export SOURCE_DATE_EPOCH=$(git show -s --format=%ct HEAD)
stage=$(mktemp -d)
chmod 0755 "$stage"
trap 'rm -rf "$stage"' EXIT
runtime="$stage/usr/lib/shopx-trp-team"
install -d -m 0755 "$runtime" "$stage/usr/bin" "$stage/DEBIAN" "$stage/usr/share/applications" "$stage/usr/share/doc/shopx-trp-team"
install -m 0755 "$node_prefix/bin/node" "$runtime/node"
install -m 0644 "$node_prefix/LICENSE" "$stage/usr/share/doc/shopx-trp-team/node-LICENSE"
install -m 0644 LICENSE "$stage/usr/share/doc/shopx-trp-team/copyright"
while IFS= read -r -d '' path; do
  test -f "$path" && test ! -L "$path"
  install -D -m 0644 "$path" "$runtime/$path"
done < <(git ls-files -z -- dist team package.json)
test -s "$runtime/team/server.mjs" && test -s "$runtime/dist/index.html"
cat > "$stage/usr/bin/shopx-trp-team" <<'SH'
#!/bin/sh
set -eu
exec /usr/lib/shopx-trp-team/node /usr/lib/shopx-trp-team/team/server.mjs "$@"
SH
chmod 0755 "$stage/usr/bin/shopx-trp-team"
cat > "$stage/usr/share/applications/shopx-trp-team.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=ShopX TRP Team Host
Comment=Start the local ShopX Team server in a terminal
Exec=/usr/bin/shopx-trp-team
Terminal=true
Categories=Office;Finance;
DESKTOP
cat > "$stage/DEBIAN/control" <<CONTROL
Package: shopx-trp-team
Version: $version
Architecture: amd64
Maintainer: Studio ArnX
Depends: libc6 (>= 2.28), libstdc++6, libgcc-s1
Section: office
Priority: optional
Description: ShopX TRP Team local host
 Starts a private local server; browser clients use its configured address.
 Bundles Node.js 24.24.0; no background service or automatic network exposure.
CONTROL
# Do not publish or sign here. Make package deterministic for a fixed tree/runtime.
find "$stage" -exec touch -h -d "@$SOURCE_DATE_EPOCH" {} +
mkdir -p "$(dirname "$output")"
dpkg-deb --root-owner-group -Zxz --build "$stage" "$output"
printf 'Bundled Node SHA-256: '; sha256sum "$node_prefix/bin/node"
printf 'Candidate package SHA-256: '; sha256sum "$output"
