import crypto from 'crypto';
import { TradeRoute, NormalizedQuote } from '../types';

const ORDA_API_URL = 'https://api.orda.network/v1';

// Use a well-known address with on-chain history for quoting
// (dummy/zero addresses cause the solver to hang)
const QUOTE_ADDRESS = '0x9b4CE9E8951Ca66e09B8C1d95eA736F277d81443';

/**
 * Canonicalize a JSON object by sorting keys alphabetically (recursive).
 * Per orda docs: "Object keys are sorted alphabetically, no whitespace between elements"
 */
function canonicalize(obj: unknown): unknown {
  if (typeof obj !== 'object' || obj === null) return obj;
  if (Array.isArray(obj)) return obj.map(canonicalize);
  return Object.keys(obj as Record<string, unknown>)
    .sort()
    .reduce((acc: Record<string, unknown>, key) => {
      acc[key] = canonicalize((obj as Record<string, unknown>)[key]);
      return acc;
    }, {});
}

/**
 * Generate HMAC-SHA256 signature of the canonicalized request body.
 * Per orda docs: signature = HMAC-SHA256(canonicalBody, clientSecret)
 * For GET requests with no body, sign an empty string.
 */
function createHmacSignature(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

export async function getOrdaQuote(
  route: TradeRoute
): Promise<NormalizedQuote | null> {
  const clientId = process.env.ORDA_API_KEY;
  const clientSecret = process.env.ORDA_API_SECRET;

  if (!clientId || !clientSecret) {
    console.error('Missing ORDA_API_KEY or ORDA_API_SECRET');
    return null;
  }

  const requestBody = {
    fromChain: String(route.sourceChain.id),
    fromToken: route.sourceToken.address,
    fromAddress: QUOTE_ADDRESS,
    intent: {
      method: 'fromAmount',
      value: formatAmount(route.inputAmount, route.sourceToken.decimals),
    },
    settlementDetails: {
      toChain: String(route.destChain.id),
      toToken: route.destToken.address,
      toAddress: QUOTE_ADDRESS,
    },
  };

  // Canonicalize: sort keys, no extra whitespace
  const canonicalBody = JSON.stringify(canonicalize(requestBody));
  const timestamp = Date.now().toString();
  const signature = createHmacSignature(canonicalBody, clientSecret);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000); // 30s — orda can be slow

    const response = await fetch(`${ORDA_API_URL}/quote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-client-id': clientId,
        'x-signature': signature,
        'x-timestamp': timestamp,
      },
      body: canonicalBody,
      signal: controller.signal,
    });

    clearTimeout(timeout);

    if (!response.ok) {
      const errText = await response.text();
      console.error(`orda API error (${response.status}):`, errText);
      return null;
    }

    const data = await response.json();
    const quote = data.quote;

    if (!quote) {
      console.error('orda: no quote in response', data);
      return null;
    }

    const fromDecimals =
      quote.fromToken?.decimals ?? route.sourceToken.decimals;
    const toDecimals = quote.toToken?.decimals ?? route.destToken.decimals;
    const fromAmount = parseTokenAmount(quote.fromAmount, fromDecimals);
    const toAmount = parseTokenAmount(quote.toAmount, toDecimals);

    let gasFeeUsd = 0;
    if (quote.fees?.gas?.amount) {
      const gasToken = (quote.fees.gas.token || '').toUpperCase();
      const gasAmount = parseFloat(quote.fees.gas.amount);

      // Determine correct decimals for the gas token (not the from/to token)
      const gasDecimals =
        gasToken === 'ETH' || gasToken === 'WETH' ? 18 :
        gasToken === 'USDC' || gasToken === 'USDT' ? 6 :
        gasToken === 'BTC' || gasToken === 'WBTC' ? 8 : 18;

      // Convert to human-readable amount
      const gasHuman = gasAmount / Math.pow(10, gasDecimals);

      // Convert to USD
      if (gasToken === 'USDC' || gasToken === 'USDT' || gasToken === 'DAI') {
        gasFeeUsd = gasHuman;
      } else if (gasToken === 'ETH' || gasToken === 'WETH') {
        const ethPrice = quote.fromToken?.price || quote.toToken?.price || 2100;
        gasFeeUsd = gasHuman * ethPrice;
      } else {
        // Use whichever token price is available
        const price = quote.fromToken?.price || quote.toToken?.price || 1;
        gasFeeUsd = gasHuman * price;
      }
    }

    return {
      provider: 'orda',
      sourceChain: route.sourceChain.name,
      destChain: route.destChain.name,
      sourceToken: route.sourceToken.symbol,
      destToken: route.destToken.symbol,
      inputAmount: fromAmount.toString(),
      outputAmount: toAmount.toString(),
      gasEstimateUsd: gasFeeUsd,
      effectiveRate: fromAmount > 0 ? toAmount / fromAmount : 0,
      timestamp: Date.now(),
    };
  } catch (error) {
    console.error('orda quote fetch failed:', error);
    return null;
  }
}

function formatAmount(humanAmount: string, decimals: number): string {
  const parts = humanAmount.split('.');
  const whole = parts[0];
  const frac = (parts[1] || '').padEnd(decimals, '0').slice(0, decimals);
  return (BigInt(whole) * BigInt(10 ** decimals) + BigInt(frac)).toString();
}

function parseTokenAmount(rawAmount: string, decimals: number): number {
  return parseInt(rawAmount, 10) / Math.pow(10, decimals);
}
