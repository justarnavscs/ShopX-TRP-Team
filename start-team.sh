#!/bin/sh
# SPDX-License-Identifier: MIT OR Apache-2.0
set -eu
cd -P "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1 || ! node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)"; then
  echo 'Install Node.js 24 LTS or later and reopen the terminal.' >&2
  exit 1
fi
exec node team/server.mjs "$@"
