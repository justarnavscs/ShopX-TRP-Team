#!/usr/bin/env bash
# SPDX-License-Identifier: MIT OR Apache-2.0
# Local synthetic TLS fixture only. Do not install this CA on any physical device.
set -euo pipefail
[[ $# == 1 && ! -e "$1" ]] || { echo 'Usage: create-team-fixture-tls.sh <new-dir>' >&2; exit 2; }
umask 077
mkdir "$1"
cd "$1"
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 1 \
  -subj '/CN=ShopX isolated Android CI test CA' \
  -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' \
  -addext 'keyUsage=critical,keyCertSign,cRLSign' \
  -keyout fixture-root.key -out fixture-root.pem 2>/dev/null
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=ShopX Android fixture host' \
  -keyout fixture-server.key -out fixture-server.csr 2>/dev/null
cat > fixture-server.ext <<'EXT'
subjectAltName=IP:10.0.2.2,IP:127.0.0.1
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
EXT
openssl x509 -req -in fixture-server.csr -CA fixture-root.pem -CAkey fixture-root.key \
  -CAcreateserial -days 1 -sha256 -extfile fixture-server.ext -out fixture-server.pem 2>/dev/null
openssl verify -CAfile fixture-root.pem -verify_ip 10.0.2.2 fixture-server.pem
# The emulator receives only this public certificate, never fixture private keys.
hash="$(openssl x509 -in fixture-root.pem -subject_hash_old -noout)"
cp fixture-root.pem "$hash.0"
rm fixture-root.key fixture-server.csr fixture-server.ext fixture-root.srl
printf '%s\n' "$hash.0"
