'use strict';
const TG = window.Telegram && window.Telegram.WebApp;
try { TG && (TG.ready(), TG.expand(), TG.disableVerticalSwipes && TG.disableVerticalSwipes()); } catch (e) {}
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
const ICON = { accounts: '✈️', stars: '⭐️', premium: '💎', nft: '🎁' };

// ───────── шаблоны (разметка и классы из оригинального дизайна) ─────────
const tileBtn = (act, icon, name, sub, tag, i) => `<button data-act="${act}" class="relative grid w-full min-w-0 grid-rows-[58px_36px_auto] content-start gap-y-2.5 rounded-[22px] bg-tile p-3 text-left transition-transform active:scale-[0.97] animate-fade-up" style="animation-delay:${i * 45}ms">
  <span class="relative flex shrink-0 items-center justify-center" style="width:58px;height:58px"><span aria-hidden="true" class="absolute inset-0 rounded-full bg-[image:var(--spot-bg)]"></span><span class="relative flex">${icon}</span></span>
  ${tag ? `<span class="pointer-events-none absolute top-3 right-3 flex items-center gap-1"><span class="pointer-events-none flex shrink-0 items-center rounded-full bg-overlay/[0.08] px-2.5 py-[3px] text-[11.5px] leading-4 font-bold text-ink">${tag}</span></span>` : ''}
  <span class="relative block h-[36px] w-full overflow-hidden"><span class="line-clamp-2 leading-[18px] font-medium text-ink" style="font-size:14.5px">${name}</span></span>
  <span class="relative block w-full"><span class="flex items-baseline justify-between gap-2"><span class="flex items-baseline gap-[3px] tabular-nums text-ink">${sub}</span></span></span></button>`;
const priceSub = (n, from) => n > 0 ? `${from ? '<span class="text-[13px] leading-none font-medium text-ink-dim">от</span>' : ''}<span class="text-[19px] leading-none font-semibold tracking-[-0.02em]">${fmt(n)}</span><span class="text-[13px] leading-none font-medium text-ink-dim">₴</span>` : `<span class="text-[13px] leading-none font-medium text-ink-dim">скоро</span>`;

