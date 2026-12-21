import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, UPLOADS, DEFAULTS, setting, setSetting, touchUser, getUser, users, balance, spend, credit, orders, topups, ledger, nft, nextNftId, uid as newId, addOrder, updOrder, now, round2, save } from './lib/store.js';
import { startRates, ratesInfo, tonBuyRate, usdRate } from './lib/rates.js';
import * as lolz from './lib/lolz.js';
import * as shared from './lib/shared.js';
import * as fragment from './lib/fragment.js';
import * as ton from './lib/ton.js';
import * as pay from './lib/payments.js';
import { startBot, adminIds, notify, notifyAdmins, esc, profileStyle, emojiJson, tg } from './lib/bot.js';

const PORT = Number(process.env.PORT || 3000);
const PROD = process.env.NODE_ENV === 'production';
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// ───────── авторизация Telegram Mini App ─────────
function tgUser(req) {
  const init = req.header('x-telegram-init-data') || '';
  if (init && process.env.BOT_TOKEN) {
    const p = new URLSearchParams(init), hash = p.get('hash') || ''; p.delete('hash'); p.sort();
    const secret = crypto.createHmac('sha256', 'WebAppData').update(process.env.BOT_TOKEN).digest();
    const exp = crypto.createHmac('sha256', secret).update([...p].map(([k, v]) => `${k}=${v}`).join('\n')).digest('hex');
    if (!hash || hash.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(exp))) throw Error('Неверные данные Telegram');
    if (Date.now() / 1000 - Number(p.get('auth_date') || 0) > 86400 * 2) throw Error('Сессия устарела — откройте магазин заново');
    const u = JSON.parse(p.get('user') || '{}'); if (!u.id) throw Error('Нет пользователя Telegram');
    return { id: String(u.id), username: u.username || '', first_name: u.first_name || '', last_name: u.last_name || '', photo_url: u.photo_url || '' };
  }
  if (!PROD) return { id: String(req.header('x-dev-user-id') || '100000001'), username: 'local', first_name: 'Local', photo_url: '' };
  throw Error('Откройте магазин из Telegram');
}
const user = async (req, res, next) => {
  try {
    const u = tgUser(req); touchUser(u);
    const row = await shared.syncUser(u, getUser(u.id));           // общий баланс и блокировка с ботом
    if (shared.isBanned(row)) return res.status(403).json({ error: 'Аккаунт заблокирован' });
    req.user = { ...u, ...getUser(u.id), photo_url: u.photo_url }; req.uid = u.id; next();
  } catch (e) { res.status(401).json({ error: e.message }); }
};
const isAdmin = id => adminIds().includes(String(id));
const fail = (res, msg, code = 400) => res.status(code).json({ error: msg });
const locks = new Set();
const guard = (id, res) => { if (locks.has(id)) { fail(res, 'Подождите, предыдущая операция ещё выполняется', 429); return false; } locks.add(id); return true; };

// ───────── публичные данные ─────────
const activeCountries = () => setting('countries').filter(c => c.active && Number(c.price) > 0);
const starsPrice = qty => Math.ceil(qty * Number(setting('prices').star_uah || 0));
const premiumPrice = m => Number(setting('prices').premium[m] || 0);
const publicNft = n => ({ id: n.id, slug: n.slug, title: n.title, price: n.price, status: n.status });

// ссылка на стикер: ID премиум-эмодзи | s:имя (встроенный) | f:файл (загруженный Lottie JSON)
const cleanRef = v => { v = String(v || '').trim(); return /^\d{5,30}$/.test(v) || /^s:[a-z0-9_-]{1,40}$/i.test(v) || /^f:[a-f0-9]{16}\.json$/i.test(v) ? v : ''; };
const iconsOut = () => { const d = DEFAULTS.icons, s = setting('icons'); return Object.fromEntries(Object.keys(d).map(k => [k, s[k] || d[k]])); };
const BUILTIN = [['accounts', 'Telegram аккаунты', 'авто'], ['premium', 'Telegram Premium', 'авто'], ['nft', 'NFT подарки', ''], ['stars', 'Telegram Stars', 'авто']];
/** Меню магазина: встроенные пункты всегда присутствуют (их можно скрыть/переименовать/переставить), свои — на усмотрение админа. */
function menuAll() {
  const saved = Array.isArray(setting('menu')) ? setting('menu') : [], out = [];
  for (const m of saved) if (m && m.id) out.push(m);
  for (const [t, title, tag] of BUILTIN) if (!out.some(m => m.id === t)) out.push({ id: t, type: t, title, tag, icon: '', photo: '', price: 0, desc: '', visible: true, size: t === 'accounts' || t === 'stars' ? 2 : 1 });
  return out;
}
const cleanMenu = arr => arr.slice(0, 60).map(m => {
  const builtin = BUILTIN.find(b => b[0] === m.id), keys = Array.isArray(m.keys) ? m.keys.map(k => String(k).trim()).filter(Boolean) : String(m.keys || '').split('\n').map(k => k.trim()).filter(Boolean);
  return { id: builtin ? m.id : (/^m_[a-z0-9]{4,20}$/.test(String(m.id)) ? m.id : 'm_' + crypto.randomBytes(5).toString('hex')), type: builtin ? m.id : 'custom',
    title: String(m.title || '').trim().slice(0, 60) || (builtin ? builtin[1] : 'Товар'), tag: String(m.tag || '').trim().slice(0, 14), icon: cleanRef(m.icon), photo: /^[a-f0-9]{16}\.(jpe?g|png|webp|gif)$/i.test(m.photo || '') ? m.photo : '',
    size: Number(m.size) === 2 ? 2 : 1, bg: /^#[0-9a-f]{6}$/i.test(m.bg || '') ? m.bg : '', bg2: /^#[0-9a-f]{6}$/i.test(m.bg2 || '') ? m.bg2 : '', bgimg: /^[a-f0-9]{16}\.(jpe?g|png|webp|gif)$/i.test(m.bgimg || '') ? m.bgimg : '', fg: m.fg === 'light' || m.fg === 'dark' ? m.fg : '',
    price: Math.max(0, Number(m.price) || 0), desc: String(m.desc || '').trim().slice(0, 1500), visible: m.visible !== false,
    delivery: m.delivery === 'keys' ? 'keys' : 'manual', keys: builtin ? [] : keys.slice(0, 2000), ask: builtin ? '' : String(m.ask || '').trim().slice(0, 80) };
});
const menuPublic = () => menuAll().filter(m => m.visible !== false).map(m => ({ id: m.id, type: m.type === 'custom' || BUILTIN.some(b => b[0] === m.id) ? (m.type || m.id) : 'custom', title: m.title, tag: m.tag || '', icon: m.icon || '', photo: m.photo || '', size: Number(m.size) === 2 ? 2 : 1, bg: m.bg || '', bg2: m.bg2 || '', bgimg: m.bgimg || '', fg: m.fg || '', price: m.price || 0, desc: m.desc || '', delivery: m.delivery || 'manual', ask: m.ask || '', stock: (m.type === 'custom' && m.delivery === 'keys') ? (m.keys || []).length : null }));

