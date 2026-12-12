#!/bin/sh
# SPDX-License-Identifier: MIT OR Apache-2.0
cd -P "$(dirname "$0")" || exit 1
exec /bin/sh ./start-team.sh "$@"