function hero() {
  const b = S.boot, u = b.user, ava = u.photo_url ? `<img src="${esc(u.photo_url)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:9999px">` : esc((u.first_name || u.username || 'M').trim()[0] || 'M').toUpperCase();
  return `<section class="px-4 pt-[calc(var(--safe-top)+12px)] pb-3"><div class="relative"><div class="on-media relative h-[196px] overflow-hidden rounded-[28px] bg-surface shadow-[var(--shadow-card)]">
  <div class="absolute inset-0"><img alt="" draggable="false" class="absolute inset-0 h-full w-full object-cover opacity-100" src="${esc(b.shop.hero)}"><div class="absolute inset-0 bg-[linear-gradient(200deg,rgba(0,0,0,0.05)_0%,rgba(0,0,0,0.25)_45%,rgba(0,0,0,0.72)_100%)]"></div></div>
  <div class="relative flex h-full flex-col justify-between p-5"><div class="flex items-start justify-between gap-3"><span class="block min-w-0 truncate text-[15px] leading-[1.25] font-semibold tracking-[-0.01em] text-white [text-shadow:0_1px_10px_rgba(0,0,0,0.5)]">${esc(b.shop.name)}</span>
  <div class="flex shrink-0 items-center gap-2"><button data-act="nav:profile" aria-label="Профиль" class="rounded-full ring-1 ring-white/[0.05] shadow-[0_4px_14px_rgba(0,0,0,0.45)] transition-transform active:scale-90"><span class="flex shrink-0 items-center justify-center rounded-full bg-surface-2 font-semibold text-ink" style="width:36px;height:36px;font-size:15px">${ava}</span></button></div></div>
  <div><span class="hero-shadow-sm text-[12px] font-semibold tracking-[0.08em] text-strong/60 uppercase">Баланс</span><div class="mt-0.5 flex items-center gap-1.5"><span class="hero-shadow flex items-baseline text-strong"><span class="text-[40px] leading-none font-bold tracking-[-0.04em] tabular-nums">${fmt(u.balance)}</span><span class="ml-1.5 text-[24px] leading-none font-semibold text-strong/55">₴</span></span>
  <span class="flex shrink-0" style="transform:translateY(1.5px)"><button data-act="topup" aria-label="Пополнить баланс" class="relative h-[26px] w-[26px] shrink-0 rounded-full border border-white/[0.06] bg-white/[0.08] backdrop-blur-md transition-transform active:scale-90"><span class="absolute top-1/2 left-1/2 h-[2px] w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"></span><span class="absolute top-1/2 left-1/2 h-3 w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"></span></button></span></div></div></div></div></div></section>`;
}
const pageH = (title, sub, back = true) => `<section class="page-h">${back ? '<button class="back" data-act="back">‹ Назад</button>' : ''}<h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</section>`;
const NAVI = [['home', 'Товары', '<path d="M7.9 7.3V6.9a4.1 4.1 0 0 1 8.2 0v.4h1.55c1 0 1.83.77 1.9 1.76l.72 9.64A2.8 2.8 0 0 1 17.48 21.7H6.52a2.8 2.8 0 0 1-2.79-3l.72-9.64A1.9 1.9 0 0 1 6.35 7.3H7.9Zm1.9 0h4.4v-.4a2.2 2.2 0 0 0-4.4 0v.4Zm-.95 3.6a.95.95 0 1 0 0-1.9.95.95 0 0 0 0 1.9Zm6.3 0a.95.95 0 1 0 0-1.9.95.95 0 0 0 0 1.9Z"/>'],
  ['orders', 'Покупки', '<path fill-rule="evenodd" clip-rule="evenodd" d="M3.6 3.8h16.8c.72 0 1.3.58 1.3 1.3v2.4c0 .72-.58 1.3-1.3 1.3H3.6c-.72 0-1.3-.58-1.3-1.3V5.1c0-.72.58-1.3 1.3-1.3ZM3.9 10h16.2v8.1a2.4 2.4 0 0 1-2.4 2.4H6.3a2.4 2.4 0 0 1-2.4-2.4V10Zm4.2 5.5 1.1-1.1 1.7 1.7 3.9-3.9 1.1 1.1-5 5-2.8-2.8Z"/>'],
  ['about', 'О шопе', '<path d="M12 2.3a9.7 9.7 0 1 0 0 19.4 9.7 9.7 0 0 0 0-19.4Zm0 5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Zm1.15 9.35a1.15 1.15 0 0 1-2.3 0V12.1a1.15 1.15 0 0 1 2.3 0v4.55Z"/>']];
