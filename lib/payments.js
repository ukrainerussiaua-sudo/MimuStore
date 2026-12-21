// Пополнение баланса: Monobank (по API), Crypto Bot (по курсу USD), TON (адрес + комментарий = Telegram ID).
import { setting, topups, monoTx, tonTx, users, credit, uid as newId, now, round2, save } from './store.js';
import { tonBuyRate, usdRate } from './rates.js';
import * as ton from './ton.js';
import { notify, notifyAdmins, esc } from './bot.js';
import { topupHistory } from './shared.js';

const CUR = '₴';
const TON_TTL_MIN = 30, CRYPTO_TTL_MIN = 60;
export const money = x => `${round2(x)} ${CUR}`;
export async function creditTopup(uidv, uah, label) {
  credit(uidv, uah); topupHistory(uidv, uah, label);
  notify(uidv, `✅ Баланс пополнен на <b>${money(uah)}</b> (${esc(label)}).`);
  notifyAdmins(`💰 Пополнение: ID <code>${uidv}</code> · ${money(uah)} · ${esc(label)}`);
}
/** Атомарно «закрывает» заявку: true — это мы перевели её pending → paid. */
const claim = (t, st) => { if (t.status !== 'pending') return false; t.status = st; if (st === 'paid') t.paid_at = now(); save(); return true; };

// ───────── общее: сроки, активные заявки, отмена ─────────
export const expiresAt = t => Date.parse(t.created_at) + (t.method === 'mono' ? (Number(setting('pay').mono_ttl_min) || 30) : t.method === 'ton' ? TON_TTL_MIN : CRYPTO_TTL_MIN) * 60_000;
export const pendingFor = uid => Object.values(topups()).filter(t => t.uid === String(uid) && t.status === 'pending' && expiresAt(t) > Date.now()).sort((a, b) => b.created_at.localeCompare(a.created_at));
export function topupView(t) {
  const v = { id: t.id, method: t.method, amount: t.amount, status: t.status, expires_at: new Date(expiresAt(t)).toISOString() };
  if (t.method === 'mono') Object.assign(v, { card: monoCard().number, holder: monoCard().holder });
  if (t.method === 'crypto') Object.assign(v, { link: t.link, usd: t.usd, asset: t.asset, rate: t.rate });
  if (t.method === 'ton') Object.assign(v, { amount_ton: t.amount_ton, rate: t.rate, address: t.address, comment: t.comment, link: t.link, tk_link: t.tk_link });
  return v;
}
export async function cancelTopup(t) {
  if (!claim(t, 'cancelled')) return false;
  if (t.method === 'crypto' && t.invoice_id) fetch(`${cbBase()}/deleteInvoice`, { method: 'POST', headers: cbHdr(), body: JSON.stringify({ invoice_id: t.invoice_id }) }).catch(() => {});
  return true;
}
/** Разовая проверка любой заявки по кнопке клиента. Возвращает статус: paid | pending | expired | error | cancelled. */
export async function checkTopup(t) {
  if (t.status !== 'pending') return t.status;
  if (expiresAt(t) <= Date.now() && t.method !== 'ton') { claim(t, 'timeout'); return 'expired'; }
  if (t.method === 'mono') return verifyMono(t, Date.now());
  if (t.method === 'crypto') {
    try {
      const r = await fetch(`${cbBase()}/getInvoices?invoice_ids=${t.invoice_id}`, { headers: cbHdr(), signal: AbortSignal.timeout(15000) });
      const st = (await r.json()).result?.items?.[0]?.status;
      if (st === 'paid' && claim(t, 'paid')) { await creditTopup(t.uid, t.amount, 'Crypto Bot'); return 'paid'; }
      if (st === 'expired') { claim(t, 'timeout'); return 'expired'; }
      return 'pending';
    } catch { return 'error'; }
  }
  await scanTon(); return t.status === 'paid' ? 'paid' : 'pending';
}