app.get('/api/bootstrap', user, (req, res) => {
  const s = setting('shop'), pr = setting('prices'), p = setting('pay'), fragOk = fragment.configured();
  res.json({
    shop: { name: s.name, description: s.description, channel_url: s.channel_url, youtube_url: s.youtube_url, support_url: s.support_url, chat_url: s.chat_url, hero: s.hero_file ? `/api/hero?v=${encodeURIComponent(s.hero_file)}` : '/img/hero.jpg' },
    user: { id: req.uid, first_name: req.user.first_name, last_name: req.user.last_name || '', username: req.user.username, photo_url: req.user.photo_url, balance: balance(req.uid), is_admin: isAdmin(req.uid), created_at: req.user.created_at },
    countries: activeCountries().map(c => ({ code: c.code, name: c.name, flag: c.flag, price: c.price, emoji_id: c.emoji_id || '' })),
    icons: iconsOut(), menu: menuPublic(),
    accounts_enabled: lolz.configured(),
    stars: { price: Number(pr.star_uah) || 0, min: fragment.STARS_MIN, max: fragment.STARS_MAX, enabled: fragOk && Number(pr.star_uah) > 0 },
    premium: { prices: Object.fromEntries(fragment.PREMIUM_MONTHS.map(m => [m, premiumPrice(m)])), enabled: fragOk && fragment.PREMIUM_MONTHS.some(m => premiumPrice(m) > 0) },
    nft_count: Object.values(nft()).filter(n => n.status === 'available' && n.price > 0).length,
    topup: { min: Number(p.min_topup) || 50, mono: pay.monoConfigured() && !!pay.monoCard().number, crypto: pay.cryptoConfigured() && usdRate() > 0, ton: tonBuyRate() > 0, ton_rate: tonBuyRate() },
  });
});
// оформление профиля из Telegram (фон, символ, статус / NFT) — формат совместим с профилем Striver
const nftInfoCache = new Map();
const NFT_LABELS = { model: 'Модель', backdrop: 'Фон', symbol: 'Узор', quantity: 'Тираж', collection: 'Коллекция' };
const stripTags = h => String(h).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
async function nftInfoFromTelegram(slug) {
  const r = await fetch(`https://t.me/nft/${slug}`); if (!r.ok) throw 0; const html = await r.text(), attrs = [];
  for (const m of html.matchAll(/<tr>\s*<th>(.*?)<\/th>\s*<td[^>]*>(.*?)<\/td>\s*<\/tr>/gis)) {
    const key = stripTags(m[1]).toLowerCase(), label = NFT_LABELS[key]; if (!label) continue;
    const rm = m[2].match(/<mark[^>]*>(.*?)<\/mark>/is), rar = rm ? stripTags(rm[1]) : '', val = stripTags(m[2].replace(/<mark[^>]*>.*?<\/mark>/is, ''));
    if (val) attrs.push({ k: label, v: key === 'quantity' ? val.replace(/\s*issued$/i, '').replace(/(\d)(?=(\d{3})+(?!\d))/g, '$1 ') : val, r: rar });
  }
  if (!attrs.length) throw 0; return { attrs };
}
async function nftInfoFromFragment(slug) {
  const r = await fetch(`https://nft.fragment.com/gift/${slug}.json`); if (!r.ok) throw 0; const j = await r.json(), attrs = [];
  for (const a of (Array.isArray(j.attributes) ? j.attributes : [])) {
    const key = String(a.trait_type || '').trim().toLowerCase(), label = NFT_LABELS[key] || null; let v = String(a.value ?? '').trim(), rr = '';
    const m = v.match(/^(.*?)\s*\((\d+(?:\.\d+)?)%\)$/); if (m) { v = m[1]; rr = m[2] + '%'; } else if (a.rarity_per_mille != null) rr = (Number(a.rarity_per_mille) / 10) + '%';
    if (label && v) attrs.push({ k: label, v: v.slice(0, 60), r: rr });
  }
  if (!attrs.length) throw 0; return { attrs };
}
app.get('/api/nftinfo/:slug', async (req, res) => {
  const slug = String(req.params.slug); if (!/^[a-z0-9-]{1,80}$/i.test(slug)) return res.status(400).end();
  let out = nftInfoCache.get(slug);
  if (!out) { try { out = await nftInfoFromTelegram(slug); } catch (e) { try { out = await nftInfoFromFragment(slug.toLowerCase()); } catch (e2) { return res.status(404).json({ error: 'no_info' }); } } nftInfoCache.set(slug, out); }
  res.set('Cache-Control', 'public, max-age=3600').json(out);
});
const nftImgCache = new Map();
app.get('/api/nftimg/:slug', async (req, res) => {
  const slug = String(req.params.slug).toLowerCase(); if (!/^[a-z0-9-]{1,80}$/.test(slug)) return res.status(400).end();
  let buf = nftImgCache.get(slug);
  if (!buf) { try { const r = await fetch(`https://nft.fragment.com/gift/${slug}.medium.jpg`); if (!r.ok) throw 0; buf = Buffer.from(await r.arrayBuffer()); if (nftImgCache.size > 400) nftImgCache.delete(nftImgCache.keys().next().value); nftImgCache.set(slug, buf); } catch (e) { return res.status(404).end(); } }
  res.type('image/jpeg').set('Cache-Control', 'public, max-age=86400').send(buf);
});
const nftAnimCache = new Map();
app.get('/api/nftanim/:slug', async (req, res) => {
  const slug = String(req.params.slug).toLowerCase(); if (!/^[a-z0-9-]{1,80}$/.test(slug)) return res.status(400).end();
  let j = nftAnimCache.get(slug);
  if (!j) { try { const r = await fetch(`https://nft.fragment.com/gift/${slug}.lottie.json`); if (!r.ok) throw 0; j = await r.text(); if (j.length > 6e6) throw 0; nftAnimCache.set(slug, j); } catch (e) { return res.status(404).json({ error: 'no_anim' }); } }
  res.type('json').set('Cache-Control', 'public, max-age=86400').send(j);
});
app.get('/api/tgstyle', user, async (req, res) => res.set('Cache-Control', 'no-store').json(await profileStyle(req.uid)));
app.get('/api/emoji/:id', async (req, res) => { const j = await emojiJson(req.params.id); j ? res.type('json').set('Cache-Control', 'public, max-age=86400').send(j) : res.status(404).json({ error: 'not_found' }); });
app.get('/api/hero', (req, res) => { const f = setting('shop').hero_file; const fp = f && path.join(UPLOADS, path.basename(f)); fp && fs.existsSync(fp) ? res.sendFile(fp) : res.redirect('/img/hero.jpg'); });

