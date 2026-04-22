export type ProviderType = 'dex' | 'aggregator' | 'cex' | 'bridge';

export interface ProviderMeta {
  dot: string;
  text: string;
  ring: string;
  chart: string;
  type: ProviderType;
}

// Muted, professional palette — lower saturation, harmonious tones
export const PROVIDER_COLORS: Record<string, ProviderMeta> = {
  // Bridge / Intent — blues
  orda:       { dot: 'bg-blue-400',    text: 'text-blue-400',    ring: 'ring-blue-400/20 border-blue-400/30',    chart: '#60A5FA', type: 'bridge' },
  'li.fi':    { dot: 'bg-sky-400',     text: 'text-sky-400',     ring: 'ring-sky-400/20 border-sky-400/30',      chart: '#38BDF8', type: 'bridge' },

  // DEXs — warm tones
  uniswap:    { dot: 'bg-pink-400',    text: 'text-pink-400',    ring: 'ring-pink-400/20 border-pink-400/30',    chart: '#F472B6', type: 'dex' },
  sushiswap:  { dot: 'bg-rose-400',    text: 'text-rose-400',    ring: 'ring-rose-400/20 border-rose-400/30',    chart: '#FB7185', type: 'dex' },
  curve:      { dot: 'bg-red-400',     text: 'text-red-400',     ring: 'ring-red-400/20 border-red-400/30',      chart: '#F87171', type: 'dex' },
  'cow swap': { dot: 'bg-amber-300',   text: 'text-amber-300',   ring: 'ring-amber-300/20 border-amber-300/30',  chart: '#FCD34D', type: 'dex' },

  // Aggregators — greens/teals
  paraswap:   { dot: 'bg-indigo-400',  text: 'text-indigo-400',  ring: 'ring-indigo-400/20 border-indigo-400/30', chart: '#818CF8', type: 'aggregator' },
  kyberswap:  { dot: 'bg-emerald-400', text: 'text-emerald-400', ring: 'ring-emerald-400/20 border-emerald-400/30', chart: '#34D399', type: 'aggregator' },
  '1inch':    { dot: 'bg-orange-400',  text: 'text-orange-400',  ring: 'ring-orange-400/20 border-orange-400/30', chart: '#FB923C', type: 'aggregator' },
  '0x':       { dot: 'bg-yellow-400',  text: 'text-yellow-400',  ring: 'ring-yellow-400/20 border-yellow-400/30', chart: '#FACC15', type: 'aggregator' },
  openocean:  { dot: 'bg-teal-400',    text: 'text-teal-400',    ring: 'ring-teal-400/20 border-teal-400/30',    chart: '#2DD4BF', type: 'aggregator' },
  dodo:       { dot: 'bg-lime-400',    text: 'text-lime-400',    ring: 'ring-lime-400/20 border-lime-400/30',    chart: '#A3E635', type: 'aggregator' },

  // CEXs — neutral/cool tones
  binance:    { dot: 'bg-amber-400',   text: 'text-amber-400',   ring: 'ring-amber-400/20 border-amber-400/30',  chart: '#FBBF24', type: 'cex' },
  coinbase:   { dot: 'bg-blue-300',    text: 'text-blue-300',    ring: 'ring-blue-300/20 border-blue-300/30',    chart: '#93C5FD', type: 'cex' },
  kraken:     { dot: 'bg-violet-400',  text: 'text-violet-400',  ring: 'ring-violet-400/20 border-violet-400/30', chart: '#A78BFA', type: 'cex' },
  okx:        { dot: 'bg-gray-400',    text: 'text-gray-400',    ring: 'ring-gray-400/20 border-gray-400/30',    chart: '#9CA3AF', type: 'cex' },
  bybit:      { dot: 'bg-orange-300',  text: 'text-orange-300',  ring: 'ring-orange-300/20 border-orange-300/30', chart: '#FDBA74', type: 'cex' },
  'gate.io':  { dot: 'bg-green-400',   text: 'text-green-400',   ring: 'ring-green-400/20 border-green-400/30',  chart: '#4ADE80', type: 'cex' },
  htx:        { dot: 'bg-cyan-400',    text: 'text-cyan-400',    ring: 'ring-cyan-400/20 border-cyan-400/30',    chart: '#22D3EE', type: 'cex' },
  mexc:       { dot: 'bg-green-300',   text: 'text-green-300',   ring: 'ring-green-300/20 border-green-300/30',  chart: '#86EFAC', type: 'cex' },
};

const DEFAULT_META: ProviderMeta = {
  dot: 'bg-gray-500', text: 'text-gray-400', ring: 'ring-gray-500/20 border-gray-500/30', chart: '#6B7280', type: 'dex',
};

export function getProviderColor(provider: string): ProviderMeta {
  return PROVIDER_COLORS[provider.toLowerCase()] || DEFAULT_META;
}

export const TYPE_LABELS: Record<ProviderType, string> = {
  dex: 'DEX', aggregator: 'Aggregator', cex: 'CEX', bridge: 'Bridge',
};

export const TYPE_COLORS: Record<ProviderType, string> = {
  dex: 'text-white/30 bg-white/[0.04]',
  aggregator: 'text-white/30 bg-white/[0.04]',
  cex: 'text-white/30 bg-white/[0.04]',
  bridge: 'text-blue-400/60 bg-blue-400/[0.06]',
};
