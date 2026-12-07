// Plain-English consumer token safety & fair-price calculation engine (pure functions)

export function evaluateTokenSafety({ tokenInfo, topPool, rpcMintInfo, nowMs = Date.now() }) {
  const checks = [];
  let score = 100;

  const isNativeSol = rpcMintInfo?.address === 'So11111111111111111111111111111111111111112';

  // 1. Freeze Authority Check ("Can the creator lock your wallet from selling?")
  const freezeActive = Boolean(rpcMintInfo?.freezeAuthority) && !isNativeSol;
  if (rpcMintInfo) {
    if (freezeActive) {
      score -= 30;
      checks.push({
        id: 'freeze',
        title: 'Freeze Authority Check',
        status: 'fail',
        badge: 'Warning: Active',
        plainText: 'The token creator still holds permission to freeze transfers on wallets holding this coin.'
      });
    } else {
      checks.push({
        id: 'freeze',
        title: 'Freeze Authority Check',
        status: 'pass',
        badge: 'Safe: Locked Out',
        plainText: 'Nobody can freeze your wallet from trading or moving this token.'
      });
    }
  }

  // 2. Mint Authority Check ("Can someone print unlimited tokens?")
  const mintActive = Boolean(rpcMintInfo?.mintAuthority) && !isNativeSol;
  if (rpcMintInfo) {
    if (mintActive) {
      score -= 20;
      checks.push({
        id: 'mint',
        title: 'Supply Minting Control',
        status: 'warn',
        badge: 'Mintable Supply',
        plainText: 'The creator can still mint extra supply (normal for stablecoins/wrapped tokens, risky for memes).'
      });
    } else {
      checks.push({
        id: 'mint',
        title: 'Supply Minting Control',
        status: 'pass',
        badge: 'Fixed Supply',
        plainText: 'Mint authority is revoked — no new supply can be printed.'
      });
    }
  }

  // 3. Liquidity Depth ("Is there enough cash in the pool to sell smoothly?")
  const reserveUsd = Number(topPool?.reserveUsd) || Number(tokenInfo?.totalReserveUsd) || 0;
  if (reserveUsd >= 100000) {
    checks.push({
      id: 'liquidity',
      title: 'Pool Cash Depth',
      status: 'pass',
      badge: `$${(reserveUsd / 1000).toFixed(0)}K+ Deep`,
      plainText: 'Healthy cash reserve in the top pool — everyday swaps execute with low slippage.'
    });
  } else if (reserveUsd >= 15000) {
    score -= 15;
    checks.push({
      id: 'liquidity',
      title: 'Pool Cash Depth',
      status: 'warn',
      badge: 'Moderate Depth',
      plainText: 'Medium pool reserve — avoid large single swaps so price impact stays small.'
    });
  } else {
    score -= 35;
    checks.push({
      id: 'liquidity',
      title: 'Pool Cash Depth',
      status: 'fail',
      badge: 'Thin Pool',
      plainText: 'Very shallow liquidity — even small trades can lose value to heavy price impact.'
    });
  }

  // 4. Top-10 Holder Concentration
  const top10Pct = Number(tokenInfo?.top10HolderPct);
  if (Number.isFinite(top10Pct) && top10Pct > 0) {
    if (top10Pct >= 50) {
      score -= 20;
      checks.push({
        id: 'holders',
        title: 'Whale Concentration',
        status: 'warn',
        badge: `${top10Pct.toFixed(1)}% Top 10`,
        plainText: `Top 10 wallets hold ${top10Pct.toFixed(1)}% of supply (including DEX/program vaults — double-check big holders).`
      });
    } else {
      checks.push({
        id: 'holders',
        title: 'Whale Concentration',
        status: 'pass',
        badge: `${top10Pct.toFixed(1)}% Top 10`,
        plainText: `Top 10 wallets hold ${top10Pct.toFixed(1)}% of supply — reasonably distributed.`
      });
    }
  }

  // 5. Pool Age ("Brand-new launch or established?")
  const createdMs = topPool?.createdAt ? Date.parse(topPool.createdAt) : NaN;
  if (Number.isFinite(createdMs)) {
    const ageDays = Math.max(0, (nowMs - createdMs) / (1000 * 3600 * 24));
    if (ageDays < 2) {
      score -= 15;
      checks.push({
        id: 'age',
        title: 'Market Track Record',
        status: 'warn',
        badge: `${(ageDays * 24).toFixed(0)}h Old`,
        plainText: 'Brand-new trading pool (<48 hours old). Expect high volatility.'
      });
    } else {
      checks.push({
        id: 'age',
        title: 'Market Track Record',
        status: 'pass',
        badge: `${Math.round(ageDays)}d Old`,
        plainText: `Established market operating on-chain for ${Math.round(ageDays)} days.`
      });
    }
  }

  score = Math.max(0, Math.min(100, score));
  let rating = 'safe';
  let headline = 'Looks Healthy for Everyday Swaps';
  let summary = 'Strong pool depth and clean on-chain token controls verified via CoinGecko & Solana RPC.';

  if (score < 50 || freezeActive) {
    rating = 'risk';
    headline = 'High Risk — Read Warnings Before Buying';
    summary = 'One or more critical red flags detected (thin liquidity or active freeze permissions).';
  } else if (score < 80) {
    rating = 'caution';
    headline = 'Proceed Carefully — Minor Tradeoffs Noted';
    summary = 'Tradeable, though supply controls, concentration, or pool age require smaller sizing.';
  }

  return { score, rating, headline, summary, checks };
}

export function evaluateSwapFairness({ usdSpend, tokenPriceUsd, jupiterQuoteTokens, priceImpactPct = 0 }) {
  const spend = Number(usdSpend) || 0;
  const price = Number(tokenPriceUsd) || 0;
  const quoted = Number(jupiterQuoteTokens) || 0;
  const fairExpectedTokens = price > 0 ? spend / price : 0;
  const receivedUsd = quoted * price;
  const spreadPct = spend > 0 && receivedUsd > 0 ? ((spend - receivedUsd) / spend) * 100 : 0;

  let verdict = 'Fair Market Rate';
  if (Math.abs(spreadPct) > 3 || priceImpactPct > 3) {
    verdict = 'High Price Gap / Slippage';
  } else if (Math.abs(spreadPct) > 1 || priceImpactPct > 1) {
    verdict = 'Moderate Spread';
  }

  return {
    fairExpectedTokens,
    quotedTokens: quoted,
    receivedUsd,
    spreadPct,
    priceImpactPct,
    verdict
  };
}

export function buildSolanaPayUri({ recipient, amountTokens, splTokenMint, label = 'SolSafe Pay', memo = '' }) {
  const cleanRecipient = String(recipient || '').trim();
  if (!cleanRecipient) return '';
  const params = new URLSearchParams();
  if (Number(amountTokens) > 0) {
    params.set('amount', Number(amountTokens).toFixed(6).replace(/\.?0+$/, ''));
  }
  if (splTokenMint && splTokenMint !== 'So11111111111111111111111111111111111111112') {
    params.set('spl-token', splTokenMint);
  }
  if (label) params.set('label', label);
  if (memo) params.set('memo', memo);
  return `solana:${cleanRecipient}?${params.toString()}`;
}