// ───────── заказы ─────────
const orderOut = o => ({ id: o.id, kind: o.kind, title: o.title, amount: o.amount, status: o.status, note: o.note || '', phone: o.data?.phone || '', recipient: o.data?.recipient || '', slug: o.data?.slug || '', text: o.data?.text || '', created_at: o.created_at });
app.get('/api/orders', user, (req, res) => res.json({ orders: Object.values(orders()).filter(o => o.uid === req.uid).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(orderOut) }));
app.get('/api/history', user, (req, res) => {
  const uidv = String(req.uid), out = [];
  for (const o of Object.values(orders())) if (o.uid === uidv) {
    out.push({ t: 'order', id: o.id, amount: -o.amount, at: o.created_at, order: orderOut(o) });
    if (o.status === 'refunded') out.push({ t: 'refund', id: o.id + '_r', amount: o.amount, at: o.updated_at || o.created_at, title: o.title, slug: o.data?.slug || '', kind: o.kind, order_id: o.id });
  }
  for (const t of Object.values(topups())) if (t.uid === uidv && t.status === 'paid') out.push({ t: 'topup', id: t.id, method: t.method, amount: t.amount, at: t.paid_at || t.created_at });
  for (const t of pay.pendingFor(uidv)) out.push({ t: 'pending', id: t.id, method: t.method, amount: t.amount, at: t.created_at, view: pay.topupView(t) });
  for (const l of ledger()) if (l.uid === uidv) out.push({ t: 'admin', id: l.id, amount: l.amount, at: l.at, note: l.note || '' });
  out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  res.json({ items: out.slice(0, 300) });
});
app.get('/api/orders/:id', user, (req, res) => { const o = orders()[req.params.id]; o && o.uid === req.uid ? res.json(orderOut(o)) : fail(res, 'Не найдено', 404); });

