import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

// Curve 3pool and stablecoin pool addresses
const CURVE_POOLS: Record<string, { address: string; coins: string[]; decimals: number[] }> = {
  // 3pool: DAI/USDC/USDT
  'USDC-USDT': {
    address: '0xbEbc44782C7dB0a1A60Cb6fe97d0b483032FF1C7',
    coins: ['0x6B175474E89094C44Da98b954EedeAC495271d0F', '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', '0xdAC17F958D2ee523a2206206994597C13D831ec7'],
    decimals: [18, 6, 6],
  },
};

const GET_DY_ABI = ['function get_dy(int128 i, int128 j, uint256 dx) view returns (uint256)'];

function getRpcUrl(chainId: number): string {
  const key = process.env.ALCHEMY_API_KEY;
  if (!key) return '';
  if (chainId === 1) return `https://eth-mainnet.g.alchemy.com/v2/${key}`;
  return '';
}

export async function getCurveQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;
  if (route.sourceChain.id !== 1) return null; // Curve pools mainly on mainnet

  const pairKey = `${route.sourceToken.symbol}-${route.destToken.symbol}`;
  const reversePairKey = `${route.destToken.symbol}-${route.sourceToken.symbol}`;
  const pool = CURVE_POOLS[pairKey] || CURVE_POOLS[reversePairKey];
  if (!pool) return null;

  const rpcUrl = getRpcUrl(route.sourceChain.id);
  if (!rpcUrl) return null;

  // Find coin indices
  const srcAddr = route.sourceToken.address.toLowerCase();
  const dstAddr = route.destToken.address.toLowerCase();
  const i = pool.coins.findIndex(c => c.toLowerCase() === srcAddr);
  const j = pool.coins.findIndex(c => c.toLowerCase() === dstAddr);
  if (i === -1 || j === -1) return null;

  const rawInput = ethers.utils.parseUnits(route.inputAmount, route.sourceToken.decimals);
  const iface = new ethers.utils.Interface(GET_DY_ABI);
  const calldata = iface.encodeFunctionData('get_dy', [i, j, rawInput.toString()]);

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(rpcUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'eth_call', params: [{ to: pool.address, data: calldata }, 'latest'] }),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const json = await res.json();
    if (json.error || !json.result || json.result === '0x') return null;

    const decoded = iface.decodeFunctionResult('get_dy', json.result);
    const outputAmount = parseFloat(decoded[0].toString()) / Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);

    return {
      provider: 'curve', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: 3.50, // Curve swaps ~120k gas
      effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0, timestamp: Date.now(),
    };
  } catch { return null; }
}
