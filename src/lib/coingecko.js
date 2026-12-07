// Zero-bundled-key CoinGecko Onchain API + Jupiter public quote client

const DEFAULT_GT_BASE = 'https://api.geckoterminal.com/api/v2';
const ENV_PROXY = import.meta.env.VITE_COINGECKO_PROXY_URL || '';
const CACHE_TTL_MS = 60_000;
const cache = new Map();

export const CONSUMER_PRESETS = [
  { symbol: 'JUP', name: 'Jupiter', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', decimals: 6 },
  { symbol: 'BONK', name: 'Bonk', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', decimals: 5 },
  { symbol: 'WIF', name: 'dogwifhat', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', decimals: 6 },
  { symbol: 'SOL', name: 'Solana', mint: 'So11111111111111111111111111111111111111112', decimals: 9 },
  { symbol: 'POPCAT', name: 'Popcat', mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', decimals: 9 }
];

export function getApiConfig() {
  try {
    const raw = localStorage.getItem('solsafe_api_config');
    if (raw) {
      const p = JSON.parse(raw);
      return { mode: p.mode || 'keyless', proxyUrl: p.proxyUrl || ENV_PROXY || '', byokKey: p.byokKey || '' };
    }
  } catch {
    // ignore
  }
  return { mode: ENV_PROXY ? 'proxy' : 'keyless', proxyUrl: ENV_PROXY || '', byokKey: '' };
}

export function saveApiConfig(cfg) {
  try {
    localStorage.setItem('solsafe_api_config', JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

async function fetchJson(url, options = {}, retries = 2) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.data;

  let attempt = 0;
  while (true) {
    const res = await fetch(url, options);
    if (res.status === 429 && attempt < retries) {
      attempt += 1;
      await new Promise((r) => setTimeout(r, 850 * attempt));
      continue;
    }
    if (!res.ok) {
      throw new Error(`CoinGecko HTTP ${res.status}`);
    }
    const json = await res.json();
    cache.set(url, { ts: Date.now(), data: json });
    return json;
  }
}

function resolveGtUrl(path) {
  const cfg = getApiConfig();
  if (cfg.mode === 'proxy' && cfg.proxyUrl) {
    return `${cfg.proxyUrl.replace(/\/$/, '')}/gt${path}`;
  }
  return `${DEFAULT_GT_BASE}${path}`;
}

export async function fetchTokenHealth(mint) {
  const [infoRaw, poolsRaw] = await Promise.all([
    fetchJson(resolveGtUrl(`/networks/solana/tokens/${mint}/info`)),
    fetchJson(resolveGtUrl(`/networks/solana/tokens/${mint}/pools?include=dex&page=1`))
  ]);

  const attr = infoRaw?.data?.attributes || {};
  const pools = Array.isArray(poolsRaw?.data) ? poolsRaw.data : [];
  const top = pools[0]?.attributes || null;

  return {
    tokenInfo: {
      address: mint,
      symbol: attr.symbol || 'TOKEN',
      name: attr.name || 'Solana Token',
      imageUrl: attr.image_url || '',
      priceUsd: Number(top?.base_token_price_usd) || 0,
      top10HolderPct: attr.holders?.top_10_percentage != null ? Number(attr.holders.top_10_percentage) : null,
      totalReserveUsd: pools.reduce((s, p) => s + (Number(p?.attributes?.reserve_in_usd) || 0), 0)
    },
    topPool: top
      ? {
          name: top.name || '',
          priceUsd: Number(top.base_token_price_usd) || 0,
          reserveUsd: Number(top.reserve_in_usd) || 0,
          volume24h: Number(top.volume_usd?.h24) || 0,
          priceChange24h: Number(top.price_change_percentage?.h24) || 0,
          createdAt: top.pool_created_at || null
        }
      : null
  };
}

export async function fetchUsdcSwapQuote({ outputMint, decimals, usdAmount }) {
  const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const amountMicro = Math.max(1_000_000, Math.round(Number(usdAmount) * 1_000_000));
  if (outputMint === usdcMint) {
    return { outTokens: Number(usdAmount), priceImpactPct: 0 };
  }
  const url = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${usdcMint}&outputMint=${outputMint}&amount=${amountMicro}&slippageBps=100`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Jupiter quote HTTP ${res.status}`);
  const q = await res.json();
  const outRaw = Number(q?.outAmount) || 0;
  const outTokens = outRaw / Math.pow(10, decimals ?? 6);
  const impact = Math.abs(Number(q?.priceImpactPct) || 0) * 100;
  return { outTokens, priceImpactPct: impact };
}
