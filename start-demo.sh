#!/usr/bin/env bash
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
DEMO_MODE=1 node server.demo.js
