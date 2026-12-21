// Telegram-бот: /start с кнопкой мини-приложения, уведомления, Business-подключение (склад NFT), данные профиля для мини-аппа.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { setting, setSetting, EMOJI, ROOT } from './store.js';
const BUNDLE = path.join(ROOT, 'emoji_bundle');

const TOKEN = () => process.env.BOT_TOKEN || '';
export const adminIds = () => (process.env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
export const webappUrl = () => process.env.WEBAPP_URL || '';
export async function tg(method, body = {}) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(35000) });
  const d = await r.json().catch(() => ({}));
  if (!d.ok) throw new Error(`${method}: ${d.description || r.status}`);
  return d.result;
}
export const notify = (uid, text) => TOKEN() ? tg('sendMessage', { chat_id: uid, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }).catch(e => console.warn('[bot] notify:', e.message)) : Promise.resolve();
export const notifyAdmins = text => Promise.all(adminIds().map(id => notify(id, text)));
export const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

async function onMessage(m) {
  const t = (m.text || '').trim();
  const ce = [...(m.entities || []), ...(m.caption_entities || [])].filter(e => e.type === 'custom_emoji');
  const stk = m.sticker?.custom_emoji_id;
  if ((ce.length || stk) && adminIds().includes(String(m.from?.id))) {
    const ids = [...new Set([...ce.map(e => e.custom_emoji_id), ...(stk ? [stk] : [])])];
    return void await tg('sendMessage', { chat_id: m.chat.id, text: 'ID премиум-эмодзи (вставьте в админке → «Стикеры»):\n\n' + ids.map(i => `<code>${i}</code>`).join('\n'), parse_mode: 'HTML' });
  }
  if (!/^\/(start|shop)\b/.test(t)) return;
  const shop = setting('shop'), rows = [];
  // кнопки как в ShouShop: текст без эмодзи, иконка — премиум-эмодзи (Bot API 9.4+, Premium у владельца бота)
  const BTN = (text, icon, extra) => ({ text, icon_custom_emoji_id: icon, ...extra });
  if (webappUrl()) rows.push([BTN('Открыть магазин', '5920332557466997677', { web_app: { url: webappUrl() }, style: 'primary' })]);
  if (webappUrl()) {
    const sec = k => ({ web_app: { url: webappUrl() + (webappUrl().includes('?') ? '&' : '?') + 'open=' + k } });
    rows.push([BTN('Telegram аккаунты', '6028346797368283073', sec('accounts'))]);
    rows.push([BTN('Звёзды', '5967512159033234930', sec('stars')), BTN('Премиум', '5789440723292000849', sec('premium'))]);
    rows.push([BTN('NFT подарки', '6032644646587338669', sec('nft'))]);
  }
  const row2 = [];
  if (shop.channel_url) row2.push(BTN('Наш канал', '6021418126061605425', { url: shop.channel_url }));
  if (shop.support_url) row2.push(BTN('Поддержка', '6030784887093464891', { url: shop.support_url }));
  if (row2.length) rows.push(row2);
  await tg('sendMessage', { chat_id: m.chat.id, text: `Привет${m.from?.first_name ? ', ' + m.from.first_name : ''}! 👋\n\n${shop.name} — ${shop.description}\n\nВсё работает прямо в мини-приложении: нажмите кнопку ниже.`, reply_markup: rows.length ? { inline_keyboard: rows } : undefined });
}
export async function startBot() {
  if (!TOKEN()) return console.warn('BOT_TOKEN не задан — бот не запущен');
  try {
    await tg('deleteWebhook');
    if (webappUrl()) await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Магазин', web_app: { url: webappUrl() } } });
    await tg('setMyCommands', { commands: [{ command: 'start', description: 'Открыть магазин' }] });
    console.log('Бот запущен');
  } catch (e) { console.warn('Инициализация бота:', e.message); }
  let offset = 0;
  for (;;) {
    try {
      const ups = await tg('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'business_connection'] });
      for (const u of ups) {
        offset = u.update_id + 1;
        if (u.message) await onMessage(u.message).catch(e => console.warn('[bot]', e.message));
        const bc = u.business_connection;
        if (bc && bc.is_enabled !== false && adminIds().includes(String(bc.user?.id))) { setSetting('nft_conn_id', bc.id); notifyAdmins('✅ Склад NFT подключён (Business).'); }
      }
    } catch (e) { console.warn('[bot] опрос:', e.message); await new Promise(r => setTimeout(r, 5000)); }
  }
}

// ---- Оформление профиля пользователя (фон / символ / статус из Telegram Premium и NFT) ----
const hex = n => '#' + (Number(n) & 0xffffff).toString(16).padStart(6, '0');
const PROFILE_PALETTE = [['#e5766f', '#b94c47'], ['#f0a35e', '#c47a35'], ['#a58be8', '#7a5fc4'], ['#79c15d', '#4f9a3a'], ['#58c2cf', '#2f97a6'], ['#6aa8e6', '#4279b8'], ['#ee82b2', '#c05a8a'],
  ['#e8895a', '#bd5f35'], ['#d9a441', '#ad7c1f'], ['#8f9be8', '#6370c0'], ['#5fc9a0', '#379a75'], ['#e66f8d', '#b94868'], ['#7cb8e8', '#4f8cbf'], ['#b88be0', '#8f5fb8'], ['#9fbf56', '#789434'],
  ['#e0786a', '#b04f43'], ['#6ec1b8', '#43948b'], ['#c689d6', '#9a5fab'], ['#e9a15f', '#bd7632'], ['#7aa0e6', '#4f74b8'], ['#d27fa0', '#a65577']];
const styleCache = new Map();
export async function profileStyle(uid) {
  const c = styleCache.get(uid); if (c && Date.now() - c.t < 0) return c.v;
  let v = { gifts: [], profile: null, status: null };
  if (TOKEN()) {
    try {
      const ch = await tg('getChat', { chat_id: uid });
      v.status = ch.emoji_status_custom_emoji_id || null;
      const g = ch.unique_gift_colors;
      if (g) {
        const lm = hex(g.light_theme_main_color), dm = hex(g.dark_theme_main_color);
        v.profile = { light: [lm, hex(g.light_theme_other_colors?.[0] ?? g.light_theme_main_color)], dark: [dm, hex(g.dark_theme_other_colors?.[0] ?? g.dark_theme_main_color)], gradient: true, worn: true, pattern: g.symbol_custom_emoji_id || null, model: g.model_custom_emoji_id || null,
          tint: [(g.dark_theme_main_color >> 16) & 255, (g.dark_theme_main_color >> 8) & 255, g.dark_theme_main_color & 255].join(', ') };
      } else if (ch.profile_accent_color_id != null || ch.profile_background_custom_emoji_id) {
        // обычный (не NFT) цвет профиля Telegram: точные цвета Bot API не отдаёт, берём близкую палитру
        const pal = PROFILE_PALETTE[Number(ch.profile_accent_color_id ?? ch.accent_color_id ?? 0) % PROFILE_PALETTE.length];
        v.profile = { light: pal, dark: pal, gradient: true, worn: false, pattern: ch.profile_background_custom_emoji_id || null, tint: '255, 255, 255' };
      }
    } catch (e) { /* пользователь не писал боту — оформления нет */ }
  }
  styleCache.set(uid, { t: Date.now(), v }); return v;
}
/** Анимированный кастом-эмодзи как Lottie JSON (из .tgs). null — недоступен. */
export async function emojiJson(id) {
  id = String(id).replace(/\D/g, ''); if (!id) return null;
  const fp = path.join(EMOJI, id + '.json');
  if (fs.existsSync(fp)) return fs.readFileSync(fp, 'utf8');
  const bp = path.join(BUNDLE, id + '.json'); if (fs.existsSync(bp)) return fs.readFileSync(bp, 'utf8');
  if (!TOKEN()) return null;
  try {
    const [st] = await tg('getCustomEmojiStickers', { custom_emoji_ids: [id] });
    if (!st?.is_animated) return null;
    const f = await tg('getFile', { file_id: st.file_id });
    const buf = Buffer.from(await (await fetch(`https://api.telegram.org/file/bot${TOKEN()}/${f.file_path}`)).arrayBuffer());
    const json = zlib.gunzipSync(buf).toString('utf8'); fs.writeFileSync(fp, json); return json;
  } catch (e) { console.warn('[emoji]', id, e.message); return null; }
}
