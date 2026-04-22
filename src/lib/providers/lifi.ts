import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

const ETH_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';

function getTokenAddress(token: { address: string; symbol: string }): string {
  if (token.symbol === 'ETH') return ETH_ADDRESS;
  return token.address;
}

export async function getLifiQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  const rawAmount = ethers.utils.parseUnits(route.inputAmount, route.sourceToken.decimals);

  const params = new URLSearchParams({
    fromChain: String(route.sourceChain.id),
    toChain: String(route.destChain.id),
    fromToken: getTokenAddress(route.sourceToken),
    toToken: getTokenAddress(route.destToken),
    fromAmount: rawAmount.toString(),
    fromAddress: '0x9b4CE9E8951Ca66e09B8C1d95eA736F277d81443',
  });

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(`https://li.quest/v1/quote?${params}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();

    const estimate = data.estimate;
    if (!estimate) return null;

    const outputAmount = parseFloat(estimate.toAmount) / Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);
    const gasCosts = estimate.gasCosts || [];
    const gasUsd = gasCosts.reduce((sum: number, g: any) => sum + parseFloat(g.amountUSD || '0'), 0);

    return {
      provider: 'li.fi', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: Math.round(gasUsd * 100) / 100,
      effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0, timestamp: Date.now(),
    };
  } catch { return null; }
}