// --- Telegram аккаунты (Lolz) ---
app.post('/api/accounts/buy', user, async (req, res) => {
  if (!lolz.configured()) return fail(res, 'Продажа аккаунтов пока не настроена', 503);
  const c = activeCountries().find(x => x.code === String(req.body.country || '').toUpperCase());
  if (!c) return fail(res, 'Страна недоступна');
  if (Number(req.body.price) !== Number(c.price)) return fail(res, 'Цена изменилась — обновите экран', 409);
  if (!guard(req.uid, res)) return;
  try {
    const price = Number(c.price); if (balance(req.uid) < price) return fail(res, 'Недостаточно средств на балансе');
    const rub = Number(setting('rates').rub_uah) || 0.46;
    let cands; try { cands = await lolz.findCheapest(c.code); } catch (e) { return fail(res, 'Не удалось получить список аккаунтов, попробуйте ещё раз', 502); }
    if (!cands.length) return fail(res, 'Аккаунтов этой страны сейчас нет', 404);
    cands = cands.filter(it => lolz.itemPrice(it) * rub <= price);
    if (!cands.length) return fail(res, 'Нет подходящего аккаунта по этой цене', 404);
    if (!spend(req.uid, price)) return fail(res, 'Недостаточно средств на балансе');
    let bought = null, lastErr = null;
    for (const it of cands.slice(0, 4)) {
      try { bought = { id: lolz.itemId(it), res: await lolz.fastBuy(lolz.itemId(it), lolz.itemPrice(it)), cost: round2(lolz.itemPrice(it) * rub) }; break; }
      catch (e) {
        if (e instanceof lolz.LolzError) { lastErr = e; continue; }
        const o = addOrder({ id: newId('ord'), uid: req.uid, kind: 'account', title: `Telegram аккаунт ${c.flag} ${c.name}`, amount: price, status: 'uncertain', note: 'Результат покупки неизвестен — поддержка проверит вручную', data: { item: lolz.itemId(it) } });
        notifyAdmins(`⚠️ <b>Неопределённая покупка Lolz</b>\nID <code>${req.uid}</code> · item ${lolz.itemId(it)} · ${price} ₴\n${esc(e.message)}`);
        return res.json({ ok: true, order: orderOut(o) });
      }
    }
    if (!bought) { credit(req.uid, price); notifyAdmins(`⚠️ Lolz отказал в покупке (ID ${req.uid}, ${c.code}). ${esc(lastErr?.message)}\nЕсли «недостаточно средств» — пополните баланс Lolz.`); return fail(res, 'Не удалось купить — аккаунт только что забрали. Деньги возвращены, попробуйте ещё раз.', 409); }
    let phone = lolz.itemPhone(bought.res.item || bought.res);
    if (!phone) { try { phone = lolz.itemPhone((await lolz.getItem(bought.id)).item || {}); } catch { /* ниже подставим id */ } }
    const o = addOrder({ id: newId('ord'), uid: req.uid, kind: 'account', title: `Telegram аккаунт ${c.flag} ${c.name}`, amount: price, status: 'delivered', data: { item: bought.id, pid: await shared.addPurchase({ uid: req.uid, country: c.code, phone: phone || '', item: bought.id, price }), phone: phone || `Lolz #${bought.id}`, cost: bought.cost } });
    notifyAdmins(`🛒 <b>Продажа: аккаунт</b>\nID <code>${req.uid}</code> · ${c.flag} ${c.name} · <code>${esc(o.data.phone)}</code>\n${price} ₴ · себестоимость ${bought.cost} ₴ · прибыль ${round2(price - bought.cost)} ₴`);
    res.json({ ok: true, order: orderOut(o) });
  } finally { locks.delete(req.uid); }
});
// id аккаунта на Lolz: свой заказ (ord_…) или покупка из общей базы (p_<id>, в т.ч. сделанная в боте)
async function accountItem(req, res) {
  const id = String(req.params.id);
  if (id.startsWith('p_')) { const p = await shared.getPurchase(req.uid, id.slice(2)), m = p && /^lolz:(\d+)/.exec(p.logins || ''); if (m) return m[1]; fail(res, 'Не найдено', 404); return null; }
  const o = orders()[id]; if (!o || o.uid !== req.uid || o.kind !== 'account' || !o.data?.item) { fail(res, 'Не найдено', 404); return null; } return o.data.item;
}
app.post('/api/orders/:id/code', user, async (req, res) => { const it = await accountItem(req, res); if (!it) return; try { res.json({ code: await lolz.loginCode(it) }); } catch (e) { fail(res, e.message, 502); } });
app.post('/api/orders/:id/reset', user, async (req, res) => { const it = await accountItem(req, res); if (!it) return; try { await lolz.resetSessions(it); res.json({ ok: true }); } catch (e) { fail(res, e.message, 502); } });
// «Мои аккаунты»: покупки из общей базы (мини-апп + бот) и локальные заказы без записи в общей базе
app.get('/api/myaccounts', user, async (req, res) => {
  const cs = setting('countries'), seen = new Set(), out = [];
  for (const p of await shared.listPurchases(req.uid)) {
    const m = /^lolz:(\d+)/.exec(p.logins || ''); if (!m) continue; seen.add(m[1]);
    const c = cs.find(x => x.code === String(p.country_code || '').toUpperCase());
    out.push({ id: 'p_' + p.id, kind: 'account', title: `Telegram аккаунт ${c ? c.flag + ' ' + c.name : (p.country_code || '')}`.trim(), amount: Number(p.price_paid) || 0, status: p.status === 'refunded' ? 'refunded' : 'delivered', phone: p.phone_number || `Lolz #${m[1]}`, created_at: p.purchase_date, slug: '', recipient: '', text: '', note: '' });
  }
  for (const o of Object.values(orders())) if (o.uid === req.uid && o.kind === 'account' && o.data?.item && !seen.has(String(o.data.item))) out.push(orderOut(o));
  out.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  res.json({ items: out });
});

