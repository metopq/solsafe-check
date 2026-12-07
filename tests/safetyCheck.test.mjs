import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateTokenSafety,
  evaluateSwapFairness,
  buildSolanaPayUri
} from '../src/lib/safetyCheck.js';

test('evaluateTokenSafety flags freeze authority and shallow liquidity in plain English', () => {
  const risky = evaluateTokenSafety({
    tokenInfo: { top10HolderPct: 75 },
    topPool: { reserveUsd: 4000, createdAt: '2026-12-07T08:00:00Z' },
    rpcMintInfo: { address: 'mint1', freezeAuthority: 'Auth111', mintAuthority: 'Auth111' },
    nowMs: Date.parse('2026-12-07T12:00:00Z')
  });

  assert.equal(risky.rating, 'risk');
  assert.ok(risky.score < 50);
  assert.ok(risky.checks.some((c) => c.id === 'freeze' && c.status === 'fail'));

  const healthy = evaluateTokenSafety({
    tokenInfo: { top10HolderPct: 32 },
    topPool: { reserveUsd: 1500000, createdAt: '2025-05-01T00:00:00Z' },
    rpcMintInfo: { address: 'mint2', freezeAuthority: null, mintAuthority: null },
    nowMs: Date.parse('2026-12-07T12:00:00Z')
  });

  assert.equal(healthy.rating, 'safe');
  assert.equal(healthy.score, 100);
});

test('evaluateSwapFairness and buildSolanaPayUri compute consumer quote spread & Solana Pay URI', () => {
  const fair = evaluateSwapFairness({
    usdSpend: 100,
    tokenPriceUsd: 0.25,
    jupiterQuoteTokens: 398,
    priceImpactPct: 0.1
  });
  assert.equal(fair.fairExpectedTokens, 400);
  assert.equal(fair.verdict, 'Fair Market Rate');

  const uri = buildSolanaPayUri({
    recipient: 'vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg',
    amountTokens: 398.125,
    splTokenMint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    label: 'Coffee Shop'
  });
  assert.ok(uri.startsWith('solana:vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg?'));
  assert.ok(uri.includes('spl-token=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'));
});
