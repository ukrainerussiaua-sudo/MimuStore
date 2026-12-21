// Хранилище: один JSON-файл data/store.json (без SQLite). Всё синхронно, поэтому операции атомарны в рамках процесса.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
export const UPLOADS = path.join(DATA, 'uploads');
export const EMOJI = path.join(DATA, 'emoji');
for (const d of [DATA, UPLOADS, EMOJI]) fs.mkdirSync(d, { recursive: true });

const FILE = path.join(DATA, 'store.json');
const fresh = () => ({ users: {}, orders: {}, topups: {}, monoTx: {}, tonTx: {}, nft: {}, settings: {}, ledger: [], seq: { nft: 0 } });
let S = fresh();
try { S = { ...fresh(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch { /* первый запуск */ }

let timer = null;
export const flush = () => { clearTimeout(timer); timer = null; const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(S)); fs.renameSync(tmp, FILE); };
export const save = () => { timer ??= setTimeout(flush, 40); };
process.on('exit', () => { if (timer) flush(); });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));

export const now = () => new Date().toISOString();
export const round2 = x => Math.round((Number(x) + Number.EPSILON) * 100) / 100;

// ---------- настройки (с значениями по умолчанию) ----------
export const DEFAULTS = {
  shop: { name: 'Mimu Store', description: 'Цифровые товары для Telegram: аккаунты, Stars, Premium и NFT-подарки.', channel_url: '', youtube_url: '', support_url: '', chat_url: '', hero_file: '' },
  prices: { star_uah: 0, premium: { 3: 0, 6: 0, 12: 0 } },
  rates: { ton_mode: 'site', ton_manual: 0, ton_discount: 3, usd_mode: 'site', usd_manual: 0, rub_uah: 0.46 },
  pay: { mono_card: '', mono_holder: '', ton_address: '', min_topup: 50, mono_ttl_min: 30 },
  countries: [
    { code: 'UA', name: 'Украина', flag: '🇺🇦', price: 0, active: true },
    { code: 'RU', name: 'Россия', flag: '🇷🇺', price: 0, active: true },
    { code: 'KZ', name: 'Казахстан', flag: '🇰🇿', price: 0, active: true },
    { code: 'PL', name: 'Польша', flag: '🇵🇱', price: 0, active: true },
    { code: 'DE', name: 'Германия', flag: '🇩🇪', price: 0, active: true },
    { code: 'US', name: 'США', flag: '🇺🇸', price: 0, active: true },
  ],
  icons: { accounts: 's:telegram', stars: '5305428656703706667', premium: '5472212780952066876', nft: '5462982629945019951', mono: 's:sbp', crypto: 's:cryptobot', ton: 's:money', about: 's:house', admin: 's:cash-pyramid', refund: 's:money' },
  menu: [],
  nft_conn_id: '',
};
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const merge = (d, v) => !isObj(d) ? (v ?? d) : Object.fromEntries([...new Set([...Object.keys(d), ...Object.keys(isObj(v) ? v : {})])].map(k => [k, isObj(d[k]) ? merge(d[k], v?.[k]) : (v?.[k] ?? d[k])]));
export const setting = k => (k in DEFAULTS ? merge(DEFAULTS[k], S.settings[k]) : S.settings[k]);
export const setSetting = (k, v) => { S.settings[k] = v; save(); };

// ---------- пользователи / баланс ----------
let balanceHook = null;
export const setBalanceHook = fn => { balanceHook = fn; };
export const users = () => S.users;
export function touchUser(u) {
  const prev = S.users[u.id] || { id: u.id, balance: 0, created_at: now() };
  S.users[u.id] = { ...prev, username: u.username || '', first_name: u.first_name || '', last_name: u.last_name || '', last_seen: now() };
  save(); return S.users[u.id];
}
export const getUser = id => S.users[String(id)];
export const balance = id => round2(S.users[String(id)]?.balance || 0);
export function spend(id, amount) {
  const u = S.users[String(id)]; amount = round2(amount);
  if (!u || !(amount > 0) || round2(u.balance) < amount) return false;
  u.balance = round2(u.balance - amount); save(); balanceHook && balanceHook(id, -amount); return true;
}
export function credit(id, amount) {
  const u = S.users[String(id)]; if (!u) return false;
  u.balance = round2((u.balance || 0) + Number(amount)); save(); balanceHook && balanceHook(id, Number(amount)); return true;
}

// ---------- коллекции ----------
export const ledger = () => (S.ledger ||= []);
export const orders = () => S.orders;
export const topups = () => S.topups;
export const nft = () => S.nft;
export const monoTx = () => S.monoTx;
export const tonTx = () => S.tonTx;
export const nextNftId = () => ++S.seq.nft;
export const uid = p => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export function addOrder(o) { S.orders[o.id] = { created_at: now(), updated_at: now(), ...o }; save(); return S.orders[o.id]; }
export function updOrder(id, patch) { const o = S.orders[id]; if (!o) return null; Object.assign(o, patch, { updated_at: now() }); save(); return o; }
