import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

const ETH_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const CHAIN_ID_MAP: Record<number, number> = { 1: 1, 42161: 42161 };

function getTokenAddress(token: { address: string; symbol: string }): string {
  if (token.symbol === 'ETH') return ETH_ADDRESS;
  return token.address;
}

export async function getDodoQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;
  const chainId = CHAIN_ID_MAP[route.sourceChain.id];
  if (!chainId) return null;

  const rawAmount = ethers.utils.parseUnits(route.inputAmount, route.sourceToken.decimals);
  const params = new URLSearchParams({
    fromTokenAddress: getTokenAddress(route.sourceToken),
    toTokenAddress: getTokenAddress(route.destToken),
    fromAmount: rawAmount.toString(),
    slippage: '1',
    chainId: String(chainId),
    rpc: `https://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY || ''}`,
  });

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(`https://api.dodoex.io/route/evm/quote?${params}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== 200 || !data.data) return null;

    const outputAmount = parseFloat(data.data.resAmount || '0');
    const inputAmountNum = parseFloat(route.inputAmount);
    const gasUsd = parseFloat(data.data.priceImpact || '0');

    return {
      provider: 'dodo', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: Math.abs(gasUsd), effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0,
      timestamp: Date.now(),
    };
  } catch { return null; }
}