// --- Stars / Premium (Fragment) ---
function fragParams(body) {
  const kind = body.kind === 'premium' ? 'premium' : 'stars', qty = Math.trunc(Number(body.qty));
  const username = fragment.normalizeUsername(body.username);
  if (!username) return { error: 'Введите корректный @username получателя' };
  if (kind === 'stars' && !(qty >= fragment.STARS_MIN && qty <= fragment.STARS_MAX)) return { error: `Звёзды: от ${fragment.STARS_MIN} до ${fragment.STARS_MAX}` };
  if (kind === 'premium' && !fragment.PREMIUM_MONTHS.includes(qty)) return { error: 'Premium: 3, 6 или 12 месяцев' };
  const price = kind === 'stars' ? starsPrice(qty) : premiumPrice(qty);
  if (!(price > 0)) return { error: 'Этот товар пока недоступен' };
  return { kind, qty, username, price };
}
app.post('/api/fragment/check', user, async (req, res) => {
  const p = fragParams(req.body); if (p.error) return fail(res, p.error);
  try { const f = await fragment.checkRecipient(p.kind, p.username, p.qty); res.json({ ok: true, name: f.name || p.username, price: p.price }); }
  catch (e) { fail(res, e instanceof fragment.RecipientError ? e.message : 'Fragment сейчас недоступен, попробуйте позже', e instanceof fragment.RecipientError ? 404 : 502); }
});
app.post('/api/fragment/buy', user, async (req, res) => {
  const p = fragParams(req.body); if (p.error) return fail(res, p.error);
  if (!fragment.configured()) return fail(res, 'Выдача временно недоступна', 503);
  if (!guard(req.uid, res)) return;
  try {
    if (!spend(req.uid, p.price)) return fail(res, 'Недостаточно средств на балансе');
    const title = p.kind === 'stars' ? `⭐ ${p.qty} Telegram Stars` : `💎 Telegram Premium · ${p.qty} мес`;
    const o = addOrder({ id: newId('ord'), uid: req.uid, kind: p.kind, title, amount: p.price, status: 'processing', data: { recipient: '@' + p.username, qty: p.qty } });
    res.json({ ok: true, order: orderOut(o) });
    runFragment(o, p);                                              // выдача идёт в фоне, клиент опрашивает /api/orders/:id
  } finally { locks.delete(req.uid); }
});
async function runFragment(o, p) {
  try {
    const r = p.kind === 'stars' ? await fragment.buyStars(p.username, p.qty) : await fragment.giftPremium(p.username, p.qty);
    updOrder(o.id, { status: 'delivered', data: { ...o.data, req_id: r.req_id } });
    notify(o.uid, `✅ ${esc(o.title)} отправлено на ${esc(o.data.recipient)}.`);
    notifyAdmins(`🛒 <b>Продажа: ${esc(o.title)}</b>\nID <code>${o.uid}</code> → ${esc(o.data.recipient)} · ${o.amount} ₴`);
  } catch (e) {
    if (e instanceof fragment.FragmentUncertain) {
      updOrder(o.id, { status: 'uncertain', note: 'Итог неизвестен — поддержка проверит вручную' });
      notifyAdmins(`🚨 <b>Fragment: неясный итог</b>\nзаказ <code>${o.id}</code> · ID ${o.uid} · ${esc(o.title)} → ${esc(o.data.recipient)}\n${esc(e.message)}\nДеньги НЕ возвращены автоматически — проверьте кошелёк.`);
    } else {
      credit(o.uid, o.amount); updOrder(o.id, { status: 'refunded', note: e instanceof fragment.RecipientError ? e.message : 'Не удалось выдать, деньги возвращены на баланс' });
      notify(o.uid, `❌ ${esc(o.title)}: не удалось выдать. Деньги возвращены на баланс.`);
      notifyAdmins(`⚠️ Fragment отказал: заказ ${o.id}, ID ${o.uid}\n${esc(e.message)}`);
    }
  }
}

// --- NFT (ручная выдача) ---
app.get('/api/nft', user, (req, res) => res.json({ items: Object.values(nft()).filter(n => n.status === 'available' && n.price > 0).sort((a, b) => a.sort - b.sort).map(publicNft) }));
app.post('/api/nft/:id/buy', user, (req, res) => {
  const n = nft()[req.params.id]; if (!n || n.status !== 'available' || !(n.price > 0)) return fail(res, 'Этот NFT уже недоступен', 409);
  const rec = fragment.normalizeUsername(req.body.recipient || req.user.username); if (!rec) return fail(res, 'Укажите @username получателя');
  if (!spend(req.uid, n.price)) return fail(res, 'Недостаточно средств на балансе');
  n.status = 'reserved'; save();
  const o = addOrder({ id: newId('ord'), uid: req.uid, kind: 'nft', title: `🎁 ${n.title}`, amount: n.price, status: 'awaiting_manual', note: 'Администратор передаст подарок вручную', data: { nft: n.id, slug: n.slug, recipient: '@' + rec } });
  notifyAdmins(`🎁 <b>Заказ NFT</b>\n${esc(n.title)} · ${n.price} ₴\nID <code>${req.uid}</code> → @${esc(rec)}\nhttps://t.me/nft/${esc(n.slug)}\nОткройте админку → «Заказы» → «Выдано».`);
  res.json({ ok: true, order: orderOut(o) });
});

