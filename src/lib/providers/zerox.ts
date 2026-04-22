import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

const ETH_ADDRESS = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';

const CHAIN_PREFIX: Record<number, string> = {
  1: '',           // mainnet uses api.0x.org
  42161: 'arbitrum.', // arbitrum.api.0x.org
};

function getTokenAddress(token: { address: string; symbol: string }): string {
  if (token.symbol === 'ETH') return ETH_ADDRESS;
  return token.address;
}

export async function get0xQuote(
  route: TradeRoute
): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;

  const apiKey = process.env.ZEROX_API_KEY;
  if (!apiKey) return null; // Silently skip — API key optional

  const prefix = CHAIN_PREFIX[route.sourceChain.id];
  if (prefix === undefined) return null;

  const rawAmount = ethers.utils.parseUnits(
    route.inputAmount,
    route.sourceToken.decimals
  );

  const params = new URLSearchParams({
    sellToken: getTokenAddress(route.sourceToken),
    buyToken: getTokenAddress(route.destToken),
    sellAmount: rawAmount.toString(),
  });

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const res = await fetch(
      `https://${prefix}api.0x.org/swap/allowance-holder/price?${params}`,
      {
        headers: { '0x-api-key': apiKey },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (!res.ok) {
      console.error(`0x error (${res.status}):`, await res.text());
      return null;
    }

    const data = await res.json();
    const outputAmount =
      parseFloat(data.buyAmount) / Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);

    // Gas estimate from transaction object
    const gasUnits = parseInt(data.gas || data.estimatedGas || '0', 10);
    const gasUsd = gasUnits * 30 * 1e-9 * 2100;

    return {
      provider: '0x',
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
    console.error(`0x quote failed for ${route.id}:`, error);
    return null;
  }
}
