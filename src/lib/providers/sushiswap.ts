import { ethers } from 'ethers';
import { TradeRoute, NormalizedQuote } from '../types';

// SushiSwap uses the same Uniswap V3 Quoter V2 interface but at different addresses
const QUOTER_V2: Record<number, string> = {
  1: '0x64e8802FE490fa7cc61d3c28aD9ee37E6571571f',    // SushiSwap V3 Quoter on Ethereum
  42161: '0x0524E833cCD057e4d7A296e3aaAb9f7675964Ce1', // SushiSwap V3 Quoter on Arbitrum
};

const QUOTER_ABI = [
  'function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96)) external returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)',
];

const FEE_TIERS = [500, 3000, 10000];

function getRpcUrl(chainId: number): string {
  const key = process.env.ALCHEMY_API_KEY;
  if (!key) return '';
  const m: Record<number, string> = {
    1: `https://eth-mainnet.g.alchemy.com/v2/${key}`,
    42161: `https://arb-mainnet.g.alchemy.com/v2/${key}`,
  };
  return m[chainId] || '';
}

export async function getSushiswapQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;
  const quoterAddr = QUOTER_V2[route.sourceChain.id];
  if (!quoterAddr) return null;
  const rpcUrl = getRpcUrl(route.sourceChain.id);
  if (!rpcUrl) return null;

  const rawInput = ethers.utils.parseUnits(route.inputAmount, route.sourceToken.decimals);
  const iface = new ethers.utils.Interface(QUOTER_ABI);

  try {
    const results = await Promise.all(
      FEE_TIERS.map(async (fee) => {
        const calldata = iface.encodeFunctionData('quoteExactInputSingle', [{
          tokenIn: route.sourceToken.address, tokenOut: route.destToken.address,
          amountIn: rawInput.toString(), fee, sqrtPriceLimitX96: 0,
        }]);
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 10000);
        try {
          const res = await fetch(rpcUrl, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'eth_call', params: [{ to: quoterAddr, data: calldata }, 'latest'] }),
            signal: ctrl.signal,
          });
          clearTimeout(t);
          const json = await res.json();
          if (json.error || !json.result || json.result === '0x') return null;
          const decoded = iface.decodeFunctionResult('quoteExactInputSingle', json.result);
          return { amountOut: decoded.amountOut.toString(), gasEstimate: decoded.gasEstimate.toString() };
        } catch { clearTimeout(t); return null; }
      })
    );

    let best: { amountOut: string; gasEstimate: string } | null = null;
    for (const r of results) {
      if (r && (!best || BigInt(r.amountOut) > BigInt(best.amountOut))) best = r;
    }
    if (!best) return null;

    const outputAmount = parseFloat(best.amountOut) / Math.pow(10, route.destToken.decimals);
    const inputAmountNum = parseFloat(route.inputAmount);
    const gasUsd = parseInt(best.gasEstimate, 10) * 30 * 1e-9 * 2100;

    return {
      provider: 'sushiswap', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: Math.round(gasUsd * 100) / 100,
      effectiveRate: inputAmountNum > 0 ? outputAmount / inputAmountNum : 0, timestamp: Date.now(),
    };
  } catch { return null; }
}