// ───────── свои товары из меню ─────────
app.post('/api/menu/:id/buy', user, (req, res) => {
  const all = menuAll(), i = all.findIndex(m => m.id === req.params.id), m = all[i];
  if (!m || m.type !== 'custom' || m.visible === false || !(m.price > 0)) return fail(res, 'Товар недоступен', 409);
  const extra = String(req.body.extra || '').trim().slice(0, 200); if (m.ask && !extra) return fail(res, m.ask);
  const keys = m.delivery === 'keys';
  if (keys && !m.keys.length) return fail(res, 'Товар закончился', 409);
  if (!spend(req.uid, m.price)) return fail(res, 'Недостаточно средств на балансе');
  let text = '';
  if (keys) { text = m.keys.shift(); setSetting('menu', all); }
  const o = addOrder({ id: newId('ord'), uid: req.uid, kind: 'custom', title: m.title, amount: m.price, status: keys ? 'delivered' : 'awaiting_manual', note: keys ? '' : 'Администратор выдаст товар вручную', data: { item: m.id, text, recipient: extra } });
  if (!keys) notifyAdmins(`🛒 <b>Заказ</b>: ${esc(m.title)} · ${m.price} ₴\nID <code>${req.uid}</code>${req.user.username ? ' @' + esc(req.user.username) : ''}${extra ? '\n' + esc(m.ask || 'Данные') + ': ' + esc(extra) : ''}\nАдминка → «Заказы» → «Выдано».`);
  res.json({ ok: true, order: orderOut(o) });
});
app.get('/api/file/:name', (req, res) => { const n = path.basename(req.params.name); if (!/^[a-f0-9]{16}\.[a-z0-9]{2,5}$/i.test(n)) return res.status(404).end(); res.set('Cache-Control', 'public, max-age=604800'); res.sendFile(path.join(UPLOADS, n), e => e && !res.headersSent && res.status(404).end()); });

// ───────── пополнение ─────────
const amountOf = (req, res) => { const a = round2(Number(req.body.amount)), min = Number(setting('pay').min_topup) || 50; if (!(a >= min && a <= 100000)) { fail(res, `Сумма от ${min} до 100 000 ₴`); return null; } return a; };
// Есть неоплаченный счёт того же способа → 409; клиент решает: вернуться к старому или создать новый (replace: true отменит старый).
async function singlePending(req, res, method) {
  const old = pay.pendingFor(req.uid).filter(t => t.method === method);
  if (!old.length) return true;
  if (!req.body.replace) { res.status(409).json({ error: 'Есть неоплаченный счёт', pending: pay.topupView(old[0]) }); return false; }
  for (const t of old) await pay.cancelTopup(t);
  return true;
}
app.get('/api/topup/pending', user, (req, res) => res.json({ items: pay.pendingFor(req.uid).map(pay.topupView) }));
app.post('/api/topup/mono', user, async (req, res) => {
  if (!pay.monoConfigured() || !pay.monoCard().number) return fail(res, 'Оплата картой пока не настроена', 503);
  const a = amountOf(req, res); if (a == null) return; if (!(await singlePending(req, res, 'mono'))) return;
  res.json(pay.topupView(pay.createMono(req.uid, a)));
});
app.post('/api/topup/crypto', user, async (req, res) => {
  if (!pay.cryptoConfigured()) return fail(res, 'Crypto Bot пока не настроен', 503);
  const a = amountOf(req, res); if (a == null) return; if (!(await singlePending(req, res, 'crypto'))) return;
  try { res.json(pay.topupView(await pay.createCrypto(req.uid, a))); } catch (e) { fail(res, e.message, 502); }
});
app.post('/api/topup/ton', user, async (req, res) => {
  const a = amountOf(req, res); if (a == null) return; if (!(await singlePending(req, res, 'ton'))) return;
  try { res.json(pay.topupView(await pay.createTon(req.uid, a))); } catch (e) { fail(res, e.message, 503); }
});
const ownTopup = (req, res) => { const t = topups()[req.params.id]; if (!t || t.uid !== req.uid) { fail(res, 'Не найдено', 404); return null; } return t; };
app.post('/api/topup/:id/check', user, async (req, res) => { const t = ownTopup(req, res); if (!t) return; res.json({ status: await pay.checkTopup(t), balance: balance(req.uid) }); });
app.post('/api/topup/:id/cancel', user, async (req, res) => { const t = ownTopup(req, res); if (!t) return; res.json({ ok: await pay.cancelTopup(t), status: t.status }); });
app.get('/api/topup/:id', user, (req, res) => { const t = ownTopup(req, res); if (t) res.json({ ...pay.topupView(t), balance: balance(req.uid) }); });

