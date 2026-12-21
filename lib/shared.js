// Общая база с ботом ShouShop: одна и та же Supabase (таблицы users / purchases / topup_history).
// Баланс, блокировки и купленные аккаунты — общие. Остальное (Stars, NFT, настройки мини-аппа) остаётся в data/store.json.
// Без SUPABASE_URL / SUPABASE_KEY всё работает как раньше (только локальный JSON).
import { setBalanceHook, round2, save } from './store.js';

const BASE = (process.env.SUPABASE_URL || '').replace(/\/+$/, ''), KEY = process.env.SUPABASE_KEY || '';
export const enabled = () => !!(BASE && KEY);
const iso = () => new Date().toISOString();
async function sb(method, path, body, prefer) {
  const r = await fetch(`${BASE}/rest/v1/${path}`, { method, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000) });
  const t = await r.text(); if (!r.ok) throw new Error(`supabase ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
// все записи в базу идут по очереди, чтобы баланс менялся в том же порядке, что и локально
let chain = Promise.resolve();
const queue = fn => { const run = chain.then(fn); chain = run.catch(() => {}); return run; };
export const flush = () => chain;

async function adjust(uid, delta) {
  for (let i = 0; i < 4; i++) {
    try { await sb('POST', 'rpc/mimu_adjust_balance', { p_uid: Number(uid), p_delta: round2(delta), p_require: false }); return; }
    catch (e) { if (i === 3) console.error('[shared] баланс НЕ записан в общую базу:', uid, delta, e.message); else await new Promise(r => setTimeout(r, 800 * (i + 1))); }
  }
}
if (enabled()) setBalanceHook((id, delta) => queue(() => adjust(id, delta)));

/** Перед обработкой запроса: подтягивает общий баланс/блокировку. Возвращает строку users или null. */
export async function syncUser(tgUser, local) {
  if (!enabled() || !local) return null;
  try {
    await flush();
    const rows = await sb('GET', `users?user_id=eq.${tgUser.id}&select=user_id,balance,username,status`);
    if (!rows.length) {
      await sb('POST', 'users', { user_id: tgUser.id, username: tgUser.username || '', balance: round2(local.balance || 0), reg_date: iso().slice(0, 10) }, 'resolution=ignore-duplicates,return=minimal');
      local.synced = true; save(); return null;
    }
    const r = rows[0]; let bal = Number(r.balance) || 0;
    if (!local.synced) { // первый вход после подключения общей базы: старый баланс мини-аппа приплюсовываем к общему
      if ((local.balance || 0) > 0) { await adjust(tgUser.id, local.balance); bal += local.balance; }
      local.synced = true;
    }
    local.balance = round2(bal); save();
    if (tgUser.username && tgUser.username !== r.username) sb('PATCH', `users?user_id=eq.${tgUser.id}`, { username: tgUser.username }).catch(() => {});
    return r;
  } catch (e) { console.warn('[shared] sync:', e.message); return null; }
}
export const isBanned = r => !!r && String(r.status || '') === 'Заблокирован';

/** Покупка аккаунта — в общую таблицу purchases (бот увидит её в «Мои аккаунты»). Возвращает id или null. */
export async function addPurchase({ uid, country, phone, item, price }) {
  if (!enabled()) return null;
  try {
    const r = await sb('POST', 'purchases', { user_id: Number(uid), country_code: country || '', phone_number: phone || '', logins: `lolz:${item}`, password: '', purchase_date: iso(), guaranteed_until: '', status: 'active', price_paid: round2(price) }, 'return=representation');
    return r?.[0]?.id ?? null;
  } catch (e) { console.warn('[shared] purchase:', e.message); return null; }
}
export async function listPurchases(uid) {
  if (!enabled()) return [];
  try { return (await sb('GET', `purchases?user_id=eq.${Number(uid)}&logins=like.lolz:*&order=id.desc&limit=100&select=*`)) || []; } catch (e) { console.warn('[shared] list:', e.message); return []; }
}
export async function getPurchase(uid, pid) {
  if (!enabled() || !/^\d+$/.test(String(pid))) return null;
  try { const r = await sb('GET', `purchases?id=eq.${pid}&user_id=eq.${Number(uid)}&select=*`); return r?.[0] || null; } catch { return null; }
}
export function topupHistory(uid, amount, method) {
  if (!enabled()) return;
  queue(() => sb('POST', 'topup_history', { user_id: Number(uid), amount: round2(amount), method: String(method || ''), created_at: iso() }, 'return=minimal')).catch(e => console.warn('[shared] topup_history:', e.message));
}
