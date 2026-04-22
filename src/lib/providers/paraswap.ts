import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

const ETH_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';

const CHAIN_NAME: Record<number, number> = {
  1: 1, 42161: 42161, 8453: 8453, 10: 10, 137: 137,
};

function getTokenAddress(token: { address: string; symbol: string }): string {
  if (token.symbol === 'ETH') return ETH_ADDRESS;
  return token.address;
}

export async function getParaswapQuote(
  route: TradeRoute
): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;

  const network = CHAIN_NAME[route.sourceChain.id];
  if (!network) return null;

  const rawAmount = ethers.utils.parseUnits(
    route.inputAmount,
    route.sourceToken.decimals
  );

  const params = new URLSearchParams({
    srcToken: getTokenAddress(route.sourceToken),
    destToken: getTokenAddress(route.destToken),
    amount: rawAmount.toString(),
    srcDecimals: String(route.sourceToken.decimals),
    destDecimals: String(route.destToken.decimals),
    side: 'SELL',
    network: String(network),
  });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(
      `https://apiv5.paraswap.io/prices/?${params}`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);

    if (!res.ok) {
      console.error(`Paraswap error (${res.status}):`, await res.text());
      return null;
    }

    const data = await res.json();
    const pr = data.priceRoute;
    if (!pr) return null;

    const outputAmount =
      parseFloat(pr.destAmount) / Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);
    const gasUsd = parseFloat(pr.gasCostUSD || '0');

    return {
      provider: 'paraswap',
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
    console.error(`Paraswap quote failed for ${route.id}:`, error);
    return null;
  }
}