// ───────── админка (только ADMIN_IDS, вход из профиля мини-аппа) ─────────
const sessions = new Map();
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
app.post('/api/admin/session', user, (req, res) => {
  if (!isAdmin(req.uid)) return fail(res, 'Нет прав администратора', 403);
  const t = crypto.randomBytes(24).toString('hex'); sessions.set(t, { uid: req.uid, exp: Date.now() + 86400_000 });
  res.setHeader('Set-Cookie', `mimu_adm=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${PROD ? '; Secure' : ''}`); res.json({ ok: true });
});
const admin = (req, res, next) => { const s = sessions.get(cookies(req).mimu_adm); s && s.exp > Date.now() && isAdmin(s.uid) ? next() : res.status(401).json({ error: 'unauthorized' }); };
app.get('/admin/api/tgdebug', admin, async (req, res) => {
  try { const c = await tg('getChat', { chat_id: String(req.query.uid || '').replace(/\D/g, '') }); const keep = {}; for (const k of Object.keys(c)) if (/color|emoji|gift|background|accent|profile|first_name|username/i.test(k)) keep[k] = c[k]; res.json(keep); }
  catch (e) { res.status(400).json({ error: String(e.message || e) }); }
});
app.use('/admin/api', admin);
const secretOk = k => !!process.env[k];
app.get('/admin/api/state', async (req, res) => {
  let wallet = null; if (ton.mnemonicSet()) wallet = await ton.status().catch(e => ({ error: e.message }));
  res.json({
    shop: setting('shop'), icons: iconsOut(), menu: cleanMenu(menuAll()), prices: setting('prices'), rates: setting('rates'), pay: setting('pay'), countries: setting('countries'), live: ratesInfo(),
    env: { BOT_TOKEN: secretOk('BOT_TOKEN'), ADMIN_IDS: adminIds().length > 0, WEBAPP_URL: !!process.env.WEBAPP_URL, LOLZ_TOKEN: lolz.configured(), MONOBANK_API_TOKEN: pay.monoConfigured(), CRYPTO_PAY_TOKEN: pay.cryptoConfigured(), TON_MNEMONIC: ton.mnemonicSet(), FRAGMENT: fragment.configured(), nft_conn: !!setting('nft_conn_id') }, wallet,
    stats: { users: Object.keys(users()).length, orders: Object.keys(orders()).length, balance_total: round2(Object.values(users()).reduce((s, u) => s + (u.balance || 0), 0)) },
  });
});
app.put('/admin/api/settings', (req, res) => {
  const b = req.body || {}, num = v => Math.max(0, Number(v) || 0);
  if (b.shop) { const s = setting('shop'); for (const k of ['name', 'description', 'channel_url', 'youtube_url', 'support_url', 'chat_url']) if (k in b.shop) s[k] = String(b.shop[k] ?? '').trim(); setSetting('shop', s); }
  if (b.prices) setSetting('prices', { star_uah: num(b.prices.star_uah), premium: Object.fromEntries([3, 6, 12].map(m => [m, num(b.prices.premium?.[m])])) });
  if (b.rates) { const r = b.rates; setSetting('rates', { ton_mode: r.ton_mode === 'manual' ? 'manual' : 'site', ton_manual: num(r.ton_manual), ton_discount: Math.abs(Number(r.ton_discount) || 0), usd_mode: r.usd_mode === 'manual' ? 'manual' : 'site', usd_manual: num(r.usd_manual), rub_uah: num(r.rub_uah) || 0.46 }); }
  if (b.pay) { const p = b.pay; setSetting('pay', { mono_card: String(p.mono_card || '').replace(/\s+/g, ' ').trim(), mono_holder: String(p.mono_holder || '').trim(), ton_address: String(p.ton_address || '').trim(), min_topup: num(p.min_topup) || 50, mono_ttl_min: num(p.mono_ttl_min) || 30 }); }
  if (b.icons) setSetting('icons', Object.fromEntries(Object.keys(DEFAULTS.icons).map(k => [k, cleanRef(b.icons[k])])));
  if (Array.isArray(b.menu)) setSetting('menu', cleanMenu(b.menu));
  if (Array.isArray(b.countries)) setSetting('countries', b.countries.map(c => ({ code: String(c.code || '').toUpperCase().slice(0, 2), name: String(c.name || '').trim(), flag: String(c.flag || '').trim(), price: num(c.price), active: !!c.active, emoji_id: cleanRef(c.emoji_id) })).filter(c => /^[A-Z]{2}$/.test(c.code) && c.name));
  res.json({ ok: true });
});
const upload = multer({ storage: multer.diskStorage({ destination: UPLOADS, filename: (r, f, cb) => cb(null, crypto.randomBytes(8).toString('hex') + path.extname(f.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '')) }), limits: { fileSize: 20 * 1024 * 1024 } });
app.post('/admin/api/hero', upload.single('file'), (req, res) => { if (!req.file) return fail(res, 'Нет файла'); const s = setting('shop'); s.hero_file = req.file.filename; setSetting('shop', s); res.json({ ok: true }); });
app.post('/admin/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) return fail(res, 'Нет файла'); const ext = path.extname(req.file.filename).toLowerCase();
  if (!['.jpg', '.jpeg', '.png', '.webp', '.gif', '.json'].includes(ext)) { fs.unlink(req.file.path, () => {}); return fail(res, 'Нужна картинка (jpg/png/webp/gif) или Lottie .json'); }
  if (ext === '.json') { try { const j = JSON.parse(fs.readFileSync(req.file.path, 'utf8')); if (!j.layers) throw 0; } catch { fs.unlink(req.file.path, () => {}); return fail(res, 'Это не Lottie-анимация'); } }
  res.json({ ok: true, file: req.file.filename, ref: ext === '.json' ? 'f:' + req.file.filename : '' });
});
app.get('/admin/api/stickers', (req, res) => res.json({ stickers: fs.readdirSync(path.join(ROOT, 'public/stickers')).filter(f => f.endsWith('.json')).map(f => 's:' + f.slice(0, -5)), emoji: fs.readdirSync(path.join(ROOT, 'emoji_bundle')).map(f => f.slice(0, -5)) }));
app.delete('/admin/api/hero', (req, res) => { const s = setting('shop'); s.hero_file = ''; setSetting('shop', s); res.json({ ok: true }); });

