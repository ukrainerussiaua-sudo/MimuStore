// Fragment.com: покупка Telegram Stars и подарок Premium (всегда анонимно). Порт fragment.py.
import * as ton from './ton.js';
const BASE = 'https://fragment.com';
const UA = process.env.FRAGMENT_USER_AGENT || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
export const STARS_MIN = 50, STARS_MAX = 100000, PREMIUM_MONTHS = [3, 6, 12];
export class FragmentError extends Error {}      // до отправки TON — можно вернуть деньги
export class RecipientError extends FragmentError {}
export class FragmentUncertain extends Error {}  // TON мог уйти

export const configured = () => !!(process.env.FRAGMENT_STEL_SSID && process.env.FRAGMENT_STEL_TOKEN && process.env.FRAGMENT_STEL_TON_TOKEN && ton.mnemonicSet());
export const normalizeUsername = t => { let u = String(t || '').trim().replace(/^@/, '').replace(/^https:\/\/t\.me\//, ''); return /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(u) ? u : null; };

const cookie = () => Object.entries({ stel_dt: process.env.FRAGMENT_STEL_DT || '-180', stel_ssid: process.env.FRAGMENT_STEL_SSID, stel_token: process.env.FRAGMENT_STEL_TOKEN, stel_ton_token: process.env.FRAGMENT_STEL_TON_TOKEN }).map(([k, v]) => `${k}=${v}`).join('; ');
const H = () => ({ 'User-Agent': UA, Cookie: cookie(), 'Accept-Language': 'en-US,en;q=0.9' });
const apiCache = {};
async function apiPath(page) {
  const c = apiCache[page]; if (c && Date.now() - c.t < 600_000) return c.p;
  const html = await (await fetch(BASE + page, { headers: H(), signal: AbortSignal.timeout(30000) })).text();
  const m = /"apiUrl"\s*:\s*"([^"]+)"/.exec(html);
  if (!m) throw new FragmentError('Fragment: не нашёл apiUrl (сессия устарела или сайт изменился)');
  const p = m[1].replace(/\\\//g, '/'); apiCache[page] = { p, t: Date.now() }; return p;
}
async function call(page, method, params = {}) {
  const path = await apiPath(page);
  const body = new URLSearchParams({ method }); for (const [k, v] of Object.entries(params)) if (v != null) body.set(k, String(v));
  let r, txt;
  try { r = await fetch(BASE + path, { method: 'POST', headers: { ...H(), 'X-Requested-With': 'XMLHttpRequest', Origin: BASE, Referer: BASE + page, 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(30000) }); txt = await r.text(); }
  catch (e) { throw new FragmentError(`Fragment ${method}: сеть: ${e.message}`); }
  if (r.status >= 400) throw new FragmentError(`Fragment ${method}: HTTP ${r.status}`);
  try { return JSON.parse(txt); } catch { delete apiCache[page]; throw new FragmentError(`Fragment ${method}: ответ не JSON`); }
}
const KINDS = { stars: ['/stars/buy', 'searchStarsRecipient', 'initBuyStarsRequest', 'getBuyStarsLink', 'quantity'], premium: ['/premium/gift', 'searchPremiumGiftRecipient', 'initGiftPremiumRequest', 'getGiftPremiumLink', 'months'] };

async function search(kind, username, qty) {
  const [page, ms, , , q] = KINDS[kind];
  const js = await call(page, ms, { query: username, [q]: qty });
  if (!js.found?.recipient) throw new RecipientError(js.error || 'Пользователь не найден');
  return js.found;
}
export async function checkRecipient(kind, username, qty) {
  if (!configured()) throw new FragmentError('Fragment не настроен');
  return search(kind, username, qty);
}
async function tonconnect() {
  const w = await ton.wallet();
  return [JSON.stringify({ address: w.raw, chain: '-239', walletStateInit: w.stateInit, publicKey: w.publicKeyHex }),
    JSON.stringify({ platform: 'linux', appName: 'Tonkeeper', appVersion: '4.0.0', maxProtocolVersion: 2, features: [{ name: 'SendTransaction', maxMessages: 4 }] })];
}
async function buy(kind, username, qty) {
  if (!configured()) throw new FragmentError('Fragment не настроен');
  const [page, , mi, ml, q] = KINDS[kind];
  const found = await search(kind, username, qty);
  const init = await call(page, mi, { recipient: found.recipient, [q]: qty, payment_method: 'ton' });
  if (!init.req_id) throw new FragmentError(`Fragment ${mi}: нет req_id`);
  let acc, dev; try { [acc, dev] = await tonconnect(); } catch (e) { throw new FragmentError(e.message); }
  let link = await call(page, ml, { id: init.req_id, show_sender: 0, transaction: 1, account: acc, device: dev });
  if (!link.transaction?.messages?.length) { const l2 = await call(page, ml, { id: init.req_id, show_sender: 0, transaction: 1 }); if (l2.transaction?.messages?.length) link = l2; }
  const tx = link.transaction;
  if (!tx?.messages?.length) throw new FragmentError(`Fragment ${ml}: нет транзакции: ${link.error || JSON.stringify(link).slice(0, 200)} (возможно, cookies устарели)`);
  if (tx.validUntil && Number(tx.validUntil) < Date.now() / 1000 + 20) throw new FragmentError('Fragment: транзакция просрочена');
  let boc;
  try { boc = await ton.sendMessages(tx.messages); }
  catch (e) { if (e instanceof ton.TonSendError) throw new FragmentError(e.message); if (e instanceof ton.TonUncertain) throw new FragmentUncertain(e.message); throw e; }
  const cm = link.confirm_method || tx.confirm_method;
  if (cm) { try { await call(page, cm, { ...(link.confirm_params || tx.confirm_params || {}), boc }); } catch (e) { console.warn('[fragment] confirm:', e.message); } }
  return { req_id: init.req_id, boc };
}
export function buyStars(username, qty) { if (!(qty >= STARS_MIN && qty <= STARS_MAX)) throw new FragmentError(`Количество звёзд: от ${STARS_MIN} до ${STARS_MAX}`); return buy('stars', username, qty); }
export function giftPremium(username, months) { if (!PREMIUM_MONTHS.includes(months)) throw new FragmentError('Premium: 3, 6 или 12 месяцев'); return buy('premium', username, months); }
