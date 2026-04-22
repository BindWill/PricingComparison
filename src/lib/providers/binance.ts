import { TradeRoute, NormalizedQuote } from '../types';

// Map our token pair → Binance symbol + whether our source is the quote currency
// Binance pairs are BASE/QUOTE — e.g., ETHUSDC means price = how many USDC per ETH
const PAIR_CONFIG: Record<string, { symbol: string; invert: boolean }> = {
  'ETH-USDC': { symbol: 'ETHUSDC', invert: false },   // ETH→USDC: multiply by price
  'USDC-ETH': { symbol: 'ETHUSDC', invert: true },     // USDC→ETH: divide by price
  'ETH-USDT': { symbol: 'ETHUSDT', invert: false },
  'USDT-ETH': { symbol: 'ETHUSDT', invert: true },
  'WBTC-USDC': { symbol: 'BTCUSDC', invert: false },
  'USDC-WBTC': { symbol: 'BTCUSDC', invert: true },
  'USDC-USDT': { symbol: 'USDCUSDT', invert: false },
  'USDT-USDC': { symbol: 'USDCUSDT', invert: true },
  'LINK-USDC': { symbol: 'LINKUSDC', invert: false },
  'USDC-LINK': { symbol: 'LINKUSDC', invert: true },
  'ARB-USDC': { symbol: 'ARBUSDC', invert: false },
  'USDC-ARB': { symbol: 'ARBUSDC', invert: true },
  'OP-USDC': { symbol: 'OPUSDC', invert: false },
  'USDC-OP': { symbol: 'OPUSDC', invert: true },
  'DAI-USDC': { symbol: 'DAIUSDT', invert: false },
  'USDC-DAI': { symbol: 'DAIUSDT', invert: true },
};

export async function getBinanceQuote(route: TradeRoute): Promise<NormalizedQuote | null> {
  if (route.sourceChain.id !== route.destChain.id) return null;

  const pairKey = `${route.sourceToken.symbol}-${route.destToken.symbol}`;
  const config = PAIR_CONFIG[pairKey];
  if (!config) return null;

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(`https://api.binance.com/api/v3/ticker/bookTicker?symbol=${config.symbol}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const data = await res.json();

    const inputAmountNum = parseFloat(route.inputAmount);
    const bidPrice = parseFloat(data.bidPrice);
    const askPrice = parseFloat(data.askPrice);
    if (!bidPrice || !askPrice || bidPrice <= 0 || askPrice <= 0) return null;

    const outputAmount = config.invert
      ? inputAmountNum / askPrice
      : inputAmountNum * bidPrice;
    if (!isFinite(outputAmount) || outputAmount <= 0) return null;
    const effectiveRate = inputAmountNum > 0 ? outputAmount / inputAmountNum : 0;

    return {
      provider: 'binance', sourceChain: route.sourceChain.name, destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol, destToken: route.destToken.symbol,
      inputAmount: inputAmountNum.toString(), outputAmount: outputAmount.toString(),
      gasEstimateUsd: 0, effectiveRate, timestamp: Date.now(),
    };
  } catch { return null; }
}
