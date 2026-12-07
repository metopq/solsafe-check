# SolSafe Check

**Plain-English Solana Pre-Swap Safety Check, Fair-Price Quote Comparator & Solana Pay Request Link Generator** powered by CoinGecko Onchain API and Solana Mainnet JSON-RPC.

- **Live App:** https://metopq.github.io/solsafe-check/
- **Demo Video (<= 3 min):** https://youtu.be/mSzw2Xj6vtw

![SolSafe Check Pre-Swap Safety](screenshots/consumer_safety.png)
![SolSafe Check Fair Swap & Solana Pay](screenshots/consumer_pay.png)

## Built For Everyday Crypto Users
No 10-tab charts or crypto jargon. Anyone can check a Solana coin in seconds before swapping:
1. **Plain-English Safety Score (0-100):** Explains in plain language whether the creator can freeze your tokens, print unlimited new supply, how deep the cash pool is, whale concentration, and pool age.
2. **Am I Getting a Fair Price?:** Compares live Jupiter Swap v1 output for `$25 / $100 / $500 USDC` against CoinGecko's live spot rate to warn against bad spreads.
3. **Solana Pay Request & Wallet Digest:** Generates a standard `solana:` Solana Pay URI priced dynamically in USD for any SPL token and checks live SOL balance on-chain.

## How CoinGecko API is Used
- `GET /api/v2/networks/solana/tokens/{mint}/info` — retrieves token metadata and top-10 holder concentration %.
- `GET /api/v2/networks/solana/tokens/{mint}/pools` — retrieves live spot price, cash reserve depth ($ TVL), 24h volume, and pool creation age.
- Zero bundled API keys; runs keyless out of the box or via `backend/node-proxy/server.mjs` (see `.env.example`).

## How Solana is Used
- Calls Solana Mainnet-Beta JSON-RPC (`getAccountInfo` with `jsonParsed`) directly on any SPL mint to verify `mintAuthority` and `freezeAuthority` permissions on-chain.
- Calls `getBalance` to show live wallet SOL valuation and generates standard **Solana Pay** URIs + includes `public/actions.json` for Solana Actions/Blinks compatibility.
- Supports Phantom/Solflare wallet connection.

## Setup & Local Run
```bash
git clone https://github.com/metopq/solsafe-check.git
cd solsafe-check
cp .env.example .env
npm install
npm test
npm run build
npm run dev
```

Data powered by [CoinGecko API](https://www.coingecko.com/en/api).