function nav() {
  const idx = NAVI.findIndex(n => n[0] === S.tab), prof = S.tab === 'profile';
  return `<nav class="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-5 pt-2 pb-[calc(var(--safe-bottom)+12px)]"><div class="pointer-events-auto relative flex w-full max-w-sm gap-2"><div class="relative min-w-0 flex-1 rounded-full p-1 shadow-[var(--shadow-nav)]"><div aria-hidden="true" class="absolute inset-0 transform-gpu rounded-full border border-overlay/[0.035] bg-nav backdrop-blur-xl"></div>
  <div class="relative grid" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="pointer-events-none absolute inset-y-0 left-0" style="width:33.3333%;transform:translate3d(${Math.max(idx, 0) * 100}%,0,0);opacity:${idx < 0 ? 0 : 1};transition:transform 420ms cubic-bezier(.22,1,.36,1),opacity .2s"><div class="absolute inset-0 rounded-full bg-nav-pill"></div></div>
  ${NAVI.map(([k, l, p]) => `<button type="button" data-act="nav:${k}" aria-label="${l}" class="relative z-10 flex h-14 items-center justify-center rounded-full"><svg width="27" height="27" viewBox="0 0 24 24" fill="currentColor" stroke="none" class="${S.tab === k ? 'text-tab-active' : 'text-tab-idle'}">${p}</svg></button>`).join('')}</div></div>
  <button type="button" data-act="nav:profile" aria-label="Профиль" class="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full shadow-[var(--shadow-nav)] transition-transform active:scale-[0.92]"><span aria-hidden="true" class="absolute inset-0 transform-gpu rounded-full border border-overlay/[0.035] bg-nav backdrop-blur-xl"></span><span aria-hidden="true" class="absolute inset-1 rounded-full bg-nav-pill" style="opacity:${prof ? 1 : 0}"></span><svg width="27" height="27" viewBox="0 0 24 24" fill="currentColor" stroke="none" class="relative ${prof ? 'text-tab-active' : 'text-tab-idle'}"><circle cx="12" cy="7.4" r="4.3"/><path d="M12 13.6c-4.35 0-7.9 2.6-7.9 5.8 0 1.05.85 1.9 1.9 1.9h12c1.05 0 1.9-.85 1.9-1.9 0-3.2-3.55-5.8-7.9-5.8Z"/></svg></button></div></nav>`;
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
    else if (m.type === 'nft') sub = b.nft_count ? `<span class="text-[13px] leading-none font-medium text-ink-dim">${b.nft_count} шт</span>` : priceSub(0);
    else sub = priceSub(m.price) + (m.stock != null ? `<span class="ml-auto text-[12px] font-medium ${m.stock ? 'text-ink-dim' : 'text-[#e5383b]'}">${m.stock ? m.stock + ' шт' : 'нет'}</span>` : '');
    return [m.type === 'custom' ? 'item:' + m.id : 'open:' + m.type, icon, esc(m.title), sub, esc(m.tag)];
  });
  return hero() + `<div class="flex flex-1 flex-col gap-2.5 px-4"><div class="grid grid-cols-2 gap-2.5">${tiles.map((t, i) => tileBtn(t[0], t[1], t[2], t[3], t[4], i)).join('')}</div></div>`;
};
V.accounts = () => {
  const b = S.boot;
  return pageH('Telegram аккаунты', 'Выберите страну · без спамблока · авторег / саморег') + `<div class="wrap">${!b.accounts_enabled ? '<div class="empty">Продажа аккаунтов пока не настроена</div>' : b.countries.length ? b.countries.map(c => `<button class="row" data-act="country:${c.code}"><span class="ic">${c.emoji_id ? ico(c.emoji_id, esc(c.flag), 28) : esc(c.flag)}</span><span class="tx"><span class="t1 block">${esc(c.name)}</span><span class="t2 block">Выдача сразу после оплаты</span></span><span class="price">${fmt(c.price)}<span class="cur">₴</span></span></button>`).join('') : '<div class="empty">Нет доступных стран</div>'}</div>`;
};
V.stars = () => {
  const s = S.boot.stars; if (!s.enabled) return pageH('Telegram Stars', '', true) + '<div class="empty">Скоро будет доступно</div>';
  const pk = [50, 100, 250, 500, 1000, 2500];
  return pageH('Telegram Stars', `${fmt(s.price)} ₴ за звезду · выдача автоматически`) + `<div class="wrap"><div class="grid2">${pk.map(q => `<button class="row" style="flex-direction:column;align-items:flex-start;gap:4px" data-act="starpick:${q}"><span class="t1">⭐️ ${fmt(q)}</span><span class="price">${fmt(Math.ceil(q * s.price))}<span class="cur">₴</span></span></button>`).join('')}</div>
  <div class="card"><p class="lbl" style="margin-left:0">Своё количество (${s.min}–${fmt(s.max)})</p><input id="qty" class="inp" inputmode="numeric" placeholder="Например, 777"><div style="height:10px"></div><button class="btn" data-act="starcustom">Продолжить</button></div></div>`;
};
V.premium = () => {
  const p = S.boot.premium; if (!p.enabled) return pageH('Telegram Premium', '', true) + '<div class="empty">Скоро будет доступно</div>';
  return pageH('Telegram Premium', 'Подарок на аккаунт · выдача автоматически') + `<div class="wrap">${[3, 6, 12].filter(m => p.prices[m] > 0).map(m => `<button class="row" data-act="prempick:${m}"><span class="ic">${ico(S.boot.icons.premium, '💎', 28)}</span><span class="tx"><span class="t1 block">Premium · ${m} мес</span><span class="t2 block">Отправляется по @username</span></span><span class="price">${fmt(p.prices[m])}<span class="cur">₴</span></span></button>`).join('')}</div>`;
};
V.nft = async () => {
  const d = await api('/api/nft');
  return pageH('NFT подарки', 'Выдаёт администратор вручную') + `<div class="wrap">${d.items.length ? `<div class="grid2">${d.items.map(n => `<button class="card" style="text-align:left" data-act="nftpick:${n.id}"><div class="nftimg">🎁<img alt="" src="https://nft.fragment.com/gift/${esc(n.slug.toLowerCase())}.medium.jpg" onerror="this.remove()" style="position:absolute"></div><div class="t1" style="margin-top:10px;font-size:14.5px;font-weight:600">${esc(n.title)}</div><div class="price" style="margin-top:4px">${fmt(n.price)}<span class="cur">₴</span></div></button>`).join('')}</div>` : '<div class="empty">Сейчас в наличии ничего нет</div>'}</div>`;
};
V.topup = async () => {
  const t = S.boot.topup, pend = await api('/api/topup/pending').then(d => d.items).catch(() => []), none = !t.mono && !t.crypto && !t.ton;
  S.pendList = pend;
  return pageH('Пополнить баланс', 'Все суммы — в гривнах') + `<div class="wrap">${pend.map(p => `<button class="row" data-act="resume:${p.id}"><span class="ic">⏳</span><span class="tx"><span class="t1 block">Неоплаченный счёт · ${fmt(p.amount)} ₴</span><span class="t2 block">${METHOD[p.method][1]} · нажмите, чтобы продолжить</span></span><span class="go">›</span></button>`).join('')}<div class="card"><p class="lbl" style="margin-left:0">Сумма, ₴ (от ${t.min})</p><input id="amt" class="inp" inputmode="decimal" placeholder="${t.min}" value="${t.min}"><div class="chips" style="margin-top:10px">${[50, 100, 200, 500, 1000].map(a => `<button class="chip" data-act="amt:${a}">${a}</button>`).join('')}</div></div>
  ${none ? '<div class="empty">Способы оплаты пока не настроены</div>' : ''}
  ${t.mono ? `<button class="row" data-act="pay:mono"><span class="ic">${ico(S.boot.icons.mono, '💳', 28)}</span><span class="tx"><span class="t1 block">Карта Monobank</span><span class="t2 block">Автозачисление за 1–2 минуты</span></span><span class="go">›</span></button>` : ''}
  ${t.crypto ? `<button class="row" data-act="pay:crypto"><span class="ic">${ico(S.boot.icons.crypto, '🪙', 28)}</span><span class="tx"><span class="t1 block">Crypto Bot</span><span class="t2 block">USDT по курсу, автозачисление</span></span><span class="go">›</span></button>` : ''}
  ${t.ton ? `<button class="row" data-act="pay:ton"><span class="ic">${ico(S.boot.icons.ton, '💎', 28)}</span><span class="tx"><span class="t1 block">TON · Tonkeeper</span><span class="t2 block">Курс ${fmt(t.ton_rate)} ₴ за 1 TON</span></span><span class="go">›</span></button>` : ''}</div>`;
};
V.orders = async () => {
  const d = await api('/api/orders'), st = { delivered: ['Выдано', 'ok'], processing: ['Выдаётся…', 'warn'], awaiting_manual: ['Ожидает выдачи', 'warn'], refunded: ['Возврат', 'bad'], uncertain: ['Проверяем', 'warn'], failed: ['Ошибка', 'bad'] };
  return pageH('Покупки', d.orders.length ? 'Ваши заказы' : 'Здесь будут ваши покупки', false) + `<div class="wrap">${d.orders.length ? d.orders.map(o => `<button class="row" data-act="order:${o.id}"><span class="tx"><span class="t1 block">${esc(o.title)}</span><span class="t2 block">${new Date(o.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${o.recipient ? ' · ' + esc(o.recipient) : ''}</span></span><span style="text-align:right"><span class="price block">${fmt(o.amount)}<span class="cur">₴</span></span><span class="tag ${(st[o.status] || ['', ''])[1]}" style="margin-top:4px">${(st[o.status] || [o.status])[0]}</span></span></button>`).join('') : '<div class="empty">Покупок пока нет — загляните в магазин 🛍</div>'}</div>`;
};
V.about = () => {
  const s = S.boot.shop, links = [['Канал', s.channel_url, '📣'], ['YouTube', s.youtube_url, '▶️'], ['Чат', s.chat_url, '💬'], ['Поддержка', s.support_url, '🛟']].filter(l => l[1]);
  return `<section class="flex flex-col items-center px-5 pt-[calc(var(--safe-top)+14px)] pb-5 text-center"><span class="flex size-[96px] items-center justify-center rounded-full bg-[image:var(--about-avatar)]">${ico(S.boot.icons.about, '🛒', 60)}</span><h1 class="mt-3 max-w-full truncate text-[28px] leading-[1.1] font-bold tracking-[-0.035em] text-ink">${esc(s.name)}</h1><p class="mt-1 max-w-full truncate text-[15px] text-ink-dim">магазин для Telegram</p></section>
  <div class="flex flex-col gap-2.5 px-4">${links.length ? `<div class="mb-3 flex justify-between">${links.map(l => `<button data-link="${esc(l[1])}" aria-label="${l[0]}" class="flex min-w-0 flex-1 flex-col items-center gap-1.5 transition-transform active:scale-95"><span class="flex size-[60px] items-center justify-center rounded-full bg-tile" style="font-size:26px">${l[2]}</span><span class="max-w-full truncate text-[12px] font-medium text-ink-dim">${l[0]}</span></button>`).join('')}</div>` : ''}
  ${s.description ? `<div class="rounded-[22px] bg-tile p-4"><div class="text-[15px] leading-[1.5] text-ink/90" style="white-space:pre-line">${esc(s.description)}</div></div>` : ''}</div>`;
};
V.profile = async () => {
  const b = S.boot, u = b.user, orders = (await api('/api/orders')).orders, spent = orders.filter(o => !['refunded'].includes(o.status)).reduce((a, o) => a + o.amount, 0);
  const days = Math.max(1, Math.floor((Date.now() - Date.parse(u.created_at || Date.now())) / 864e5)), st = S.style || {}, pr = st.profile, dark = document.documentElement.dataset.theme !== 'light';
  const cols = pr ? (dark ? pr.dark : pr.light) : null, bg = cols ? `radial-gradient(130% 95% at 50% 26%,${cols[0]} 0%,${cols[1]} 100%)` : 'transparent';
  const ava = u.photo_url ? `<img src="${esc(u.photo_url)}" alt="">` : esc((fullName(u).replace('@', '')[0] || 'M').toUpperCase());
  return `<section class="pbg" style="background:${bg};padding-top:calc(var(--safe-top) + 14px)"><div id="pats"></div><div class="flex flex-col items-center px-5 pb-6 text-center" style="position:relative;z-index:1"><div class="ava" style="margin:10px 0 12px">${ava}</div>
  <h1 class="max-w-full truncate" style="margin:0;font-size:28px;font-weight:700;letter-spacing:-.03em;color:${cols ? '#fff' : 'var(--color-ink)'}">${esc(fullName(u))}<span id="status" style="display:inline-block;width:26px;height:26px;vertical-align:-5px;margin-left:6px"></span></h1>
  <p style="margin:4px 0 12px;font-size:15px;color:${cols ? 'rgba(255,255,255,.75)' : 'var(--color-ink-dim)'}">${u.username ? '@' + esc(u.username) : 'ID ' + u.id}</p>
  <button data-act="topup" class="rounded-full px-4 py-2 text-[15px] font-semibold" style="background:rgba(255,255,255,.2);backdrop-filter:blur(8px);color:${cols ? '#fff' : 'var(--color-ink)'}">Баланс: ${money(u.balance)} ›</button></div></section>
  <div class="wrap" style="margin-top:-6px;position:relative;z-index:2"><div class="grid2"><button class="row" style="justify-content:center;font-weight:600" data-act="topup">💵 Пополнить</button><button class="row" style="justify-content:center;font-weight:600" data-act="nav:orders">🧾 Покупки</button></div>
  <div class="grid2"><div class="card"><div class="muted">Покупок</div><div class="big" style="margin-top:6px">${orders.length}</div><div class="muted" style="margin-top:6px">всего заказов</div></div><div class="card"><div class="muted">Потрачено</div><div class="big" style="margin-top:6px">${fmt(spent)}<span class="cur" style="font-size:22px">₴</span></div><div class="muted" style="margin-top:6px">за всё время</div></div>
  <div class="card"><div class="muted">С нами</div><div class="big" style="margin-top:6px">${days} дн.</div></div><button class="card" style="text-align:left" data-act="copyid"><div class="muted">ID ⧉</div><div class="big" style="margin-top:6px;font-size:24px">${u.id}</div><div class="muted" style="margin-top:6px">нужен для поддержки</div></button></div>
  ${u.is_admin ? '<button class="row" data-act="admin"><span class="ic">⚙️</span><span class="tx"><span class="t1 block">Админ-панель</span><span class="t2 block">Только для вас</span></span><span class="go">›</span></button>' : ''}</div>`;
};

// ───────── рендер ─────────
async function render() {
  const root = $('#root'), top = S.stack.length ? S.stack[S.stack.length - 1] : S.tab;
  let html;
  try { html = await V[top](); } catch (e) { html = `<div class="empty" style="padding-top:120px">${esc(e.message)}</div>`; }
  root.innerHTML = `<div class="relative flex h-[100svh] w-full flex-col bg-base"><div id="scroller" class="flex-1 overflow-x-hidden overflow-y-auto overscroll-x-none pb-[calc(var(--safe-bottom)+92px)]"><div class="flex min-h-full flex-col animate-fade-up">${html}</div></div>${nav()}</div>`;
  $('#scroller').scrollTop = 0;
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
  layer.appendChild(el); const close = () => { el.remove(); onclose && onclose(); }; el.querySelector('.scrim').onclick = close; el.querySelector('.x').onclick = close;
  el.close = close; el.body = el.querySelector('.sbody'); hydrateEmoji(el); return el;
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
  const done = o.status === 'delivered', sh = sheet(esc(o.title), `<div class="card" style="margin-top:8px">${kv([['Сумма', money(o.amount)], ...(o.phone ? [['Номер', `<span id="ph">${esc(o.phone)}</span>`]] : []), ...(o.recipient ? [['Получатель', esc(o.recipient)]] : []), ...(o.text ? [['Выдача', `<span id="ot" style="word-break:break-all;user-select:all">${esc(o.text)}</span>`]] : []), ['Статус', esc({ delivered: 'Выдано', processing: 'Выдаётся…', awaiting_manual: 'Ожидает выдачи администратором', refunded: 'Возврат на баланс', uncertain: 'Проверяем вручную' }[o.status] || o.status)]])}</div>${o.note ? `<p class="muted" style="margin:12px 4px 0">${esc(o.note)}</p>` : ''}
  <div class="stack">${o.text ? '<button class="btn" id="cpt">Скопировать</button>' : ''}${o.kind === 'account' && done ? '<button class="btn" id="code">Получить код входа</button><button class="btn sec" id="cp">Скопировать номер</button><button class="btn sec" id="rs">Сбросить другие сеансы</button>' : ''}</div>`);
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
    <div class="card" style="margin-top:12px">${kv([['Цена', money(m.price)], ['Ваш баланс', money(S.boot.user.balance)], ['Выдача', m.delivery === 'keys' ? 'сразу после оплаты' : 'вручную, администратором'], ...(m.stock != null ? [['В наличии', out ? 'нет' : m.stock + ' шт']] : [])])}</div>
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
function buyNft(id, items) {
  const n = items.find(x => String(x.id) === String(id)); if (!n) return;
  const sh = sheet(esc(n.title), `<div class="nftimg" style="max-width:200px;margin:8px auto 0;position:relative">🎁<img alt="" src="https://nft.fragment.com/gift/${esc(n.slug.toLowerCase())}.medium.jpg" onerror="this.remove()" style="position:absolute;inset:0"></div><div class="card" style="margin-top:12px">${kv([['Цена', money(n.price)], ['Ваш баланс', money(S.boot.user.balance)], ['Выдача', 'вручную, администратором']])}</div><input id="rc" class="inp" style="margin-top:10px" placeholder="@username получателя" value="${S.boot.user.username ? '@' + esc(S.boot.user.username) : ''}" autocapitalize="off"><div class="stack"><button class="btn" id="go">Купить</button><a class="muted" style="text-align:center" href="https://t.me/nft/${esc(n.slug)}" data-link="https://t.me/nft/${esc(n.slug)}">Посмотреть в Telegram ›</a></div>`);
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
  <div class="stack" style="display:flex;flex-direction:column;gap:10px">${t.method === 'ton' ? '<button class="btn" data-act="tk">Оплатить в Tonkeeper</button>' : ''}${t.method === 'crypto' ? '<button class="btn" data-act="cb">Открыть Crypto Bot</button>' : ''}<button class="btn ${t.method === 'mono' ? '' : 'sec'}" id="chk" data-act="chk">Проверить оплату</button><p class="muted" id="pmsg" style="text-align:center;margin:0"></p><button class="btn sec" data-act="cancelpay">Отменить счёт</button><button class="btn sec" data-act="closepay">Позже (вернуться)</button></div></div>`;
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
  if (act === 'cancelpay') return dialog('Отменить счёт?', 'Если вы уже перевели деньги — не отменяйте счёт, а нажмите «Проверить оплату». Отменить этот счёт?', [{ label: 'Да, отменить', cls: 'danger', fn: async () => { try { await api(`/api/topup/${S.pay.id}/cancel`, {}); } catch (e) { toast(e.message); } stopPay(); S.pay = null; S.stack = ['topup']; render(); toast('Счёт отменён'); } }, { label: 'Назад', cls: 'sec' }]);
  if (act === 'order') { try { showOrder(await api('/api/orders/' + arg)); } catch (err) { toast(err.message); } return; }
  if (act === 'copyid') return copy(S.boot.user.id);
  if (act === 'admin') { try { await api('/api/admin/session', {}); location.href = '/admin/'; } catch (err) { toast(err.message); } }
});

(async function init() {
  $('#root').innerHTML = '<div class="empty" style="padding-top:40vh"><div class="spin" style="margin:0 auto"></div></div>';
  try { await refreshBoot(); } catch (e) { $('#root').innerHTML = `<div class="empty" style="padding-top:35vh">${esc(e.message)}</div>`; return; }
  api('/api/tgstyle').then(s => { S.style = s; if (S.tab === 'profile' && !S.stack.length) render(); }).catch(() => {});
  render();
})();