// ───────── Monobank ─────────
const monoToken = () => process.env.MONOBANK_API_TOKEN || '';
export const monoConfigured = () => !!monoToken();
export const monoCard = () => ({ number: setting('pay').mono_card || process.env.MONOBANK_CARD || '', holder: setting('pay').mono_holder || process.env.MONOBANK_HOLDER || '' });
const ttlMin = () => Number(setting('pay').mono_ttl_min) || 30;
const cbBase = () => process.env.CRYPTO_PAY_TESTNET === '1' ? 'https://testnet-pay.crypt.bot/api' : 'https://pay.crypt.bot/api';
const cbHdr = () => ({ 'Crypto-Pay-API-Token': process.env.CRYPTO_PAY_TOKEN || '', 'Content-Type': 'application/json' });
export function createMono(userId, amount) {
  const base = Math.round(amount) * 100;
  const used = new Set(Object.values(topups()).filter(t => t.method === 'mono' && t.status === 'pending').map(t => Math.round(t.amount * 100)));
  const free = []; for (let k = 1; k < 100; k++) if (!used.has(base + k)) free.push(base + k);
  const kop = free.length ? free[Math.floor(Math.random() * free.length)] : base + 1 + Math.floor(Math.random() * 99);
  const t = { id: newId('mono'), uid: String(userId), method: 'mono', amount: kop / 100, status: 'pending', created_at: now() };
  topups()[t.id] = t; save(); return t;
}
const stmt = { txs: [], at: 0, last: 0, ok: false };
let monoLock = Promise.resolve();
function refreshMono(notBefore) {
  const run = monoLock.then(async () => {
    if (stmt.ok && stmt.at >= notBefore) return true;
    const wait = 61_000 - (Date.now() - stmt.last); if (wait > 0) await new Promise(r => setTimeout(r, wait));
    const started = Date.now(); stmt.last = started;
    try {
      const acc = process.env.MONOBANK_ACCOUNT_ID || '0';
      const r = await fetch(`https://api.monobank.ua/personal/statement/${encodeURIComponent(acc)}/${Math.floor(Date.now() / 1000) - (ttlMin() + 15) * 60}`, { headers: { 'X-Token': monoToken() }, signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      if (!r.ok || !Array.isArray(j)) { console.warn('[mono] HTTP', r.status, JSON.stringify(j).slice(0, 200)); stmt.ok = false; return false; }
      Object.assign(stmt, { txs: j, at: started, ok: true }); return true;
    } catch (e) { console.warn('[mono]', e.message); stmt.ok = false; return false; }
  });
  monoLock = run.catch(() => {}); return run;
}
const createdTs = t => Date.parse(t.created_at) / 1000;
const monoExpired = t => Date.now() / 1000 - createdTs(t) > ttlMin() * 60;
function matchMono(t) {
  const kop = Math.round(t.amount * 100);
  for (const tx of stmt.txs) {
    if (Number(tx.amount) !== kop || Number(tx.time) < createdTs(t) - 120) continue;
    const id = String(tx.id || ''); if (!id || monoTx()[id]) continue;
    monoTx()[id] = { topup: t.id, amount: t.amount, at: now() }; save(); return true;
  }
  return false;
}
/** Проверка по кнопке клиента (ждёт свежую выписку до ~минуты). */
export async function verifyMono(t, notBefore) {
  if (t.status !== 'pending') return t.status;
  if (monoExpired(t)) { claim(t, 'timeout'); return 'expired'; }
  if (!(await refreshMono(notBefore))) return 'error';
  if (t.status !== 'pending') return t.status;
  if (matchMono(t) && claim(t, 'paid')) { await creditTopup(t.uid, t.amount, 'Monobank'); return 'paid'; }
  return 'pending';
}
async function watchMono() {
  const open = Object.values(topups()).filter(t => t.method === 'mono' && t.status === 'pending');
  const live = [];
  for (const t of open) { if (monoExpired(t)) { if (claim(t, 'timeout')) notify(t.uid, '⏰ Время оплаты истекло. Создайте новую заявку.'); } else live.push(t); }
  if (live.length && monoConfigured() && await refreshMono(Date.now()))
    for (const t of live) if (t.status === 'pending' && matchMono(t) && claim(t, 'paid')) await creditTopup(t.uid, t.amount, 'Monobank');
}

// ───────── Crypto Bot ─────────
export const cryptoConfigured = () => !!process.env.CRYPTO_PAY_TOKEN;
export async function createCrypto(userId, amount) {
  const usd = usdRate(); if (!(usd > 0)) throw new Error('Курс USD недоступен — задайте его в админке');
  const asset = (process.env.CRYPTO_PAY_ASSET || 'USDT').toUpperCase(), usdt = Math.max(0.01, Math.ceil(amount / usd * 100) / 100);
  const r = await fetch(`${cbBase()}/createInvoice`, { method: 'POST', headers: cbHdr(), body: JSON.stringify({ currency_type: 'crypto', asset, amount: usdt.toFixed(2), description: `${setting('shop').name}: пополнение (ID ${userId})`, payload: String(userId), allow_comments: false, allow_anonymous: true, paid_btn_name: 'openBot', paid_btn_url: process.env.WEBAPP_URL || 'https://t.me', expires_in: CRYPTO_TTL_MIN * 60 }), signal: AbortSignal.timeout(20000) });
  const j = await r.json(); if (!j.ok) throw new Error('Crypto Bot: ' + (j.error?.name || JSON.stringify(j).slice(0, 120)));
  const t = { id: newId('crypto'), uid: String(userId), method: 'crypto', amount: round2(amount), usd: usdt, asset, rate: usd, invoice_id: j.result.invoice_id, link: j.result.bot_invoice_url, status: 'pending', created_at: now() };
  topups()[t.id] = t; save(); return t;
}
async function watchCrypto() {
  const open = Object.values(topups()).filter(t => t.method === 'crypto' && t.status === 'pending');
  for (const t of open) {
    if (expiresAt(t) + 5 * 60_000 < Date.now()) { claim(t, 'timeout'); continue; }
    try {
      const r = await fetch(`${cbBase()}/getInvoices?invoice_ids=${t.invoice_id}`, { headers: cbHdr(), signal: AbortSignal.timeout(15000) });
      const st = (await r.json()).result?.items?.[0]?.status;
      if (st === 'paid' && claim(t, 'paid')) await creditTopup(t.uid, t.amount, 'Crypto Bot');
      else if (st === 'expired') claim(t, 'timeout');
    } catch (e) { console.warn('[crypto]', e.message); }
  }
}

// ───────── TON ─────────
export const tonAddress = async () => (setting('pay').ton_address || process.env.TON_DEPOSIT_ADDRESS || (ton.mnemonicSet() ? await ton.wallet().then(w => w.friendly).catch(() => '') : '')).trim();
export async function createTon(userId, amount) {
  const rate = tonBuyRate(), address = await tonAddress();
  if (!(rate > 0)) throw new Error('Курс TON недоступен — задайте его в админке');
  if (!address) throw new Error('Адрес для приёма TON не задан');
  const amountTon = Math.ceil(amount / rate * 1e4) / 1e4, nano = Math.round(amountTon * 1e9), comment = String(userId);
  const t = { id: newId('ton'), uid: String(userId), method: 'ton', amount: round2(amount), amount_ton: amountTon, rate, address, comment, status: 'pending', created_at: now() };
  t.link = `ton://transfer/${address}?amount=${nano}&text=${encodeURIComponent(comment)}`;
  t.tk_link = `https://app.tonkeeper.com/transfer/${address}?amount=${nano}&text=${encodeURIComponent(comment)}`;
  topups()[t.id] = t; save(); return t;
}
const b64 = s => { try { return Buffer.from(s, 'base64').toString('utf8').trim(); } catch { return ''; } };
const txComment = im => { const md = im.msg_data || {}; if (md['@type'] === 'msg.dataText') return b64(md.text || ''); return typeof im.message === 'string' ? im.message.trim() : ''; };
let tonSince = 0, tonBusy = false;
export async function scanTon() {
  const address = await tonAddress(); if (!address || tonBusy) return;
  tonBusy = true;
  try {
    if (!tonSince) tonSince = Math.floor(Date.now() / 1000) - 3600;     // при старте смотрим последний час (дубли исключены по хэшу)
    for (const tx of await ton.transactions(address)) {
      const im = tx.in_msg || {}; if (!im.source) continue;
      const value = Number(im.value || 0); if (value <= 0 || Number(tx.utime) < tonSince) continue;
      const hash = `${tx.transaction_id?.lt}:${tx.transaction_id?.hash}`; if (tonTx()[hash]) continue;
      const m = /^(?:id)?[\s:#-]*(\d{4,15})$/i.exec(txComment(im)); const uidv = m && m[1];
      tonTx()[hash] = { value, uid: uidv || null, at: now() }; save();            // сначала фиксируем хэш — повторно не зачтётся
      if (!uidv || !users()[uidv]) { notifyAdmins(`⚠️ TON без привязки: ${value / 1e9} TON, комментарий «${esc(txComment(im))}», hash <code>${esc(hash)}</code>`); continue; }
      const tons = value / 1e9;
      const q = Object.values(topups()).filter(t => t.method === 'ton' && t.uid === uidv && t.status === 'pending' && expiresAt(t) > Date.now()).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      const rate = q?.rate || tonBuyRate(); if (!(rate > 0)) { notifyAdmins(`⚠️ TON ${tons} от ID ${uidv} получен, но курс недоступен — зачислите вручную.`); continue; }
      if (q) claim(q, 'paid');
      await creditTopup(uidv, round2(tons * rate), `TON ${tons.toFixed(4)}`);
    }
  } catch (e) { console.warn('[ton scan]', e.message); } finally { tonBusy = false; }
}
export function startPayments() {
  const loop = (fn, ms) => { const f = async () => { try { await fn(); } catch (e) { console.warn(e.message); } setTimeout(f, ms).unref(); }; setTimeout(f, 3000).unref(); };
  loop(watchMono, 5000); loop(watchCrypto, 4000); loop(scanTon, 30_000);
}
