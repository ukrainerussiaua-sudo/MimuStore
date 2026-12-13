// Lolz Market: поиск Telegram-аккаунтов (дешёвые первыми, без спамблока, авторег/саморег) и покупка.
const TOKEN = () => process.env.LOLZ_TOKEN || '';
const BASE = () => (process.env.LOLZ_BASE_URL || 'https://api.lzt.market').replace(/\/$/, '');
const ORIGINS = () => (process.env.LOLZ_ORIGINS || 'autoreg,self_registration').split(',').map(s => s.trim()).filter(Boolean);
export class LolzError extends Error {}          // однозначный отказ
export class LolzUncertain extends Error {}      // результат неизвестен

export const configured = () => !!TOKEN();
let last = 0;
async function req(method, path, { params, body, search = false } = {}) {
  const gap = search ? 3100 : 700;
  const wait = last + gap - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait));
  last = Date.now();
  const url = new URL(BASE() + path);
  for (const [k, v] of params || []) url.searchParams.append(k, v);
  let r;
  try {
    r = await fetch(url, { method, headers: { Authorization: `Bearer ${TOKEN()}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(40000) });
  } catch (e) { throw new LolzUncertain(`Lolz недоступен: ${e.message}`); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) throw new LolzError('Lolz: слишком много запросов, попробуйте позже');
  if (r.status >= 500) throw new LolzUncertain(`Lolz ${r.status}`);
  if (r.status >= 400 || j.errors) { const e = j.errors || j.error || j.message; throw new LolzError(Array.isArray(e) ? e.join('; ') : String(e || `Lolz ${r.status}`)); }
  return j;
}

export const itemId = it => Number(it.item_id || it.id || 0);
export const itemPrice = it => Number(it.price ?? it.rub_price ?? 0) || 0;     // ₽
export const itemPhone = it => String(it.telegram_phone || it.loginData?.login || it.phone || '');
const itemCountry = it => { const c = String(it.telegram_country || it.country || '').trim().toUpperCase(); return /^[A-Z]{2}$/.test(c) ? c : ''; };
const hasSpam = it => { for (const k of ['telegram_spam', 'telegram_spam_block', 'spam', 'spamblock']) if (k in it) { const v = it[k]; if (typeof v === 'boolean') return v; if (typeof v === 'number') return v > 0; const t = String(v).toLowerCase(); return Number(t) > 0 || ['yes', 'true', 'да'].includes(t); } return false; };
const BAD = new Set(['paid', 'sold', 'closed', 'deleted', 'awaiting', 'moderation', 'stuck', 'pending', 'reserved', 'rejected', 'cancelled', 'canceled', 'hidden']);
const available = it => !BAD.has(String(it.item_state || it.state || 'active').toLowerCase());

async function page(iso, relax) {
  const params = [['currency', 'rub'], ['order_by', 'price_to_up'], ['country[]', iso], ['page', '1'], ['spam', 'no']];
  if (!relax) for (const o of ORIGINS()) params.push(['origin[]', o]);
  const j = await req('GET', '/telegram', { params, search: true });
  return (j.items || []).filter(it => it && itemId(it) && itemPrice(it) > 0 && (!itemCountry(it) || itemCountry(it) === iso) && !hasSpam(it) && available(it)
    && (!relax || !it.item_origin || ORIGINS().includes(String(it.item_origin).toLowerCase()))).sort((a, b) => itemPrice(a) - itemPrice(b));
}
/** Самые дешёвые подходящие аккаунты страны (новорег, без спамблока). */
export async function findCheapest(iso) {
  iso = iso.toUpperCase();
  let items = await page(iso, false);
  if (!items.length) items = await page(iso, true);
  return items;
}
export const fastBuy = (id, price) => req('POST', `/${id}/fast-buy`, { body: { price } });
export const getItem = id => req('GET', `/${id}`);
export async function loginCode(id) {
  const j = await req('GET', `/${id}/telegram-login-code`);
  const c = j.codes?.[0]?.code ?? j.code ?? j.login_code ?? j.data?.code;
  return c ? String(c) : null;
}
export const resetSessions = id => req('POST', `/${id}/telegram-reset-authorizations`);
export async function myBalance() { const j = await req('GET', '/me'); return j.user?.balance ?? j.balance ?? null; }