app.get('/admin/api/orders', (req, res) => res.json({ orders: Object.values(orders()).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 200).map(o => ({ ...orderOut(o), uid: o.uid, data: o.data })) }));
app.post('/admin/api/orders/:id/deliver', (req, res) => {
  const o = orders()[req.params.id]; if (!o || !['awaiting_manual', 'uncertain'].includes(o.status)) return fail(res, 'Нельзя выдать этот заказ');
  updOrder(o.id, { status: 'delivered', note: '' });
  if (o.kind === 'nft' && nft()[o.data?.nft]) { nft()[o.data.nft].status = 'sold'; save(); }
  notify(o.uid, `✅ ${esc(o.title)} выдан${o.data?.recipient ? ' → ' + esc(o.data.recipient) : ''}.`); res.json({ ok: true });
});
app.post('/admin/api/orders/:id/refund', (req, res) => {
  const o = orders()[req.params.id]; if (!o || !['awaiting_manual', 'uncertain', 'processing'].includes(o.status)) return fail(res, 'Нельзя вернуть этот заказ');
  credit(o.uid, o.amount); updOrder(o.id, { status: 'refunded', note: 'Деньги возвращены на баланс' });
  if (o.kind === 'nft' && nft()[o.data?.nft]?.status === 'reserved') { nft()[o.data.nft].status = 'available'; save(); }
  notify(o.uid, `↩️ Заказ «${esc(o.title)}» отменён, ${o.amount} ₴ возвращены на баланс.`); res.json({ ok: true });
});
app.get('/admin/api/users/:id', (req, res) => { const u = getUser(req.params.id); u ? res.json(u) : fail(res, 'Пользователь не найден (он должен хотя бы раз открыть магазин)', 404); });
app.post('/admin/api/users/:id/balance', (req, res) => {
  const a = round2(Number(req.body.amount)); if (!getUser(req.params.id) || !a) return fail(res, 'Неверные данные');
  if (a > 0) credit(req.params.id, a); else if (!spend(req.params.id, -a)) return fail(res, 'Недостаточно средств у пользователя');
  ledger().push({ id: newId('led'), uid: String(req.params.id), amount: a, at: now(), note: String(req.body.note || '').slice(0, 80) }); save();
  notify(req.params.id, a > 0 ? `💰 Администратор начислил вам ${a} ₴.` : `Администратор списал ${-a} ₴.`); res.json({ ok: true, balance: balance(req.params.id) });
});
// NFT-каталог
app.get('/admin/api/nft', (req, res) => res.json({ items: Object.values(nft()).sort((a, b) => a.sort - b.sort) }));
const slugOf = t => { const m = /(?:t\.me|telegram\.me)\/nft\/([A-Za-z0-9_-]+)/i.exec(String(t)); return m ? m[1] : (/^[A-Za-z0-9_]+-\d+$/.test(String(t).trim()) ? String(t).trim() : null); };
const prettyTitle = s => { const i = s.lastIndexOf('-'); return i < 0 ? s : `${s.slice(0, i).replace(/([a-z])([A-Z])/g, '$1 $2')} #${s.slice(i + 1)}`; };
app.post('/admin/api/nft', (req, res) => {
  const slug = slugOf(req.body.link || req.body.slug); if (!slug) return fail(res, 'Нужна ссылка вида https://t.me/nft/PlushPepe-1234');
  if (Object.values(nft()).some(n => n.slug.toLowerCase() === slug.toLowerCase() && n.status !== 'sold')) return fail(res, 'Этот NFT уже в каталоге');
  const id = String(nextNftId()); nft()[id] = { id, slug, title: String(req.body.title || '').trim() || prettyTitle(slug), price: Math.max(0, Number(req.body.price) || 0), status: 'available', sort: Number(id) }; save(); res.json(nft()[id]);
});
app.put('/admin/api/nft/:id', (req, res) => {
  const n = nft()[req.params.id]; if (!n) return fail(res, 'Не найдено', 404);
  if ('price' in req.body) n.price = Math.max(0, Number(req.body.price) || 0); if (req.body.title) n.title = String(req.body.title).trim();
  if (['available', 'hidden', 'sold'].includes(req.body.status)) n.status = req.body.status; save(); res.json(n);
});
app.delete('/admin/api/nft/:id', (req, res) => { delete nft()[req.params.id]; save(); res.json({ ok: true }); });
app.post('/admin/api/nft/import', async (req, res) => {        // импорт со склада (Business-подключение)
  const cid = setting('nft_conn_id'); if (!cid) return fail(res, 'Склад не подключён: Telegram → Настройки → Business → Чат-боты → добавьте бота');
  try {
    let offset = '', added = 0;
    for (let i = 0; i < 30; i++) {
      const r = await tg('getBusinessAccountGifts', { business_connection_id: cid, offset: offset || undefined, limit: 100 });
      for (const g of r.gifts || []) {
        const name = g.type === 'unique' && g.gift?.name; if (!name || Object.values(nft()).some(n => n.slug.toLowerCase() === name.toLowerCase())) continue;
        const id = String(nextNftId()); nft()[id] = { id, slug: name, title: prettyTitle(name), price: 0, status: 'hidden', sort: Number(id), owned_gift_id: g.owned_gift_id }; added++;
      }
      offset = r.next_offset; if (!offset) break;
    }
    save(); res.json({ ok: true, added });
  } catch (e) { fail(res, e.message, 502); }
});

app.use('/admin', express.static(path.join(ROOT, 'admin')));
app.use(express.static(path.join(ROOT, 'public'), { etag: false, setHeaders: r => r.setHeader('Cache-Control', 'no-store') }));
app.get(/^\/(?!api\/|admin).*/, (req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Внутренняя ошибка' }); });

app.listen(PORT, () => {
  console.log(`Mimu Store: http://localhost:${PORT}/  |  админка: /admin/`);
  if (PROD && !process.env.BOT_TOKEN) console.warn('⚠️ NODE_ENV=production, но BOT_TOKEN не задан — вход в мини-апп будет закрыт');
  startRates(); pay.startPayments(); startBot();
});
