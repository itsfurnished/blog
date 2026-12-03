#!/bin/zsh
# Double-click to start Blog Studio; it opens in the browser. Close this window to stop it.
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
npm start
