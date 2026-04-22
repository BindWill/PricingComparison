import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

const ETH_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const CHAIN_SLUG: Record<number, string> = { 1: 'eth', 42161: 'arbitrum', 8453: 'base', 10: 'optimism', 137: 'polygon' };

function getTokenAddress(token: { address: string; symbol: string }): string {
  if (token.symbol === 'ETH') return ETH_ADDRESS;
  return token.address;
}

export async function getOpenOceanQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;
  const chain = CHAIN_SLUG[route.sourceChain.id];
  if (!chain) return null;

  const rawAmount = ethers.utils.parseUnits(route.inputAmount, route.sourceToken.decimals);
  const params = new URLSearchParams({
    inTokenAddress: getTokenAddress(route.sourceToken),
    outTokenAddress: getTokenAddress(route.destToken),
    amount: ethers.utils.formatUnits(rawAmount, route.sourceToken.decimals),
    gasPrice: '5',
    slippage: '1',
  });

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch(`https://open-api.openocean.finance/v3/${chain}/quote?${params}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.code !== 200 || !data.data) return null;

    const outputAmount = parseFloat(data.data.outAmount) / Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);
    const gasUsd = parseFloat(data.data.estimatedGas || '0') * 30 * 1e-9 * 2100;

    return {
      provider: 'openocean', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: Math.round(gasUsd * 100) / 100,
      effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0, timestamp: Date.now(),
    };
  } catch { return null; }
}
