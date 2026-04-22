import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

// Uniswap V3 Quoter V2 contract addresses
const QUOTER_V2_ADDRESS = '0x61fFE014bA17989E743c5F6cB21bF9697530B21e';

// Quoter V2 ABI (just the quoteExactInputSingle function)
const QUOTER_V2_ABI = [
  'function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96)) external returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)',
];

// Common fee tiers to try
const FEE_TIERS = [500, 3000, 10000]; // 0.05%, 0.3%, 1%

const SUPPORTED_CHAINS = new Set([1, 42161, 8453, 10, 137]);

function getRpcUrl(chainId: number): string {
  const alchemyKey = process.env.ALCHEMY_API_KEY;
  if (!alchemyKey) throw new Error('Missing ALCHEMY_API_KEY');
  const networkMap: Record<number, string> = {
    1: `https://eth-mainnet.g.alchemy.com/v2/${alchemyKey}`,
    42161: `https://arb-mainnet.g.alchemy.com/v2/${alchemyKey}`,
    8453: `https://base-mainnet.g.alchemy.com/v2/${alchemyKey}`,
    10: `https://opt-mainnet.g.alchemy.com/v2/${alchemyKey}`,
    137: `https://polygon-mainnet.g.alchemy.com/v2/${alchemyKey}`,
  };
  return networkMap[chainId] || '';
}

/**
 * Custom provider that uses native fetch (avoids ethers v5 referrer bug)
 */
async function rpcCall(url: string, method: string, params: any[]): Promise<any> {
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: Date.now(),
    method,
    params,
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: controller.signal,
  });
  clearTimeout(timeout);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
}

async function getQuoteFromQuoter(
  rpcUrl: string,
  tokenIn: string,
  tokenOut: string,
  amountIn: string,
  fee: number
): Promise<{ amountOut: string; gasEstimate: string } | null> {
  const iface = new ethers.utils.Interface(QUOTER_V2_ABI);
  const calldata = iface.encodeFunctionData('quoteExactInputSingle', [
    {
      tokenIn,
      tokenOut,
      amountIn,
      fee,
      sqrtPriceLimitX96: 0,
    },
  ]);

  try {
    const result = await rpcCall(rpcUrl, 'eth_call', [
      { to: QUOTER_V2_ADDRESS, data: calldata },
      'latest',
    ]);
    const decoded = iface.decodeFunctionResult('quoteExactInputSingle', result);
    return {
      amountOut: decoded.amountOut.toString(),
      gasEstimate: decoded.gasEstimate.toString(),
    };
  } catch {
    return null;
  }
}

export async function getUniswapQuote(
  route: TradeRoute
): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) {
    console.log(`Uniswap: skipping cross-chain route ${route.id}`);
    return null;
  }

  if (!SUPPORTED_CHAINS.has(route.sourceChain.id)) {
    return null;
  }

  const rpcUrl = getRpcUrl(route.sourceChain.id);
  if (!rpcUrl) return null;

  try {
    const rawInput = ethers.utils.parseUnits(
      route.inputAmount,
      route.sourceToken.decimals
    );

    // Try each fee tier, pick the best output
    let bestResult: { amountOut: string; gasEstimate: string } | null = null;

    const results = await Promise.all(
      FEE_TIERS.map((fee) =>
        getQuoteFromQuoter(
          rpcUrl,
          route.sourceToken.address,
          route.destToken.address,
          rawInput.toString(),
          fee
        )
      )
    );

    for (const result of results) {
      if (result && (!bestResult || BigInt(result.amountOut) > BigInt(bestResult.amountOut))) {
        bestResult = result;
      }
    }

    if (!bestResult) {
      console.error('Uniswap: no pool found for', route.id);
      return null;
    }

    const outputAmount =
      parseFloat(bestResult.amountOut) /
      Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);

    // Estimate gas cost in USD (rough: gasEstimate * ~30 gwei * ETH price)
    // For simplicity, use a fixed estimate
    const gasUnits = parseInt(bestResult.gasEstimate, 10);
    const gasUsd = (gasUnits * 30 * 1e-9 * 2000); // ~$2000 ETH, ~30 gwei

    return {
      provider: 'uniswap',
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
    console.error(`Uniswap quote failed for ${route.id}:`, error);
    return null;
  }
}
