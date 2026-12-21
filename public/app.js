'use strict';
const TG = window.Telegram && window.Telegram.WebApp;
try { TG && (TG.ready(), TG.expand(), TG.disableVerticalSwipes && TG.disableVerticalSwipes()); } catch (e) {}
// как в Portal: полноэкранный режим и нативная кнопка «Назад» Telegram (там, где системные кнопки)
const nativeBack = !!(TG && TG.BackButton && TG.isVersionAtLeast && TG.isVersionAtLeast('6.1') && TG.platform && TG.platform !== 'unknown');
try { if (nativeBack) document.documentElement.classList.add('tgback'); if (TG && TG.requestFullscreen && TG.isVersionAtLeast('8.0') && /ios|android/.test(TG.platform) && !TG.isFullscreen) TG.requestFullscreen(); } catch (e) {}
const openSheets = () => [...document.querySelectorAll('#layer > div:not(.out)')];
function syncBack() { if (!nativeBack) return; try { (openSheets().length || (typeof S !== 'undefined' && S.stack.length)) ? TG.BackButton.show() : TG.BackButton.hide(); } catch (e) {} }
nativeBack && TG.BackButton.onClick(() => { const o = openSheets(); if (o.length) return o.pop().close(); if (S.stack.length) { S.stack.pop(); render(); } });
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Number(n || 0)).replace(/ | /g, ' ');
const money = n => `${fmt(n)} ₴`;
async function api(path, body, method) {
  const r = await fetch(path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', 'x-telegram-init-data': (TG && TG.initData) || '' }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || 'Ошибка'); e.status = r.status; throw e; }
  return d;
}
function toast(t) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), 2800); }
const openLink = u => { if (!u) return; try { /t\.me\//.test(u) && TG && TG.openTelegramLink ? TG.openTelegramLink(u) : TG && TG.openLink ? TG.openLink(u) : window.open(u, '_blank'); } catch (e) { window.open(u, '_blank'); } };
const copy = async t => { try { await navigator.clipboard.writeText(String(t)); toast('Скопировано'); } catch (e) { toast(String(t)); } };
const haptic = () => { try { TG && TG.HapticFeedback && TG.HapticFeedback.impactOccurred('light'); } catch (e) {} };

// премиум-эмодзи (анимированные стикеры Telegram): ID задаются в админке; без ID или без Lottie остаётся обычный эмодзи
const emojiCache = new Map();
const ico = (id, fb, px) => `<span class="tge" ${id ? `data-e="${esc(id)}"` : ''} style="display:inline-flex;align-items:center;justify-content:center;width:${px}px;height:${px}px;font-size:${Math.round(px * .8)}px;line-height:1">${fb}</span>`;
async function hydrateEmoji(root = document) {
  const els = [...root.querySelectorAll('.tge[data-e]:not([data-done])')]; if (!els.length) return;
  let L; try { L = await loadLottie(); } catch (e) { return; }
  for (const el of els) {
    el.dataset.done = '1';
    try {
      const id = el.dataset.e, url = id.startsWith('s:') ? '/stickers/' + id.slice(2) + '.json' : id.startsWith('f:') ? '/api/file/' + id.slice(2) : '/api/emoji/' + encodeURIComponent(id);
      if (!emojiCache.has(id)) emojiCache.set(id, fetch(url).then(r => r.ok ? r.json() : Promise.reject()));
      const data = await emojiCache.get(id); el.textContent = '';
      L.loadAnimation({ container: el, renderer: 'svg', loop: true, autoplay: true, animationData: JSON.parse(JSON.stringify(data)) });
    } catch (e) { /* остаётся обычный эмодзи */ }
  }
}
const fullName = u => [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || (u.username ? '@' + u.username : 'Профиль');
const S = { boot: null, tab: 'home', stack: [], style: null };
const EYE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 5C6.5 5 2.7 9.2 1.5 11.4a1.2 1.2 0 0 0 0 1.2C2.7 14.8 6.5 19 12 19s9.3-4.2 10.5-6.4a1.2 1.2 0 0 0 0-1.2C21.3 9.2 17.5 5 12 5Zm0 11.2a4.2 4.2 0 1 1 0-8.4 4.2 4.2 0 0 1 0 8.4Zm0-2.2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>';
const eyeBtn = slug => `<button class="eye" data-link="https://t.me/nft/${esc(slug)}" aria-label="Посмотреть в Telegram">${EYE}</button>`;
const nftParts = (slug, title) => ({ num: (String(slug).match(/-(\d+)$/) || [])[1], name: String(title || '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s*#\d+\s*$/, '') });
const nftHero = (slug, name, num) => `<div class="nfthero"><img alt="" src="/api/nftimg/${esc(String(slug))}" onerror="this.remove()">${eyeBtn(slug)}</div><div class="nfthead"><b>${esc(name)}</b>${num ? `<span>#${esc(num)}</span>` : ''}</div>`;
const ORDER_ICON = { account: 'accounts', stars: 'stars', premium: 'premium', nft: 'nft' };
const orderIcon = (o, px) => o.kind === 'nft' && o.slug ? `<img class="oimg" alt="" src="/api/nftimg/${esc(o.slug)}" style="width:${px}px;height:${px}px" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'🎁'}))">` : ico(S.boot.icons[ORDER_ICON[o.kind]] || '', ICON[ORDER_ICON[o.kind]] || '🛍', px);
const fullDate = s => new Date(s).toLocaleString('ru-RU', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const ICON = { accounts: '✈️', stars: '⭐️', premium: '💎', nft: '🎁' };

// ───────── шаблоны (разметка и классы из оригинального дизайна) ─────────
const tileBtn = (act, icon, name, sub, tag, i, type, m) => {
  m = m || {}; const st = [];
  if (m.bg) st.push(`background:${m.bg2 ? `linear-gradient(135deg,${m.bg},${m.bg2})` : m.bg}`);
  if (m.bgimg) st.push(`background-image:linear-gradient(rgba(0,0,0,.28),rgba(0,0,0,.28)),url(/api/file/${m.bgimg});background-size:cover;background-position:center`);
  const fg = m.fg || ((m.bg || m.bgimg) ? (m.bgimg ? 'light' : '') : '');
  return `<button data-act="${act}" class="tile t-${type || 'custom'}${m.size === 2 ? ' wide' : ''}${fg ? ' fg-' + fg : ''}${m.bg || m.bgimg ? ' custom' : ''}" style="animation-delay:${i * 50}ms;${st.join(';')}">
  <span class="t-ic">${icon}</span>${tag ? `<span class="t-tag">${tag}</span>` : ''}
  <span class="t-txt"><span class="t-name">${name}</span><span class="t-price">${sub}</span></span></button>`;
};
const priceSub = (n, from) => n > 0 ? `${from ? '<span>от</span>' : ''}<b>${fmt(n)}</b><span>₴</span>` : `<span>скоро</span>`;

function hero() {
  const b = S.boot, u = b.user, ava = u.photo_url ? `<img src="${esc(u.photo_url)}" alt="">` : esc((u.first_name || u.username || 'M').trim()[0] || 'M').toUpperCase();
  const nm = esc(b.shop.name || 'Mimu Store');
  return `<header class="top"><div class="brand"><span class="mark">m</span><b>${nm.toLowerCase().startsWith('mimu') ? 'mimu<i>' + nm.slice(4) + '</i>' : nm}</b></div><button data-act="nav:profile" aria-label="Профиль" class="avatar-btn"><span>${ava}</span></button></header>
  <section class="wallet"><div class="cap">Ваш баланс</div><div class="sum"><b>${fmt(u.balance)}</b><span>₴</span></div><div class="acts"><button data-act="topup" class="pill solid">＋ Пополнить</button><button data-act="nav:orders" class="pill">Покупки</button></div></section>
  <div class="sec">Каталог</div>`;
}
const pageH = (title, sub, back = true) => `<section class="page-h">${back ? '<button class="back" data-act="back"><svg width="9" height="15" viewBox="0 0 9 15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 1.5 1.8 7.5l5.7 6"/></svg>Назад</button>' : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</section>`;
const NAVI = [['home', 'Товары', '<path d="M7.9 7.3V6.9a4.1 4.1 0 0 1 8.2 0v.4h1.55c1 0 1.83.77 1.9 1.76l.72 9.64A2.8 2.8 0 0 1 17.48 21.7H6.52a2.8 2.8 0 0 1-2.79-3l.72-9.64A1.9 1.9 0 0 1 6.35 7.3H7.9Zm1.9 0h4.4v-.4a2.2 2.2 0 0 0-4.4 0v.4Zm-.95 3.6a.95.95 0 1 0 0-1.9.95.95 0 0 0 0 1.9Zm6.3 0a.95.95 0 1 0 0-1.9.95.95 0 0 0 0 1.9Z"/>'],
  ['orders', 'История', '<path fill-rule="evenodd" clip-rule="evenodd" d="M3.6 3.8h16.8c.72 0 1.3.58 1.3 1.3v2.4c0 .72-.58 1.3-1.3 1.3H3.6c-.72 0-1.3-.58-1.3-1.3V5.1c0-.72.58-1.3 1.3-1.3ZM3.9 10h16.2v8.1a2.4 2.4 0 0 1-2.4 2.4H6.3a2.4 2.4 0 0 1-2.4-2.4V10Zm4.2 5.5 1.1-1.1 1.7 1.7 3.9-3.9 1.1 1.1-5 5-2.8-2.8Z"/>'],
  ['about', 'О шопе', '<path d="M12 2.3a9.7 9.7 0 1 0 0 19.4 9.7 9.7 0 0 0 0-19.4Zm0 5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Zm1.15 9.35a1.15 1.15 0 0 1-2.3 0V12.1a1.15 1.15 0 0 1 2.3 0v4.55Z"/>']];
function nav() {
  const items = NAVI.concat([['profile', 'Профиль', '<circle cx="12" cy="7.4" r="4.3"/><path d="M12 13.6c-4.35 0-7.9 2.6-7.9 5.8 0 1.05.85 1.9 1.9 1.9h12c1.05 0 1.9-.85 1.9-1.9 0-3.2-3.55-5.8-7.9-5.8Z"/>']]);
  const idx = Math.max(0, items.findIndex(n => n[0] === S.tab)); S.navTo = idx;
  return `<nav class="nav"><div class="bar"><span class="ind" style="--i:${S.navFrom ?? idx}"></span>${items.map(([k, l, p]) => `<button type="button" data-act="nav:${k}" aria-label="${l}" class="${S.tab === k ? 'on' : ''}"><svg viewBox="0 0 24 24">${p}</svg>${l}</button>`).join('')}</div></nav>`;
}
function countUp(el) {
  const to = Number(String(el.textContent).replace(/\D/g, '')) || 0, from = S.lastBal ?? 0; S.lastBal = to; if (from === to || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const t0 = performance.now(), d = 700; (function f(t) { const k = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(Math.round(from + (to - from) * e)); if (k < 1) requestAnimationFrame(f); })(t0);
}

// ───────── экраны ─────────
const V = {};
V.home = () => {
  const b = S.boot, minAcc = Math.min(...b.countries.map(c => c.price).filter(x => x > 0), Infinity);
  const tiles = b.menu.map(m => {
    const icon = ico(m.icon || b.icons[m.type] || '', ICON[m.type] || '🛍', 44);
    let sub;
    if (m.type === 'accounts') sub = priceSub(isFinite(minAcc) && b.accounts_enabled ? minAcc : 0, true);
    else if (m.type === 'stars') sub = priceSub(b.stars.enabled ? b.stars.price : 0, true);
    else if (m.type === 'premium') sub = priceSub(b.premium.enabled ? Math.min(...Object.values(b.premium.prices).filter(x => x > 0)) : 0, true);
    else if (m.type === 'nft') sub = b.nft_count ? `<span>${b.nft_count} шт</span>` : priceSub(0);
    else sub = priceSub(m.price) + (m.stock != null ? `<span style="margin-left:auto">${m.stock ? m.stock + ' шт' : 'нет'}</span>` : '');
    return [m.type === 'custom' ? 'item:' + m.id : 'open:' + m.type, icon, esc(m.title), sub, esc(m.tag), m.type, m];
  });
  return hero() + `<div class="bento">${tiles.map((t, i) => tileBtn(t[0], t[1], t[2], t[3], t[4], i, t[5], t[6])).join('')}</div>`;
};
V.accounts = () => {
  const b = S.boot;
  return pageH('Telegram аккаунты', 'Выберите страну · без спамблока · авторег / саморег') + `<div class="wrap">${!b.accounts_enabled ? '<div class="empty">Продажа аккаунтов пока не настроена</div>' : b.countries.length ? b.countries.map(c => `<button class="row" data-act="country:${c.code}"><span class="ic">${c.emoji_id ? ico(c.emoji_id, esc(c.flag), 28) : esc(c.flag)}</span><span class="tx"><span class="t1 block">${esc(c.name)}</span><span class="t2 block">Выдача сразу после оплаты</span></span><span class="price">${fmt(c.price)}<span class="cur">₴</span></span></button>`).join('') : '<div class="empty">Нет доступных стран</div>'}</div>`;
};
V.stars = () => {
  const s = S.boot.stars; if (!s.enabled) return pageH('Telegram Stars', '', true) + '<div class="empty">Скоро будет доступно</div>';
  const pk = [50, 100, 250, 500, 1000, 2500];
  return pageH('Telegram Stars', `${fmt(s.price)} ₴ за звезду · выдача автоматически`) + `<div class="wrap"><div class="grid2">${pk.map(q => `<button class="pack${q === 500 ? ' hot' : ''}" data-act="starpick:${q}"><span class="p-ic">⭐️</span><span class="p-q">${fmt(q)}</span><span class="t2 muted">звёзд</span><span class="p-pr">${fmt(Math.ceil(q * s.price))}<span class="cur">₴</span></span></button>`).join('')}</div>
  <div class="card"><p class="lbl" style="margin-left:0">Своё количество (${s.min}–${fmt(s.max)})</p><input id="qty" class="inp" inputmode="numeric" placeholder="Например, 777"><div style="height:10px"></div><button class="btn" data-act="starcustom">Продолжить</button></div></div>`;
};
V.premium = () => {
  const p = S.boot.premium; if (!p.enabled) return pageH('Telegram Premium', '', true) + '<div class="empty">Скоро будет доступно</div>';
  return pageH('Telegram Premium', 'Подарок на аккаунт · выдача автоматически') + `<div class="wrap">${[3, 6, 12].filter(m => p.prices[m] > 0).map(m => `<button class="row" data-act="prempick:${m}"><span class="ic">${ico(S.boot.icons.premium, '💎', 28)}</span><span class="tx"><span class="t1 block">Premium · ${m} мес</span><span class="t2 block">Отправляется по @username</span></span><span class="price">${fmt(p.prices[m])}<span class="cur">₴</span></span></button>`).join('')}</div>`;
};
V.nft = async () => {
  const d = await api('/api/nft');
  return pageH('NFT подарки', 'Уникальные подарки Telegram') + `<div class="wrap">${d.items.length ? `<div class="grid2">${d.items.map(n => { const np = nftParts(n.slug, n.title); return `<div class="ncard" role="button" data-act="nftpick:${n.id}"><div class="nimg"><img alt="" src="/api/nftimg/${esc(n.slug)}" onerror="this.remove()">${eyeBtn(n.slug)}</div><div class="nname">${esc(np.name || n.title)}</div>${np.num ? `<div class="nnum">#${esc(np.num)}</div>` : ''}<div class="nprice">${fmt(n.price)} ₴</div></div>`; }).join('')}</div>` : '<div class="empty">Сейчас в наличии ничего нет</div>'}</div>`;
};
V.topup = async () => {
  const t = S.boot.topup, pend = await api('/api/topup/pending').then(d => d.items).catch(() => []), none = !t.mono && !t.crypto && !t.ton;
  S.pendList = pend;
  return pageH('Пополнить баланс', 'Все суммы — в гривнах') + `<div class="wrap">${pend.map(p => `<button class="row due" data-act="resume:${p.id}"><span class="ic">⏳</span><span class="tx"><span class="t1 block">Неоплаченный счёт · ${fmt(p.amount)} ₴</span><span class="t2 block">${METHOD[p.method][1]} · нажмите, чтобы продолжить</span></span><span class="go">›</span></button>`).join('')}<div class="card"><p class="lbl" style="margin-left:0">Сумма, ₴ (от ${t.min})</p><input id="amt" class="inp" inputmode="decimal" placeholder="${t.min}" value="${t.min}"><div class="chips" style="margin-top:10px">${[50, 100, 200, 500, 1000].map(a => `<button class="chip" data-act="amt:${a}">${a}</button>`).join('')}</div></div>
  ${none ? '<div class="empty">Способы оплаты пока не настроены</div>' : ''}
  ${t.mono ? `<button class="row" data-act="pay:mono"><span class="ic">${ico(S.boot.icons.mono, '💳', 28)}</span><span class="tx"><span class="t1 block">Карта Monobank</span><span class="t2 block">Автозачисление за 1–2 минуты</span></span><span class="go">›</span></button>` : ''}
  ${t.crypto ? `<button class="row" data-act="pay:crypto"><span class="ic">${ico(S.boot.icons.crypto, '🪙', 28)}</span><span class="tx"><span class="t1 block">Crypto Bot</span><span class="t2 block">USDT по курсу, автозачисление</span></span><span class="go">›</span></button>` : ''}
  ${t.ton ? `<button class="row" data-act="pay:ton"><span class="ic">${ico(S.boot.icons.ton, '💎', 28)}</span><span class="tx"><span class="t1 block">TON · Tonkeeper</span><span class="t2 block">Курс ${fmt(t.ton_rate)} ₴ за 1 TON</span></span><span class="go">›</span></button>` : ''}</div>`;
};
const MIC = { mono: ['mono', '💳', 'Monobank'], crypto: ['crypto', '🪙', 'Crypto Bot'], ton: ['ton', '💎', 'TON'] };
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
V.orders = async () => {
  const d = await api('/api/history'), st = { delivered: ['Выдано', 'ok'], processing: ['Выдаётся…', 'warn'], awaiting_manual: ['Ожидает выдачи', 'warn'], refunded: ['Возврат', 'bad'], uncertain: ['Проверяем', 'warn'], failed: ['Ошибка', 'bad'] };
  S.hist = d.items;
  const when = s => new Date(s).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const rows = d.items.map((h, i) => {
    let icon, title, sub = when(h.at), tag = '', act = `tx:${i}`, due = false;
    if (h.t === 'order') { const o = h.order, np = o.kind === 'nft' ? nftParts(o.slug, o.title) : null; icon = orderIcon(o, 46); title = np ? np.name + (np.num ? ' #' + np.num : '') : String(o.title).replace(/^[^\p{L}\p{N}]+/u, ''); if (o.recipient) sub += ' · ' + esc(o.recipient); const s = st[o.status] || [o.status, '']; tag = `<span class="tag ${s[1]}">${s[0]}</span>`; act = `order:${o.id}`; }
    else if (h.t === 'pending') { const m = MIC[h.method] || ['', '💰', 'Пополнение'], left = Math.max(0, Math.ceil((Date.parse(h.view.expires_at) - Date.now()) / 60000)); icon = ico(S.boot.icons[m[0]] || '', m[1], 28); title = 'Не оплачен · ' + m[2]; sub += ` · осталось ${left} мин`; tag = '<span class="tag bad">Ожидает оплаты</span>'; act = `pend:${i}`; due = true; }
    else if (h.t === 'topup') { const m = MIC[h.method] || ['', '💰', 'Пополнение']; icon = ico(S.boot.icons[m[0]] || '', m[1], 28); title = 'Пополнение · ' + m[2]; }
    else if (h.t === 'refund') { icon = ico(S.boot.icons.refund || '', '↩️', 28); title = 'Возврат · ' + String(h.title).replace(/^[^\p{L}\p{N}]+/u, ''); }
    else { icon = ico(S.boot.icons.admin || '', '🛠', 28); title = h.amount >= 0 ? 'От администратора' : 'Списание админом'; if (h.note) sub += ' · ' + esc(h.note); }
    return `<button class="row${due ? ' due' : ''}" data-act="${act}"><span class="ic oic">${icon}</span><span class="tx"><span class="t1 block truncate">${esc(title)}</span><span class="t2 block">${sub}</span></span><span style="text-align:right"><span class="price block ${due ? 'neg' : h.amount < 0 ? 'neg' : 'pos'}">${due ? fmt(h.amount) : sgn(h.amount)}<span class="cur">₴</span></span>${tag ? `<span style="display:block;margin-top:4px">${tag}</span>` : ''}</span></button>`;
  });
  const accBtn = `<button class="row" data-act="open:myaccs"><span class="ic">${ico(S.boot.icons.accounts || '', '✈️', 28)}</span><span class="tx"><span class="t1 block">Мои Telegram аккаунты</span><span class="t2 block">Номер, код входа, сброс сеансов</span></span><span class="go">›</span></button>`;
  return pageH('История', d.items.length ? 'Покупки и пополнения' : 'Здесь появятся покупки и пополнения', false) + `<div class="wrap">${accBtn}${rows.length ? rows.join('') : '<div class="empty">Операций пока нет</div>'}</div>`;
};
function cancelPending(t, thenNew) {
  dialog('Отменить платёж?', 'Если вы уже перевели деньги — не отменяйте платёж, а нажмите «Проверить оплату». Отменить этот платёж?', [
    { label: 'Да, отменить', cls: 'danger', fn: async () => { try { await api(`/api/topup/${t.id}/cancel`, {}); if (S.pay && S.pay.id === t.id) { stopPay(); S.pay = null; } toast('Платёж отменён'); if (thenNew) { S.stack = ['topup']; } render(); } catch (e) { toast(e.message); } } },
    { label: 'Назад', cls: 'sec' }]);
}
function showPending(h) {
  const t = h.view, m = MIC[t.method] || ['', '💰', 'Пополнение'], left = Math.max(0, Math.ceil((Date.parse(t.expires_at) - Date.now()) / 60000));
  const sh = sheet('', `<div class="ohero">${ico(S.boot.icons[m[0]] || '', m[1], 64)}</div><div class="nfthead"><b>Не оплачен · ${esc(m[2])}</b><span class="neg" style="opacity:1;font-size:26px;font-weight:800">${fmt(t.amount)} ₴</span></div>
  <div class="card" style="margin-top:12px">${kv([['Дата и время', esc(fullDate(h.at))], ['Способ', esc(m[2])], ['Осталось', `${left} мин`], ['Статус', '<span class="tag bad">Ожидает оплаты</span>']])}</div>
  <div class="stack"><button class="btn" id="pgo">Продолжить оплату</button><button class="btn danger" id="pcx">Отменить платёж</button><button class="btn sec" id="pnew">Отменить и создать новый</button></div>`);
  sh.querySelector('.sheet').classList.add('nft');
  $('#pgo', sh).onclick = () => { sh.close(); openPay(t); };
  $('#pcx', sh).onclick = () => { sh.close(); cancelPending(t, false); };
  $('#pnew', sh).onclick = () => { sh.close(); cancelPending(t, true); };
}
V.myaccs = async () => {
  const d = await api('/api/myaccounts'); S.accs = d.items;
  const when = x => { const t = Date.parse(x); return isNaN(t) ? '' : new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  return pageH('Мои Telegram аккаунты', d.items.length ? 'Нажмите на аккаунт — номер и код входа' : 'Купленные аккаунты появятся здесь') + `<div class="wrap">${d.items.length ? d.items.map((o, i) => `<button class="row" data-act="acc:${i}"><span class="ic">${ico(S.boot.icons.accounts || '', '✈️', 28)}</span><span class="tx"><span class="t1 block truncate">${esc(String(o.title).replace(/^[^\p{L}\p{N}]+/u, ''))}</span><span class="t2 block">${esc(o.phone || '')}${when(o.created_at) ? ' · ' + when(o.created_at) : ''}</span></span><span class="go">›</span></button>`).join('') : '<div class="empty">Вы ещё не покупали аккаунты</div>'}</div>`;
};
function showTx(h) {
  const m = h.t === 'topup' ? (MIC[h.method] || ['', '💰', 'Пополнение']) : null;
  const icon = h.t === 'topup' ? ico(S.boot.icons[m[0]] || '', m[1], 64) : h.t === 'refund' ? ico(S.boot.icons.refund || '', '↩️', 64) : ico(S.boot.icons.admin || '', '🛠', 64);
  const title = h.t === 'topup' ? 'Пополнение · ' + m[2] : h.t === 'refund' ? 'Возврат на баланс' : (h.amount >= 0 ? 'От администратора' : 'Списание админом');
  const sh = sheet('', `<div class="ohero">${icon}</div><div class="nfthead"><b>${esc(title)}</b><span class="${h.amount < 0 ? 'neg' : 'pos'}" style="opacity:1;font-size:26px;font-weight:800">${sgn(h.amount)} ₴</span></div>
  <div class="card" style="margin-top:12px">${kv([['Дата и время', esc(fullDate(h.at))], ...(h.t === 'topup' ? [['Способ', esc(m[2])]] : []), ...(h.title ? [['Заказ', esc(String(h.title).replace(/^[^\p{L}\p{N}]+/u, ''))]] : []), ...(h.note ? [['Комментарий', esc(h.note)]] : []), ['Статус', '<span class="tag ok">Выполнено</span>']])}</div>`);
  sh.querySelector('.sheet').classList.add('nft');
}
V.about = () => {
  const s = S.boot.shop, links = [['Канал', s.channel_url, '📣'], ['YouTube', s.youtube_url, '▶️'], ['Чат', s.chat_url, '💬'], ['Поддержка', s.support_url, '🛟']].filter(l => l[1]);
  return `<section class="about-h"><span class="logo">${ico(S.boot.icons.about, '🛒', 60)}</span><h1>${esc(s.name)}</h1><p>магазин для Telegram</p></section>
  <div class="wrap">${links.length ? `<div class="links">${links.map(l => `<button data-link="${esc(l[1])}" aria-label="${l[0]}"><span>${l[2]}</span>${l[0]}</button>`).join('')}</div>` : ''}
  ${s.description ? `<div class="card"><div class="muted" style="font-size:15px;color:var(--color-ink);white-space:pre-line">${esc(s.description)}</div></div>` : ''}</div>`;
};
V.profile = async () => {
  try { S.style = await (await fetch('/api/tgstyle?t=' + Date.now(), { cache: 'no-store', headers: { 'x-telegram-init-data': (TG && TG.initData) || '' } })).json(); } catch (e) {}
  const b = S.boot, u = b.user, orders = (await api('/api/orders')).orders, spent = orders.filter(o => !['refunded'].includes(o.status)).reduce((a, o) => a + o.amount, 0);
  const days = Math.max(1, Math.floor((Date.now() - Date.parse(u.created_at || Date.now())) / 864e5)), st = S.style || {}, pr = st.profile, dark = document.documentElement.dataset.theme !== 'light';
  const cols = pr ? (dark ? pr.dark : pr.light) : null, bg = cols ? `radial-gradient(circle farthest-corner at 50% 34%,${cols[0]} 0%,${cols[1]} 100%)` : 'transparent';
  const ava = u.photo_url ? `<img src="${esc(u.photo_url)}" alt="">` : esc((fullName(u).replace('@', '')[0] || 'M').toUpperCase());
  return `<section class="pbg${cols ? ' nftbg' : ''}" style="background:${bg};padding-top:calc(var(--safe-top) + 14px)"><div id="pats"></div><div style="display:flex;flex-direction:column;align-items:center;padding:0 20px 24px;text-align:center;position:relative;z-index:1"><div class="ava" style="margin:10px 0 12px">${ava}</div>
  <h1 style="margin:0;font-size:28px;font-weight:800;letter-spacing:-.04em;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${cols ? '#fff' : 'var(--color-ink)'}">${esc(fullName(u))}<span id="status" style="display:inline-block;width:26px;height:26px;vertical-align:-5px;margin-left:6px"></span></h1>
  <p style="margin:4px 0 12px;font-size:15px;color:${cols ? 'rgba(255,255,255,.75)' : 'var(--color-ink-dim)'}">${u.username ? '@' + esc(u.username) : 'ID ' + u.id}</p>
  <button data-act="topup" class="pill" style="background:rgba(255,255,255,.2);backdrop-filter:blur(8px);color:${cols ? '#fff' : 'var(--color-ink)'}">Баланс: ${money(u.balance)} ›</button></div></section>
  <div class="wrap" style="margin-top:16px"><div class="grid2"><button class="row" style="justify-content:center;font-weight:600" data-act="topup">${ico('s:money', '💵', 22)} Пополнить</button><button class="row" style="justify-content:center;font-weight:600" data-act="nav:orders">${ico('s:cart', '🛍', 22)} История</button></div>
  <div class="grid2"><div class="card"><div class="muted">Покупок</div><div class="big" style="margin-top:6px">${orders.length}</div><div class="muted" style="margin-top:6px">всего заказов</div></div><div class="card"><div class="muted">Потрачено</div><div class="big" style="margin-top:6px">${fmt(spent)}<span class="cur" style="font-size:22px">₴</span></div><div class="muted" style="margin-top:6px">за всё время</div></div>
  <div class="card"><div class="muted">С нами</div><div class="big" style="margin-top:6px">${days} дн.</div></div><button class="card" style="text-align:left" data-act="copyid"><div class="muted">ID ⧉</div><div class="big" style="margin-top:6px;font-size:24px">${u.id}</div><div class="muted" style="margin-top:6px">нужен для поддержки</div></button></div>
  ${u.is_admin ? '<button class="row" data-act="admin"><span class="ic">⚙️</span><span class="tx"><span class="t1 block">Админ-панель</span><span class="t2 block">Только для вас</span></span><span class="go">›</span></button>' : ''}</div>`;
};

// ───────── рендер ─────────
async function render() {
  const root = $('#root'), top = S.stack.length ? S.stack[S.stack.length - 1] : S.tab;
  let html;
  try { html = await V[top](); } catch (e) { html = `<div class="empty" style="padding-top:120px">${esc(e.message)}</div>`; }
  root.innerHTML = `<div class="app"><div id="scroller" class="scroller"><div class="view fade-up">${html}</div></div>${nav()}</div>`;
  syncBack();
  $('#scroller').scrollTop = 0;
  const ind = root.querySelector('.ind'); if (ind) requestAnimationFrame(() => requestAnimationFrame(() => { ind.style.setProperty('--i', S.navTo); S.navFrom = S.navTo; }));
  const bal = root.querySelector('.wallet .sum b'); if (bal) countUp(bal);
  hydrateEmoji();
  top === 'pay' ? startPayTimer() : stopPay();
  if (top === 'pay') $('#root').querySelectorAll('[data-c]').forEach(b => b.onclick = () => copy(b.dataset.c));
  if (top === 'profile') decorateProfile();
}
async function refreshBoot() { S.boot = await api('/api/bootstrap'); }
function go(tab) { S.tab = tab; S.stack = []; render(); }
function push(v) { S.stack.push(v); render(); }

// ───────── оформление профиля: символ-паттерн и эмодзи-статус (Telegram Premium / NFT) ─────────
let lottiePromise;
const loadLottie = () => lottiePromise || (lottiePromise = new Promise((ok, no) => { if (window.lottie) return ok(window.lottie); const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js'; s.onload = () => ok(window.lottie); s.onerror = no; document.head.appendChild(s); }));
async function emojiData(id) { const r = await fetch('/api/emoji/' + encodeURIComponent(id)); if (!r.ok) throw 0; return r.json(); }
async function decorateProfile() {
  const st = S.style; if (!st) return;
  try {
    const L = await loadLottie();
    if (st.status && $('#status')) L.loadAnimation({ container: $('#status'), renderer: 'svg', loop: true, autoplay: true, animationData: await emojiData(st.status) });
    if (st.profile && st.profile.pattern && $('#pats')) {
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-300px;top:0;width:96px;height:96px'; document.body.appendChild(box);
      const a = L.loadAnimation({ container: box, renderer: 'svg', loop: false, autoplay: false, animationData: await emojiData(st.profile.pattern) });
      await new Promise(r => a.addEventListener('DOMLoaded', r)); a.goToAndStop(0, true);
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(box.querySelector('svg'))); box.remove();
      const W = $('.pbg').clientWidth, cx = W / 2, cy = 150, pos = [];
      for (const [r, n, s0] of [[78, 6, 0], [124, 10, .3], [172, 14, .1]]) for (let i = 0; i < n; i++) { const t = s0 + i / n * Math.PI * 2; pos.push([cx + Math.cos(t) * r * 1.35, cy + Math.sin(t) * r * .95, 30 - r / 14]); }
      $('#pats').innerHTML = pos.filter(p => p[0] > -10 && p[0] < W + 10).map(p => `<img class="pat" alt="" src="${url}" style="left:${p[0] - p[2] / 2}px;top:${p[1] - p[2] / 2}px;width:${p[2]}px;height:${p[2]}px;opacity:${Math.max(.06, .3 - Math.hypot(p[0] - cx, p[1] - cy) / 900).toFixed(2)}">`).join('');
    }
  } catch (e) { /* без lottie остаётся однотонный фон */ }
}

// ───────── окна ─────────
function sheet(title, body, onclose) {
  const layer = $('#layer'), el = document.createElement('div'); el.innerHTML = `<div class="scrim"></div><div class="sheet"><button class="x" aria-label="Закрыть">×</button><h2>${title}</h2><div class="sbody">${body}</div></div>`;
  layer.appendChild(el); let done = 0; const box = el.querySelector('.sheet'), scrim = el.querySelector('.scrim');
  const close = () => { if (done) return; done = 1; box.style.animation = 'none'; box.style.transform = ''; scrim.style.opacity = ''; el.classList.add('out'); setTimeout(() => el.remove(), 230); syncBack(); onclose && onclose(); };
  scrim.onclick = close; el.querySelector('.x').onclick = close;
  // свайп вниз: тянем шторку за любое место, если контент прокручен к началу (или за верхнюю полосу)
  let y0 = 0, dy = 0, drag = false, t0 = 0;
  box.addEventListener('touchstart', e => { if (done || e.touches.length !== 1) return; y0 = e.touches[0].clientY; dy = 0; drag = false; t0 = Date.now(); }, { passive: true });
  box.addEventListener('touchmove', e => {
    if (done) return; const d = e.touches[0].clientY - y0;
    if (!drag) { const top = y0 - box.getBoundingClientRect().top < 56; if (d > 6 && (box.scrollTop <= 0 || top)) { drag = true; box.style.animation = 'none'; box.style.transition = 'none'; } else return; }
    dy = Math.max(0, d); box.style.transform = `translateY(${dy}px)`; scrim.style.opacity = String(Math.max(0, 1 - dy / 420)); if (e.cancelable) e.preventDefault();
  }, { passive: false });
  const end = () => {
    if (!drag) return; drag = false; box.style.transition = '';
    if (dy > 110 || (dy > 40 && dy / Math.max(1, Date.now() - t0) > .6)) return close();
    box.style.transition = 'transform .3s var(--spring)'; box.style.transform = 'translateY(0)'; scrim.style.opacity = ''; setTimeout(() => { box.style.transition = ''; }, 320);
  };
  box.addEventListener('touchend', end); box.addEventListener('touchcancel', end);
  el.close = close; syncBack(); el.body = el.querySelector('.sbody'); hydrateEmoji(el); return el;
}
const busy = (btn, on) => { btn.disabled = on; if (on) { btn.dataset.t = btn.innerHTML; btn.innerHTML = '<span class="spin"></span>'; } else if (btn.dataset.t) btn.innerHTML = btn.dataset.t; };
const kv = rows => rows.map(([a, b]) => `<div class="kv"><span>${a}</span><b>${b}</b></div>`).join('');

function confirmSheet({ title, rows, note, button, action }) {
  const sh = sheet(title, `<div class="card" style="margin-top:8px">${kv(rows)}</div>${note ? `<p class="muted" style="margin:12px 4px 0">${note}</p>` : ''}<div class="stack"><button class="btn" id="go">${button}</button></div>`);
  $('#go', sh).onclick = async e => { const b = e.currentTarget; busy(b, true); try { await action(sh); } catch (err) { busy(b, false); toast(err.message); } };
  return sh;
}
async function afterMoney() { await refreshBoot(); render(); }

// аккаунты
function buyAccount(code) {
  const c = S.boot.countries.find(x => x.code === code); if (!c) return;
  confirmSheet({ title: `${esc(c.flag)} ${esc(c.name)}`, rows: [['Товар', 'Telegram аккаунт'], ['Тип', 'авторег / саморег'], ['Спамблок', 'нет'], ['К оплате', money(c.price)], ['Ваш баланс', money(S.boot.user.balance)]], note: 'Будет куплен самый подходящий аккаунт. Номер появится сразу после оплаты, код входа — по кнопке.', button: 'Купить',
    action: async sh => { const d = await api('/api/accounts/buy', { country: c.code, price: c.price }); sh.close(); await afterMoney(); showOrder(d.order); } });
}
function showOrder(o) {
  const done = o.status === 'delivered', isNft = o.kind === 'nft' && o.slug, np = isNft ? nftParts(o.slug, o.title) : null, plain = String(o.title).replace(/^[^\p{L}\p{N}]+/u, '');
  const head = isNft ? nftHero(o.slug, np.name, np.num) : `<div class="ohero">${orderIcon(o, 64)}</div><div class="nfthead"><b>${esc(plain)}</b></div>`;
  const stText = { delivered: 'Выдано', processing: 'Выдаётся…', awaiting_manual: 'Ожидает выдачи', refunded: 'Возврат на баланс', uncertain: 'Проверяем вручную' }[o.status] || o.status;
  const sh = sheet('', `${head}${isNft ? '<div class="card" id="attrs" hidden style="margin-top:12px"></div>' : ''}<div class="card" style="margin-top:12px">${kv([['Сумма', `<b style="font-size:19px">${money(o.amount)}</b>`], ['Дата и время', esc(fullDate(o.created_at))], ...(o.phone ? [['Номер', `<span id="ph">${esc(o.phone)}</span>`]] : []), ...(o.recipient ? [['Получатель', esc(o.recipient)]] : []), ...(o.text ? [['Выдача', `<span id="ot" style="word-break:break-all;user-select:all">${esc(o.text)}</span>`]] : []), ['Статус', `<span class="tag ${o.status === 'delivered' ? 'ok' : o.status === 'refunded' ? 'bad' : 'warn'}">${esc(stText)}</span>`], ['Заказ', `<span style="font-family:ui-monospace,monospace;font-size:13px">${esc(String(o.id).slice(-8))}</span>`]])}</div>${o.note && !done ? `<p class="muted" style="margin:12px 4px 0">${esc(o.note)}</p>` : ''}
  <div class="stack">${o.text ? '<button class="btn" id="cpt">Скопировать</button>' : ''}${o.kind === 'account' && done ? '<button class="btn" id="code">Получить код входа</button><button class="btn sec" id="cp">Скопировать номер</button><button class="btn sec" id="rs">Сбросить другие сеансы</button>' : ''}</div>`);
  sh.querySelector('.sheet').classList.add('nft'); if (isNft) { nftAnim(sh, o.slug); nftInfo(sh, o.slug); }
  if (o.text) $('#cpt', sh).onclick = () => copy(o.text);
  if (o.kind === 'account' && done) {
    $('#cp', sh).onclick = () => copy(o.phone);
    $('#code', sh).onclick = async e => { const b = e.currentTarget; busy(b, true); try { const d = await api(`/api/orders/${o.id}/code`, {}); busy(b, false); d.code ? (b.innerHTML = `Код: <b style="letter-spacing:.1em">${esc(d.code)}</b>`, copy(d.code)) : toast('Код пока не пришёл — запросите вход в Telegram и повторите'); } catch (err) { busy(b, false); toast(err.message); } };
    $('#rs', sh).onclick = async e => { if (!confirm('Сбросить все остальные сеансы этого аккаунта?')) return; const b = e.currentTarget; busy(b, true); try { await api(`/api/orders/${o.id}/reset`, {}); toast('Сеансы сброшены'); } catch (err) { toast(err.message); } busy(b, false); };
  }
}
// свои товары из меню
function openItem(id) {
  const m = S.boot.menu.find(x => x.id === id); if (!m) return;
  const out = m.stock === 0, can = m.price > 0 && !out;
  const sh = sheet(esc(m.title), `${m.photo ? `<img alt="" src="/api/file/${esc(m.photo)}" style="width:100%;max-height:260px;object-fit:cover;border-radius:18px;margin-top:8px">` : ''}
    ${m.desc ? `<p style="margin:12px 2px 0;white-space:pre-line;font-size:14.5px;line-height:1.45">${esc(m.desc)}</p>` : ''}
    <div class="card" style="margin-top:12px">${kv([['Цена', money(m.price)], ['Ваш баланс', money(S.boot.user.balance)], ...(m.stock != null ? [['В наличии', out ? 'нет' : m.stock + ' шт']] : [])])}</div>
    ${m.ask ? `<input id="ex" class="inp" style="margin-top:10px" placeholder="${esc(m.ask)}" autocapitalize="off">` : ''}
    <div class="stack"><button class="btn" id="go" ${can ? '' : 'disabled'}>${can ? 'Купить' : out ? 'Нет в наличии' : 'Скоро'}</button></div>`);
  $('#go', sh).onclick = async e => {
    const b = e.currentTarget, extra = m.ask ? $('#ex', sh).value.trim() : ''; if (m.ask && !extra) return toast(m.ask);
    if (S.boot.user.balance < m.price) return toast('Недостаточно средств — пополните баланс');
    busy(b, true); try { const d = await api(`/api/menu/${m.id}/buy`, { extra }); sh.close(); await afterMoney(); showOrder(d.order); } catch (err) { busy(b, false); toast(err.message); }
  };
}
// Stars / Premium
function fragFlow(kind, qty, price, label) {
  const u = S.boot.user, sh = sheet(label, `<p class="muted" style="margin:6px 2px 10px">Кому отправить? Получатель увидит подарок без вашего аккаунта.</p><input id="un" class="inp" placeholder="@username" value="${u.username ? '@' + esc(u.username) : ''}" autocapitalize="off" autocorrect="off"><div class="stack"><button class="btn" id="chk">Проверить получателя</button></div>`);
  $('#chk', sh).onclick = async e => {
    const b = e.currentTarget, username = $('#un', sh).value; busy(b, true);
    try {
      const r = await api('/api/fragment/check', { kind, qty, username }); busy(b, false);
      sh.body.innerHTML = `<div class="card" style="margin-top:8px">${kv([['Товар', label], ['Получатель', esc(r.name)], ['К оплате', money(r.price)], ['Ваш баланс', money(S.boot.user.balance)]])}</div><div class="stack"><button class="btn" id="go">Оплатить с баланса</button></div>`;
      $('#go', sh).onclick = async e2 => {
        const b2 = e2.currentTarget; busy(b2, true);
        try { const d = await api('/api/fragment/buy', { kind, qty, username }); await refreshBoot(); render(); pollOrder(sh, d.order.id); } catch (err) { busy(b2, false); toast(err.message); }
      };
    } catch (err) { busy(b, false); toast(err.message); }
  };
}
async function pollOrder(sh, id) {
  sh.body.innerHTML = '<div class="empty"><div class="spin" style="margin:0 auto 14px;width:30px;height:30px"></div>Отправляем… это занимает до минуты</div>';
  for (let i = 0; i < 80; i++) {
    await new Promise(r => setTimeout(r, 3000));
    let o; try { o = await api('/api/orders/' + id); } catch (e) { continue; }
    if (o.status === 'processing') continue;
    await afterMoney(); sh.close(); showOrder(o); return;
  }
  sh.close(); toast('Заказ ещё выполняется — статус в разделе «Покупки»');
}
// NFT
async function nftAnim(sh, slug) {
  try {
    const box = sh.querySelector('.nfthero'); if (!box) return;
    const r = await fetch('/api/nftanim/' + encodeURIComponent(slug)); if (!r.ok) return;
    const data = await r.json(), L = await loadLottie(); if (!document.body.contains(box)) return;
    const el = document.createElement('div'); el.style.cssText = 'position:absolute;inset:0;opacity:0;transition:opacity .4s';
    box.appendChild(el); L.loadAnimation({ container: el, renderer: 'svg', loop: true, autoplay: true, animationData: data, rendererSettings: { preserveAspectRatio: 'xMidYMid slice' } }); requestAnimationFrame(() => el.style.opacity = 1);
  } catch (e) { /* остаётся картинка */ }
}
async function nftInfo(sh, slug) {
  try {
    const r = await fetch('/api/nftinfo/' + encodeURIComponent(slug)); if (!r.ok) return; const d = await r.json(); if (!d.attrs || !d.attrs.length) return;
    const box = sh.querySelector('#attrs'); if (!box) return;
    box.innerHTML = d.attrs.map(a => `<div class="kv"><span>${esc(a.k)}</span><b>${esc(a.v)}${a.r ? ` <i class="rar">${esc(a.r)}</i>` : ''}</b></div>`).join(''); box.hidden = false;
  } catch (e) {}
}
function buyNft(id, items) {
  const n = items.find(x => String(x.id) === String(id)); if (!n) return;
  const num = (String(n.slug).match(/-(\d+)$/) || [])[1], name = nftParts(n.slug, n.title).name;
  const sh = sheet('', `${nftHero(n.slug, name, num)}
  <div class="card" id="attrs" hidden style="margin-top:12px"></div>
  <div class="card" style="margin-top:12px">${kv([['Цена', `<b style="font-size:19px">${money(n.price)}</b>`], ['Ваш баланс', money(S.boot.user.balance)]])}</div>
  <input id="rc" class="inp" style="margin-top:10px" placeholder="@username получателя" value="${S.boot.user.username ? '@' + esc(S.boot.user.username) : ''}" autocapitalize="off">
  <div class="stack"><button class="btn" id="go">Купить подарок · ${money(n.price)}</button></div>`);
  sh.querySelector('.sheet').classList.add('nft');
  nftAnim(sh, n.slug); nftInfo(sh, n.slug);
  $('#go', sh).onclick = async e => { const b = e.currentTarget; busy(b, true); try { const d = await api(`/api/nft/${n.id}/buy`, { recipient: $('#rc', sh).value }); sh.close(); await afterMoney(); showOrder(d.order); } catch (err) { busy(b, false); toast(err.message); } };
}
// ───────── пополнение ─────────
const METHOD = { mono: ['💳', 'Карта Monobank', 'mono'], crypto: ['🪙', 'Crypto Bot', 'crypto'], ton: ['💎', 'TON · Tonkeeper', 'ton'] };
function dialog(title, text, buttons) {
  const sh = sheet(title, `<p class="muted" style="margin:6px 2px 4px;font-size:15px">${text}</p><div class="stack">${buttons.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${b.label}</button>`).join('')}</div>`);
  sh.querySelectorAll('[data-i]').forEach(el => el.onclick = async () => { const b = buttons[el.dataset.i]; sh.close(); b.fn && await b.fn(); });
  return sh;
}
async function startPay(method) {
  const amount = Number($('#amt').value), min = S.boot.topup.min; if (!(amount >= min)) return toast(`Минимальная сумма — ${min} ₴`);
  const m = METHOD[method];
  let old = null; try { old = (await api('/api/topup/pending')).items.find(t => t.method === method); } catch (e) {}
  if (old) return dialog('Есть неоплаченный счёт', `У вас уже есть неоплаченный счёт на <b>${fmt(old.amount)} ₴</b> (${m[1]}). Создать новый на ${fmt(amount)} ₴ или вернуться к старому?<br><br>Новый счёт отменит старый.`, [
    { label: 'Вернуться к старому', fn: () => openPay(old) }, { label: 'Создать новый', cls: 'sec', fn: () => createPay(method, amount, true) }, { label: 'Отмена', cls: 'sec' }]);
  dialog('Создать заявку на оплату?', `Вы действительно хотите создать заявку на пополнение <b>${fmt(amount)} ₴</b> через «${m[1]}»?`, [{ label: 'Да, создать', fn: () => createPay(method, amount, false) }, { label: 'Отмена', cls: 'sec' }]);
}
async function createPay(method, amount, replace) {
  try { const t = await api('/api/topup/' + method, { amount, replace }); openPay(t); }
  catch (e) { toast(e.message); }
}
function openPay(t) { S.pay = t; S.stack = ['pay']; render(); if (t.method === 'crypto') openLink(t.link); }
let payTimer = null;
const stopPay = () => { clearInterval(payTimer); payTimer = null; };
V.pay = () => {
  const t = S.pay, m = METHOD[t.method];
  const body = t.method === 'mono'
    ? `<p class="muted" style="margin:0 4px 10px">Переведите <b>ровно</b> указанную сумму (с копейками): по ней мы автоматически находим платёж.</p><div class="card">${kv([['Сумма', `<b style="font-size:20px">${fmt(t.amount)} ₴</b> <button data-c="${t.amount}" style="color:var(--color-link)">копировать</button>`], ['Номер карты', `${esc(t.card)} <button data-c="${esc(String(t.card).replace(/\s/g, ''))}" style="color:var(--color-link)">копировать</button>`], ['Получатель', esc(t.holder || '—')]])}</div>`
    : t.method === 'ton'
      ? `<div class="card">${kv([['К оплате', `<b style="font-size:20px">${t.amount_ton} TON</b>`], ['Зачислим', money(t.amount)], ['Курс', `${fmt(t.rate)} ₴ за 1 TON`], ['Адрес', `<span style="font-size:12px">${esc(t.address)}</span> <button data-c="${esc(t.address)}" style="color:var(--color-link)">копировать</button>`], ['Комментарий', `${esc(t.comment)} <button data-c="${esc(t.comment)}" style="color:var(--color-link)">копировать</button>`]])}</div><p class="muted" style="margin:10px 4px 0">Комментарий (ваш Telegram ID) обязателен — иначе платёж не найдётся. В Tonkeeper он подставится сам.</p>`
      : `<div class="card">${kv([['Сумма', money(t.amount)], ['К оплате', `<b>${fmt(t.usd)} ${esc(t.asset)}</b>`], ['Курс', `${fmt(t.rate)} ₴ за $1`]])}</div><p class="muted" style="margin:10px 4px 0">Оплатите счёт в Crypto Bot — баланс пополнится автоматически.</p>`;
  return pageH(m[1], 'Счёт ожидает оплаты', false) + `<div class="wrap">${body}<div class="card" style="text-align:center"><div class="muted">Осталось на оплату</div><div class="big" id="left" style="margin-top:4px">—</div></div>
  <div class="stack" style="display:flex;flex-direction:column;gap:10px">${t.method === 'ton' ? '<button class="btn" data-act="tk">Оплатить в Tonkeeper</button>' : ''}${t.method === 'crypto' ? '<button class="btn" data-act="cb">Открыть Crypto Bot</button>' : ''}<button class="btn ${t.method === 'mono' ? '' : 'sec'}" id="chk" data-act="chk">Проверить оплату</button><p class="muted" id="pmsg" style="text-align:center;margin:0"></p><button class="btn danger" data-act="cancelpay">Отменить платёж</button><button class="btn sec" data-act="closepay">Позже (вернуться)</button></div></div>`;
};
function startPayTimer() {
  stopPay(); if (!S.pay) return;
  const tick = async () => {
    const left = Math.max(0, Date.parse(S.pay.expires_at) - Date.now()), el = $('#left'); if (el) el.textContent = `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
    if (left <= 0 && el) { stopPay(); toast('Время оплаты истекло'); S.pay = null; S.stack = ['topup']; render(); }
  };
  tick(); let n = 0;
  payTimer = setInterval(async () => {
    tick(); if (++n % 4) return;                                  // раз в ~4 сек смотрим баланс
    try { const b = await api('/api/bootstrap'); if (b.user.balance > S.boot.user.balance + 0.001) { stopPay(); S.boot = b; S.pay = null; S.stack = []; S.tab = 'home'; render(); toast('Баланс пополнен ✅'); } } catch (e) {}
  }, 1000);
}
async function checkPay(btn) {
  busy(btn, true); const msg = $('#pmsg'); msg.textContent = S.pay.method === 'mono' ? 'Идёт проверка платежа, подождите до минуты…' : 'Проверяем…';
  try {
    const r = await api(`/api/topup/${S.pay.id}/check`, {}); busy(btn, false);
    if (r.status === 'paid') { stopPay(); await refreshBoot(); S.pay = null; S.stack = []; S.tab = 'home'; render(); return toast('Баланс пополнен ✅'); }
    msg.textContent = { pending: 'Платёж пока не найден. Подождите немного и проверьте ещё раз.', expired: 'Время оплаты истекло — создайте новый счёт.', error: 'Сервис оплаты временно недоступен, повторите позже.', cancelled: 'Счёт отменён.' }[r.status] || '';
  } catch (e) { busy(btn, false); msg.textContent = e.message; }
}

// ───────── события ─────────
document.addEventListener('click', async e => {
  const l = e.target.closest('[data-link]'); if (l) { e.preventDefault(); return openLink(l.dataset.link); }
  const el = e.target.closest('[data-act]'); if (!el) return; const [act, arg] = el.dataset.act.split(':'); haptic();
  if (act === 'nav') return go(arg);
  if (act === 'back') { S.stack.pop(); return render(); }
  if (act === 'open') return push(arg);
  if (act === 'item') return openItem(arg);
  if (act === 'topup') return push('topup');
  if (act === 'country') return buyAccount(arg);
  if (act === 'starpick') return fragFlow('stars', Number(arg), Math.ceil(Number(arg) * S.boot.stars.price), `⭐️ ${fmt(arg)} Stars`);
  if (act === 'starcustom') { const q = Math.trunc(Number($('#qty').value)), s = S.boot.stars; return q >= s.min && q <= s.max ? fragFlow('stars', q, Math.ceil(q * s.price), `⭐️ ${fmt(q)} Stars`) : toast(`Количество: от ${s.min} до ${fmt(s.max)}`); }
  if (act === 'prempick') return fragFlow('premium', Number(arg), S.boot.premium.prices[arg], `💎 Premium · ${arg} мес`);
  if (act === 'nftpick') return buyNft(arg, (await api('/api/nft')).items);
  if (act === 'amt') { $('#amt').value = arg; return; }
  if (act === 'pay') return startPay(arg);
  if (act === 'resume') return openPay(S.pendList.find(p => p.id === arg));
  if (act === 'tk') return openLink(S.pay.tk_link);
  if (act === 'cb') return openLink(S.pay.link);
  if (act === 'chk') return checkPay(el);
  if (act === 'closepay') { stopPay(); S.pay = null; S.stack = []; S.tab = 'home'; return render(); }
  if (act === 'cancelpay') return dialog('Отменить платёж?', 'Если вы уже перевели деньги — не отменяйте платёж, а нажмите «Проверить оплату». Отменить этот платёж?', [{ label: 'Да, отменить', cls: 'danger', fn: async () => { try { await api(`/api/topup/${S.pay.id}/cancel`, {}); } catch (e) { toast(e.message); } stopPay(); S.pay = null; S.stack = ['topup']; render(); toast('Платёж отменён'); } }, { label: 'Назад', cls: 'sec' }]);
  if (act === 'acc') return showOrder(S.accs[Number(arg)]);
  if (act === 'pend') return showPending(S.hist[Number(arg)]);
  if (act === 'tx') return showTx(S.hist[Number(arg)]);
  if (act === 'order') { try { showOrder(await api('/api/orders/' + arg)); } catch (err) { toast(err.message); } return; }
  if (act === 'copyid') return copy(S.boot.user.id);
  if (act === 'admin') { try { await api('/api/admin/session', {}); location.href = '/admin/'; } catch (err) { toast(err.message); } }
});

(async function init() {
  $('#root').innerHTML = '<div class="empty" style="padding-top:40vh"><div class="spin" style="margin:0 auto"></div></div>';
  try { await refreshBoot(); } catch (e) { $('#root').innerHTML = `<div class="empty" style="padding-top:35vh">${esc(e.message)}</div>`; return; }
  fetch('/api/tgstyle', { cache: 'no-store', headers: { 'x-telegram-init-data': (TG && TG.initData) || '' } }).then(r => r.json()).then(s => { S.style = s; if (S.tab === 'profile' && !S.stack.length) render(); }).catch(() => {});
  const dl = new URLSearchParams(location.search).get('open'); if (['accounts', 'stars', 'premium', 'nft', 'topup', 'myaccs'].includes(dl)) S.stack = [dl];
  render();
})();
