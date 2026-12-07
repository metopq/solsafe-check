import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Copy,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  ShieldAlert,
  Wallet
} from 'lucide-react';
import {
  CONSUMER_PRESETS,
  fetchTokenHealth,
  fetchUsdcSwapQuote,
  getApiConfig,
  saveApiConfig
} from './lib/coingecko.js';
import {
  buildSolanaPayUri,
  evaluateSwapFairness,
  evaluateTokenSafety
} from './lib/safetyCheck.js';
import {
  connectConsumerWallet,
  fetchMintSafetyOnChain,
  fetchWalletBalance
} from './lib/solana.js';

function fmtUsd(n) {
  if (!Number.isFinite(n)) return '$0';
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
}

function fmtPrice(n) {
  if (!Number.isFinite(n) || n === 0) return '$0.00';
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(6)}`;
}

export default function App() {
  const [mintInput, setMintInput] = useState(CONSUMER_PRESETS[0].mint);
  const [selectedMint, setSelectedMint] = useState(CONSUMER_PRESETS[0].mint);

  const [health, setHealth] = useState(null);
  const [rpcMintInfo, setRpcMintInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [usdSpend, setUsdSpend] = useState(100);
  const [quoteData, setQuoteData] = useState(null);
  const [quoting, setQuoting] = useState(false);

  const [recipientWallet, setRecipientWallet] = useState('vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg');
  const [walletDigest, setWalletDigest] = useState(null);
  const [solPriceUsd, setSolPriceUsd] = useState(0);

  const [copiedId, setCopiedId] = useState('');
  const [showApiModal, setShowApiModal] = useState(false);
  const [apiCfg, setApiCfg] = useState(() => getApiConfig());

  async function inspectToken(mintToCheck) {
    const clean = String(mintToCheck || '').trim();
    if (!clean) return;
    setSelectedMint(clean);
    setLoading(true);
    setError('');
    try {
      const [cg, rpc] = await Promise.all([
        fetchTokenHealth(clean),
        fetchMintSafetyOnChain(clean)
      ]);
      setHealth(cg);
      setRpcMintInfo(rpc);

      if (clean === 'So11111111111111111111111111111111111111112' && cg?.tokenInfo?.priceUsd > 0) {
        setSolPriceUsd(cg.tokenInfo.priceUsd);
      }

      setQuoting(true);
      try {
        const q = await fetchUsdcSwapQuote({
          outputMint: clean,
          decimals: rpc?.decimals ?? 6,
          usdAmount: usdSpend
        });
        setQuoteData(q);
      } catch {
        setQuoteData(null);
      } finally {
        setQuoting(false);
      }
    } catch (err) {
      setError(err?.message || 'Could not inspect this Solana token.');
    } finally {
      setLoading(false);
    }
  }

  async function refreshFairQuote(newSpend) {
    setUsdSpend(newSpend);
    if (!selectedMint || !rpcMintInfo) return;
    setQuoting(true);
    try {
      const q = await fetchUsdcSwapQuote({
        outputMint: selectedMint,
        decimals: rpcMintInfo?.decimals ?? 6,
        usdAmount: newSpend
      });
      setQuoteData(q);
    } catch {
      setQuoteData(null);
    } finally {
      setQuoting(false);
    }
  }

  async function loadWalletDigest(addr) {
    try {
      const [bal, solCg] = await Promise.all([
        fetchWalletBalance(addr),
        solPriceUsd > 0
          ? Promise.resolve(solPriceUsd)
          : fetchTokenHealth('So11111111111111111111111111111111111111112')
              .then((x) => x.tokenInfo.priceUsd)
              .catch(() => 0)
      ]);
      if (solCg > 0) setSolPriceUsd(solCg);
      setWalletDigest({
        ...bal,
        usdValue: bal.sol * (solCg || solPriceUsd || 0)
      });
    } catch {
      // ignore invalid wallet string
    }
  }

  async function handleConnectWallet() {
    try {
      const key = await connectConsumerWallet();
      setRecipientWallet(key);
      await loadWalletDigest(key);
    } catch (err) {
      setError(err?.message || 'Wallet connection notice.');
    }
  }

  useEffect(() => {
    inspectToken(CONSUMER_PRESETS[0].mint);
    loadWalletDigest(recipientWallet);
  }, []);

  const safety = useMemo(
    () =>
      evaluateTokenSafety({
        tokenInfo: health?.tokenInfo,
        topPool: health?.topPool,
        rpcMintInfo
      }),
    [health, rpcMintInfo]
  );

  const fairness = useMemo(
    () =>
      evaluateSwapFairness({
        usdSpend,
        tokenPriceUsd: health?.tokenInfo?.priceUsd || 0,
        jupiterQuoteTokens: quoteData?.outTokens || 0,
        priceImpactPct: quoteData?.priceImpactPct || 0
      }),
    [usdSpend, health, quoteData]
  );

  const payUri = useMemo(
    () =>
      buildSolanaPayUri({
        recipient: recipientWallet,
        amountTokens: quoteData?.outTokens || fairness.fairExpectedTokens || 0,
        splTokenMint: selectedMint,
        label: `Pay with ${health?.tokenInfo?.symbol || 'SOL'}`,
        memo: `$${usdSpend} USD via SolSafe Check`
      }),
    [recipientWallet, quoteData, fairness, selectedMint, health, usdSpend]
  );

  function copyText(txt, id) {
    navigator.clipboard.writeText(txt);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1800);
  }

  return (
    <div className="wrap">
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'linear-gradient(135deg, #4f46e5, #059669)',
              display: 'grid',
              placeItems: 'center',
              color: '#fff',
              fontWeight: 800
            }}
          >
            <ShieldCheck size={22} />
          </div>
          <div>
            <div className="font-heading" style={{ fontSize: 19, fontWeight: 800, letterSpacing: '-0.02em' }}>
              SolSafe Check
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              Plain-English Pre-Swap Safety Check &amp; Solana Pay Price Helper
            </div>
          </div>
        </div>

        <div className="chip-row">
          <button className="btn" onClick={() => setShowApiModal(true)}>
            <Settings size={14} /> API ({apiCfg.mode})
          </button>
          <button className="btn btn-primary" onClick={handleConnectWallet}>
            <Wallet size={14} /> Connect Wallet
          </button>
        </div>
      </header>

      {/* Step 1: Pick or Paste Any Coin */}
      <section className="card" style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 10 }}>
          1. Pick a popular coin or paste any Solana token address before buying
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <div style={{ flex: 1, minWidth: 250 }}>
            <input
              className="input"
              value={mintInput}
              onChange={(e) => setMintInput(e.target.value)}
              placeholder="Paste Solana token address..."
            />
          </div>
          <button className="btn btn-primary" onClick={() => inspectToken(mintInput)} disabled={loading}>
            <Search size={15} /> {loading ? 'Checking...' : 'Check Safety'}
          </button>
        </div>

        <div className="chip-row">
          {CONSUMER_PRESETS.map((p) => (
            <button
              key={p.mint}
              className={`btn btn-pill ${selectedMint === p.mint ? 'active' : ''}`}
              onClick={() => {
                setMintInput(p.mint);
                inspectToken(p.mint);
              }}
            >
              {p.symbol} — {p.name}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="card" style={{ borderColor: '#fda4af', background: '#fff1f2', marginBottom: 16, color: '#9f1239' }}>
          <strong>Notice:</strong> {error}
        </div>
      )}

      {/* Step 2: Plain-English Verdict Banner */}
      <section className={`verdict-banner ${safety.rating === 'safe' ? 'verdict-safe' : safety.rating === 'caution' ? 'verdict-caution' : 'verdict-risk'}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1 }}>
          <div className="score-circle" style={{ color: safety.rating === 'safe' ? '#059669' : safety.rating === 'caution' ? '#d97706' : '#e11d48' }}>
            {loading ? '...' : safety.score}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="font-heading" style={{ fontSize: 18, fontWeight: 800 }}>
                {health?.tokenInfo?.name || 'Token'} ({health?.tokenInfo?.symbol || '...'})
              </span>
              <span style={{ fontSize: 14, fontWeight: 700, opacity: 0.85 }}>
                {fmtPrice(health?.tokenInfo?.priceUsd || 0)}
              </span>
            </div>
            <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 2 }}>{safety.headline}</div>
            <div style={{ fontSize: 12.5, opacity: 0.85 }}>{safety.summary}</div>
          </div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 12.5 }}>
          <div><strong>Main Pool Cash:</strong> {fmtUsd(health?.topPool?.reserveUsd || 0)}</div>
          <div><strong>24h Trading:</strong> {fmtUsd(health?.topPool?.volume24h || 0)}</div>
          {rpcMintInfo?.slot ? <div><strong>Verified Slot:</strong> #{rpcMintInfo.slot.toLocaleString()}</div> : null}
        </div>
      </section>

      {/* Step 3: 5 Plain-English Safety Checks */}
      <section className="card" style={{ marginBottom: 16 }}>
        <h2 className="font-heading" style={{ margin: '0 0 12px', fontSize: 16 }}>
          What We Checked For You (Zero Jargon)
        </h2>
        <div className="checklist">
          {safety.checks.map((c) => (
            <div className="check-item" key={c.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <strong style={{ fontSize: 13.5 }}>{c.title}</strong>
                <span className={`status-dot ${c.status === 'pass' ? 'dot-pass' : c.status === 'warn' ? 'dot-warn' : 'dot-fail'}`}>
                  {c.status === 'pass' ? <CheckCircle2 size={12} /> : c.status === 'warn' ? <AlertTriangle size={12} /> : <ShieldAlert size={12} />}
                  {c.badge}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{c.plainText}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Step 4: Fair Price & Solana Pay Request Link */}
      <div className="grid-2">
        <section className="card">
          <h3 className="font-heading" style={{ margin: '0 0 6px', fontSize: 15.5, display: 'flex', alignItems: 'center', gap: 7 }}>
            <ArrowRightLeft size={16} color="#4f46e5" /> Am I Getting a Fair Price?
          </h3>
          <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--muted)' }}>
            Compares live Jupiter swap output against CoinGecko&apos;s market rate so you avoid bad spreads.
          </p>

          <div className="chip-row" style={{ marginBottom: 10 }}>
            {[25, 100, 500].map((amt) => (
              <button
                key={amt}
                className={`btn btn-pill ${usdSpend === amt ? 'active' : ''}`}
                onClick={() => refreshFairQuote(amt)}
              >
                ${amt} USDC
              </button>
            ))}
          </div>

          <div style={{ padding: 14, borderRadius: 12, background: '#f8fafc', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span style={{ color: 'var(--muted)' }}>CoinGecko Market Est.:</span>
              <strong>{fairness.fairExpectedTokens.toLocaleString(undefined, { maximumFractionDigits: 2 })} {health?.tokenInfo?.symbol}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
              <span style={{ color: 'var(--muted)' }}>Live Jupiter Swap Quote:</span>
              <strong>{quoting ? 'Checking...' : `${fairness.quotedTokens.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${health?.tokenInfo?.symbol}`}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <span>Price Spread Check:</span>
              <strong style={{ color: fairness.verdict === 'Fair Market Rate' ? '#059669' : '#d97706' }}>
                {fairness.verdict} ({fairness.spreadPct.toFixed(2)}%)
              </strong>
            </div>
          </div>
        </section>

        <section className="card">
          <h3 className="font-heading" style={{ margin: '0 0 6px', fontSize: 15.5, display: 'flex', alignItems: 'center', gap: 7 }}>
            <QrCode size={16} color="#059669" /> Solana Pay Request &amp; Wallet Digest
          </h3>
          <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--muted)' }}>
            Request exact ${usdSpend} USD worth of {health?.tokenInfo?.symbol || 'SOL'} via any Solana Pay wallet.
          </p>

          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <input
              className="input"
              style={{ fontSize: 12.5, padding: '8px 10px' }}
              value={recipientWallet}
              onChange={(e) => setRecipientWallet(e.target.value)}
              placeholder="Recipient Solana wallet address"
            />
            <button className="btn" onClick={() => loadWalletDigest(recipientWallet)}>
              Check
            </button>
          </div>

          {walletDigest && (
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 10 }}>
              Wallet Balance: <strong>{walletDigest.sol.toFixed(3)} SOL</strong> ({fmtUsd(walletDigest.usdValue)}) • Verified Slot #{walletDigest.slot.toLocaleString()}
            </div>
          )}

          <div style={{ padding: 10, borderRadius: 10, background: '#f8fafc', border: '1px solid var(--border)', fontSize: 11.5, wordBreak: 'break-all', marginBottom: 10 }}>
            {payUri}
          </div>

          <button className="btn btn-primary" onClick={() => copyText(payUri, 'pay-uri')}>
            {copiedId === 'pay-uri' ? <Check size={14} /> : <Copy size={14} />} Copy Solana Pay Link
          </button>
        </section>
      </div>

      <footer className="footer">
        <div>
          Token prices, liquidity depth, and holder data powered by{' '}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            CoinGecko API
          </a>{' '}
          + Solana Mainnet JSON-RPC + Jupiter Swap v1.
        </div>
        <div>Solana Actions manifest: <code>actions.json</code></div>
      </footer>

      {showApiModal && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h3 className="font-heading" style={{ margin: '0 0 6px' }}>CoinGecko Data Source (Zero Bundled Keys)</h3>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--muted)' }}>
              Runs cleanly with keyless CoinGecko Onchain endpoints by default, or point to your off-device proxy.
            </p>
            <label style={{ display: 'flex', gap: 8, marginBottom: 8, fontSize: 13 }}>
              <input type="radio" checked={apiCfg.mode === 'keyless'} onChange={() => setApiCfg({ ...apiCfg, mode: 'keyless' })} />
              Keyless Public API (Default)
            </label>
            <label style={{ display: 'flex', gap: 8, marginBottom: 8, fontSize: 13 }}>
              <input type="radio" checked={apiCfg.mode === 'proxy'} onChange={() => setApiCfg({ ...apiCfg, mode: 'proxy' })} />
              Custom Off-Device Proxy URL
            </label>
            {apiCfg.mode === 'proxy' && (
              <input
                className="input"
                value={apiCfg.proxyUrl}
                onChange={(e) => setApiCfg({ ...apiCfg, proxyUrl: e.target.value })}
                placeholder="https://your-worker.workers.dev"
                style={{ marginBottom: 12 }}
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" onClick={() => setShowApiModal(false)}>Cancel</button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  saveApiConfig(apiCfg);
                  setShowApiModal(false);
                  inspectToken(selectedMint);
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
