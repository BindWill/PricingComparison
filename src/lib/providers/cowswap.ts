import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

const ETH_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const WETH_MAINNET = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2';
const WETH_ARBITRUM = '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1';

const CHAIN_URL: Record<number, string> = {
  1: 'https://api.cow.fi/mainnet',
  42161: 'https://api.cow.fi/arbitrum_one',
};

// CoW Protocol needs actual token addresses (not ETH placeholder)
function getTokenAddress(
  token: { address: string; symbol: string },
  chainId: number
): string {
  if (token.symbol === 'ETH') {
    return chainId === 42161 ? WETH_ARBITRUM : WETH_MAINNET;
  }
  return token.address;
}

export async function getCowSwapQuote(
  route: TradeRoute
): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;

  const baseUrl = CHAIN_URL[route.sourceChain.id];
  if (!baseUrl) return null;

  const rawAmount = ethers.utils.parseUnits(
    route.inputAmount,
    route.sourceToken.decimals
  );

  const body = {
    sellToken: getTokenAddress(route.sourceToken, route.sourceChain.id),
    buyToken: getTokenAddress(route.destToken, route.sourceChain.id),
    from: '0x9b4CE9E8951Ca66e09B8C1d95eA736F277d81443',
    receiver: '0x9b4CE9E8951Ca66e09B8C1d95eA736F277d81443',
    sellAmountBeforeFee: rawAmount.toString(),
    kind: 'sell',
    partiallyFillable: false,
    signingScheme: 'eip712',
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(`${baseUrl}/api/v1/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      const errText = await res.text();
      // CoW often returns errors for unsupported pairs — don't spam logs
      if (res.status !== 400) {
        console.error(`CoW Swap error (${res.status}):`, errText);
      }
      return null;
    }

    const data = await res.json();
    const quote = data.quote;
    if (!quote) return null;

    const outputAmount =
      parseFloat(quote.buyAmount) / Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);

    // CoW uses intent-based batching — fee is in sell token
    const feeAmount =
      parseFloat(quote.feeAmount || '0') /
      Math.pow(10, route.sourceToken.decimals);
    // Rough USD conversion of the fee
    const gasUsd = feeAmount * (outputAmount / inputAmountNum);

    return {
      provider: 'cow swap',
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
    console.error(`CoW Swap quote failed for ${route.id}:`, error);
    return null;
  }
}
