// Dev launcher used by .claude/launch.json (preview tool).
// Adds /opt/homebrew/bin to PATH so Turbopack's CSS child processes can find node on macOS.
// The ethers v5 "referrer: client" fetch patch lives in src/instrumentation.ts (auto-loaded by Next.js).
// For terminal use, prefer: npm run dev (or ./start-dev.sh).
process.env.PATH = '/opt/homebrew/bin:' + (process.env.PATH || '');
require('next/dist/bin/next');
