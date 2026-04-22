import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

const ETH_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';

function getTokenAddress(token: { address: string; symbol: string }): string {
  if (token.symbol === 'ETH') return ETH_ADDRESS;
  return token.address;
}

export async function get1inchQuote(
  route: TradeRoute
): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;

  const apiKey = process.env.ONEINCH_API_KEY;
  if (!apiKey) return null; // Silently skip — API key optional

  const rawAmount = ethers.utils.parseUnits(
    route.inputAmount,
    route.sourceToken.decimals
  );

  const params = new URLSearchParams({
    src: getTokenAddress(route.sourceToken),
    dst: getTokenAddress(route.destToken),
    amount: rawAmount.toString(),
  });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(
      `https://api.1inch.dev/swap/v6.0/${route.sourceChain.id}/quote?${params}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (!res.ok) {
      console.error(`1inch error (${res.status}):`, await res.text());
      return null;
    }

    const data = await res.json();
    const outputAmount =
      parseFloat(data.dstAmount) / Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);

    // Gas estimate: estimatedGas * gasPrice / 1e18 * ~ETH price
    const gasUnits = parseInt(data.gas || '0', 10);
    const gasUsd = gasUnits * 30 * 1e-9 * 2100; // rough estimate

    return {
      provider: '1inch',
      sourceChain: route.sourceChain.name,
      destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol,
      destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(),
      outputAmount: outputAmount.toString(),
      gasEstimateUsd: Math.round(gasUsd * 100) / 100,
      effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0,
      timestamp: Date.now(),
    };
  } catch (error) {
    console.error(`1inch quote failed for ${route.id}:`, error);
    return null;
  }
}
