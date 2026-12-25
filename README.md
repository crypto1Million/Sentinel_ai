# Sentinel AI

Sentinel AI is a crypto memecoin intelligence and trading terminal designed to provide traders with institutional-grade analytics, wallet intelligence, narrative tracking, risk analysis, and AI-powered scoring to provide the actual potential information of a memecoin made on solana , BNB , robinhood & ethereum.

## Core Features

### Trading Terminal

* TradingView Charts
* Jupiter Swaps
* Raydium Integration
* Real-time Market Data
* Portfolio Tracking

### Sentinel Score

* Dev Quality
* Wallet Quality
* Volume Quality
* Social Strength
* Narrative Momentum
* Rug Risk
* Opportunity Score

### Wallet DNA

* Smart Money Detection
* Wallet Reputation
* Wallet Specialization
* Wallet Copy Score
* Funding Graph Analysis

### Rug Radar

* Bundle Detection
* Sniper Detection
* Insider Detection
* Mint Authority Check
* Freeze Authority Check
* LP Analysis

### Narrative Engine

* AI Meta Tracking
* Animal Meta Tracking
* Political Meta Tracking
* Gaming Meta Tracking
* Celebrity Meta Tracking

### J7 Intelligence

* Signal Detection
* Trending Narratives
* Wallet Mentions
* Token Mentions
* Market Intelligence

## Technology Stack

Frontend:

* Next.js
* TypeScript
* TailwindCSS
* Zustand

Backend:

* FastAPI
* PostgreSQL
* Redis
* WebSockets

Blockchain:

* Helius
* Jupiter
* Raydium
* DexScreener

Infrastructure:

* Docker
* Nginx
* Grafana

## Local Development

docker compose up --build

# SentinelAI Discover terminal implementation

## Files
- `apps/web/app/discover/page.tsx`
- `apps/web/components/discover/DiscoverTerminal.tsx`

## Integration assumptions
- Existing app uses Next.js App Router and Tailwind.
- Existing Zustand stores are present at:
  - `@/store/chainStore`
  - `@/store/realtimeStore`
- The API exposes `GET /tokens/snapshot?chain=<chain>&limit=200&offset=0`.
- `NEXT_PUBLIC_API_URL` points to the FastAPI service (defaults to `http://localhost:8000`).

## Included
- Compact scanner table inspired by the supplied Axiom screenshot, with Sentinel styling.
- Chain selector row, Top / Trending / Callouts tabs, timeframe controls, search, sort, and basic filters.
- Market-cap, liquidity, volume, transaction and token-risk columns.
- Snapshot hydration merged with realtime token records.
- Bottom quick-action bar and keyboard shortcuts:
  - `Ctrl + Shift + 1`: Presets
  - `Ctrl + Shift + 2`: Wallet tracker
  - `Ctrl + Shift + 3`: Arena tracker
  - `Ctrl + Shift + 4`: Callouts tracker
  - `Ctrl + Shift + F`: Filters
  - `Ctrl + Shift + K`: Focus token search
- Side panels clearly indicate when a backend data source is not connected.

## Important data-integrity behavior
- Missing market metrics render as `—`; no sample tokens or fabricated metrics are inserted.
- Sparkline is a neutral visual placeholder because the current snapshot contract does not provide historical OHLC/candle series. Replace it with real chart data when a candle endpoint is available.
- Timeframe buttons update the selected UI state; true timeframe-specific percentage deltas require the backend to supply matching interval metrics.
- The Open token action navigates to the existing `/token/[mint]` route. It does not execute a trade.

## Apply
Copy the two files into the matching locations in your repository, replacing the existing Discover page. The component uses existing Tailwind and Lucide dependencies.
