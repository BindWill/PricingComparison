# orda Intelligence

Real-time swap pricing intelligence. Compares orda's pricing against 17+ venues — DEXs (Uniswap, SushiSwap, Curve, CoW Swap), aggregators (1inch, Paraswap, KyberSwap, 0x, OpenOcean, DODO), CEXs (Binance, Coinbase, Kraken, OKX, Bybit, Gate.io, HTX, MEXC), and bridges (orda, LI.FI) — across Ethereum, Arbitrum, Base, Optimism, and Polygon.

The data is provably fair: every fetch cycle is a UUID-tagged batch where all providers are queried simultaneously. Comparisons only happen within a batch, so orda can't "win" by being quoted at a different time than its competitors.

## Quickstart

```bash
npm install
cp .env.example .env.local    # fill in your API keys
npm run dev                   # http://localhost:3000
```

`npm run dev` alone is enough — the in-process poller in `src/instrumentation.ts` fetches every 60 seconds. If you want a dedicated cron worker (e.g. to run on a separate VM), `npm run cron` does the same on a standalone process; set `DISABLE_AUTO_POLL=1` when doing this so you don't double-poll.

After a minute or two, `/analytics` and the asset cards will have meaningful numbers.

### Required env vars

See `.env.example`. You need:

- `ORDA_API_KEY` + `ORDA_API_SECRET` — from the orda developer dashboard
- `ALCHEMY_API_KEY` — for on-chain quoter calls (free tier works)

Optional:

- `ONEINCH_API_KEY` — enables the 1inch provider
- `ZEROX_API_KEY` — enables the 0x provider

Providers without keys silently skip themselves (no crashes).

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Next.js dev server on port 3000 |
| `npm run build` | Production build |
| `npm run start` | Run the production build |
| `npm run cron` | Standalone worker — fetches every 60s (only needed if you want the fetcher out-of-process; set `DISABLE_AUTO_POLL=1` on the app) |
| `npm run lint` | ESLint |

## Architecture

```
src/
├── app/
│   ├── page.tsx              ← Markets (homepage)
│   ├── analytics/page.tsx    ← orda scorecard + venue pricing quality
│   ├── pair/[id]/page.tsx    ← drill-down per token pair (sell/buy)
│   ├── venue/[name]/page.tsx ← per-venue stats + head-to-head vs orda
│   └── api/
│       ├── quotes/           ← GET summary, POST to trigger a fetch
│       ├── analytics/        ← all analytics queries
│       └── cron/             ← alternative cron trigger (for Vercel Cron etc.)
├── lib/
│   ├── providers/            ← one file per venue (getXxxQuote)
│   │   └── index.ts          ← ALL_PROVIDERS registry (name, type, getQuote)
│   ├── routes.ts             ← TRADE_ROUTES, TOKEN_PAIRS, CROSS_CHAIN_ROUTE_LIST
│   ├── fetcher.ts            ← orchestrates parallel fetches with batch_id tracking
│   ├── db.ts                 ← SQLite schema + query helpers
│   ├── analytics.ts          ← win rate, deviation, integrity SQL
│   ├── providerColors.ts     ← color palette + type badges for every venue
│   └── types.ts              ← shared types (TradeRoute, NormalizedQuote, QuoteRow)
├── components/
│   ├── Nav.tsx               ← sticky frosted nav used by every page
│   ├── QuoteTable.tsx        ← ranked venue table used on pair detail
│   └── PriceChart.tsx        ← historical chart (all venues + orda-vs-best)
└── instrumentation.ts        ← auto-loaded by Next.js; patches fetch for ethers v5
scripts/
└── cron.ts                   ← standalone worker, `npm run cron`
```

## Key concepts

### batch_id — provably simultaneous quotes

Every call to `fetchAllQuotes()` mints a UUID. All providers for each route in that run are fired via `Promise.allSettled` and every resulting quote is stamped with the same `batch_id` and `batchTimestamp`. Analytics groups by `batch_id + route_id`, so the "orda won X% of comparisons" number is never polluted by quotes that arrived at different times.

Response time per provider is recorded in `fetch_duration_ms` for auditability.

### Min 3 providers rule

Win rate calculations (`getVenueMetrics`, `getOnChainWinRate`) require at least 3 providers to have returned quotes for that batch + route. This stops cross-chain routes with only orda + li.fi competing from inflating the win rate. The Analytics page surfaces how many comparisons were excluded for this reason.

### USD-per-unit normalization

On sell side (base → stablecoin): `USD/unit = output / input`
On buy side (stablecoin → base): `USD/unit = input / output`

See `getUsdPerUnit()` in `src/app/page.tsx` and `src/app/analytics/page.tsx`. This is the only fair way to compare a "sell 1 ETH for USDC" quote against a "buy ETH with 3500 USDC" quote.

### Provider types

Every provider is one of: `dex | aggregator | cex | bridge` (declared in `providerColors.ts` and `providers/index.ts`).

- CEXs can't actually execute on-chain — they're shown for reference but flagged where relevant
- Only `bridge` and `aggregator` providers are queried for cross-chain routes (see `CROSS_CHAIN_TYPES` in `fetcher.ts`)

## Adding things

### A new provider

1. Create `src/lib/providers/myvenue.ts`:
   ```ts
   import { TradeRoute, NormalizedQuote } from '../types';
   export async function getMyvenueQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
     // return null if unsupported or on error — never throw
   }
   ```
2. Register in `src/lib/providers/index.ts`:
   ```ts
   import { getMyvenueQuote } from './myvenue';
   export const ALL_PROVIDERS: Provider[] = [
     // ...
     { name: 'myvenue', type: 'aggregator', getQuote: getMyvenueQuote },
   ];
   ```
3. Add a color entry in `src/lib/providerColors.ts`.

Use 10-second timeouts with `AbortController` so one slow venue doesn't block the whole batch.

### A new token / route

Edit `PAIR_DEFS` in `src/lib/routes.ts`. DEX/aggregator providers auto-handle new pairs. CEX providers need an explicit `PAIR_CONFIG` entry (symbol mapping + invert flag).

## Database

SQLite via `better-sqlite3`. File is `quotes.db` in the project root (gitignored). Schema is created on first run by `src/lib/db.ts`.

```sql
quotes (
  id, timestamp, provider, route_id,
  source_chain, dest_chain, source_token, dest_token,
  input_amount, output_amount, gas_estimate_usd, effective_rate,
  batch_id,              -- UUID per fetch cycle
  fetch_duration_ms      -- per-provider response time
)
```

Indexes on `(route_id, timestamp DESC)`, `(timestamp DESC)`, and `batch_id`.

## Deployment

The Next.js app and the cron worker are separate processes. SQLite means single-instance only.

Easiest path:
- Host Next.js on a VM / container
- Run `npm run cron` alongside it (`pm2`, systemd, docker compose, etc.)

Serverless alt:
- Deploy the app on Vercel
- Use Vercel Cron (or GitHub Actions) to hit `/api/cron` on the interval you want (the in-process poller won't run reliably on serverless)
- Swap SQLite for Postgres/Turso if you need more than one instance

## Tech stack

Next.js 16 (App Router, Turbopack) · TypeScript · better-sqlite3 · Tailwind v4 · Recharts · ethers v5

## Notes for devs

- `src/instrumentation.ts` patches global fetch to strip the invalid `referrer: "client"` header that ethers v5 emits on Node 18+, and starts the in-process 60s auto-poller so `npm run dev` alone keeps the DB fresh. Leave it alone.
- There's a known ESLint caution about `ethers@5` — it's intentional. Uniswap V3 Quoter calldata encoding needs it.
