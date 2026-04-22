#!/bin/sh
# Terminal dev wrapper. Ensures /opt/homebrew/bin is in PATH (macOS Homebrew Node) and runs `next dev`.
# For the Claude preview tool, dev-server.js is used instead (see .claude/launch.json).
export PATH="/opt/homebrew/bin:$PATH"
cd "$(dirname "$0")"
exec npx next dev
