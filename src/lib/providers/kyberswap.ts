import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

const ETH_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';

const CHAIN_SLUG: Record<number, string> = {
  1: 'ethereum',
  42161: 'arbitrum',
  8453: 'base',
  10: 'optimism',
  137: 'polygon',
};

function getTokenAddress(token: { address: string; symbol: string }): string {
  if (token.symbol === 'ETH') return ETH_ADDRESS;
  return token.address;
}

export async function getKyberswapQuote(
  route: TradeRoute
): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;

  const chain = CHAIN_SLUG[route.sourceChain.id];
  if (!chain) return null;

  const rawAmount = ethers.utils.parseUnits(
    route.inputAmount,
    route.sourceToken.decimals
  );

  const params = new URLSearchParams({
    tokenIn: getTokenAddress(route.sourceToken),
    tokenOut: getTokenAddress(route.destToken),
    amountIn: rawAmount.toString(),
  });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(
      `https://aggregator-api.kyberswap.com/${chain}/api/v1/routes?${params}`,
      {
        headers: { 'x-client-id': 'orda-compare' },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (!res.ok) {
      console.error(`KyberSwap error (${res.status}):`, await res.text());
      return null;
    }

    const data = await res.json();
    const summary = data.data?.routeSummary;
    if (!summary) return null;

    const outputAmount =
      parseFloat(summary.amountOut) / Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);
    const gasUsd = parseFloat(summary.gasUsd || data.data?.gasUsd || '0');

    return {
      provider: 'kyberswap',
      sourceChain: route.sourceChain.name,
      destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol,
      destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(),
      outputAmount: outputAmount.toString(),
      gasEstimateUsd: gasUsd,
      effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0,
      timestamp: Date.now(),
    };
  } catch (error) {
    console.error(`KyberSwap quote failed for ${route.id}:`, error);
    return null;
  }
}
