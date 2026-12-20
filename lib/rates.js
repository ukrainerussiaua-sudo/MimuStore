// Курсы: TON и USD(T) к гривне. Источник — «Сайт» (CoinGecko, обновляется раз в минуту) или «Свой» (вводится в админке).
import { setting } from './store.js';

const cache = { ton: 0, usd: 0, ts: 0 };
const MAX_AGE = 15 * 60_000;

export async function refresh() {
  try {
    const r = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=the-open-network,tether&vs_currencies=uah', { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    const ton = Number(j?.['the-open-network']?.uah), usd = Number(j?.tether?.uah);
    if (ton > 0) cache.ton = ton;
    if (usd > 0) cache.usd = usd;
    if (ton > 0 || usd > 0) cache.ts = Date.now();
  } catch (e) { console.warn('[rates] CoinGecko:', e.message); }
}
export const startRates = () => { refresh(); setInterval(refresh, 60_000).unref(); };
const fresh = () => Date.now() - cache.ts <= MAX_AGE;

/** Базовый курс ₴ за 1 TON. 0 = недоступен. */
export function tonBase() {
  const r = setting('rates');
  return r.ton_mode === 'manual' ? Math.max(0, Number(r.ton_manual) || 0) : (fresh() ? cache.ton : 0);
}
/** Курс зачисления: сколько ₴ клиент получает за 1 TON (база − скидка, по умолчанию −3 ₴). */
export function tonBuyRate() {
  const b = tonBase(), d = Math.abs(Number(setting('rates').ton_discount) || 0);
  return b > 0 && b - d > 0 ? Math.round((b - d) * 100) / 100 : 0;
}
/** Курс ₴ за 1 USD(T). 0 = недоступен. */
export function usdRate() {
  const r = setting('rates');
  return r.usd_mode === 'manual' ? Math.max(0, Number(r.usd_manual) || 0) : (fresh() ? cache.usd : 0);
}
export const ratesInfo = () => ({ ton_base: tonBase(), ton_buy: tonBuyRate(), usd: usdRate(), site_ton: cache.ton, site_usd: cache.usd, site_age_s: cache.ts ? Math.round((Date.now() - cache.ts) / 1000) : null });
