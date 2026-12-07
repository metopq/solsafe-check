// Solana Mainnet JSON-RPC mint & wallet safety verifier

const DEFAULT_RPC_URL = import.meta.env.VITE_SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com';

async function rpcCall(method, params = []) {
  const res = await fetch(DEFAULT_RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  });
  if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || 'Solana RPC error');
  return j.result;
}

export async function fetchMintSafetyOnChain(mintAddress) {
  const infoRes = await rpcCall('getAccountInfo', [mintAddress, { encoding: 'jsonParsed' }]);
  const parsedInfo = infoRes?.value?.data?.parsed?.info || {};
  return {
    address: mintAddress,
    slot: infoRes?.context?.slot || 0,
    decimals: parsedInfo?.decimals ?? 6,
    mintAuthority: parsedInfo?.mintAuthority || null,
    freezeAuthority: parsedInfo?.freezeAuthority || null
  };
}

export async function fetchWalletBalance(walletAddress) {
  const bal = await rpcCall('getBalance', [walletAddress]);
  return {
    address: walletAddress,
    slot: bal?.context?.slot || 0,
    sol: (Number(bal?.value) || 0) / 1e9
  };
}

export async function connectConsumerWallet() {
  const provider = window?.phantom?.solana || window?.solflare || window?.solana;
  if (!provider) {
    throw new Error('No browser wallet detected — enter any public Solana wallet address below to preview.');
  }
  const resp = await provider.connect();
  const key = resp?.publicKey?.toString?.() || provider?.publicKey?.toString?.();
  if (!key) throw new Error('Wallet connection cancelled.');
  return key;
}
