// Свой TON-кошелёк (v4R2 / v5R1) из TON_MNEMONIC: подпись и отправка транзакций Fragment + чтение входящих переводов.
// Библиотеки @ton/* подключаются лениво: без них сервер всё равно стартует (Stars/Premium просто недоступны).
export class TonSendError extends Error {}      // точно НЕ ушло — деньги клиенту можно вернуть
export class TonUncertain extends Error {}      // могло уйти — не возвращать автоматически

const API = () => (process.env.TONCENTER_URL || 'https://toncenter.com/api/v2').replace(/\/$/, '');
const hdr = () => ({ 'Content-Type': 'application/json', ...(process.env.TONCENTER_API_KEY ? { 'X-API-Key': process.env.TONCENTER_API_KEY } : {}) });
export const mnemonicSet = () => (process.env.TON_MNEMONIC || '').trim().split(/\s+/).filter(Boolean).length === 24;

let W = null, libs = null;
async function load() {
  if (libs) return libs;
  try { libs = { ...(await import('@ton/core')), ...(await import('@ton/crypto')), ...(await import('@ton/ton')) }; }
  catch (e) { throw new TonSendError('Не установлены пакеты @ton/* (выполните npm install)'); }
  return libs;
}
export async function wallet() {
  if (W) return W;
  const L = await load();
  if (!mnemonicSet()) throw new TonSendError('TON_MNEMONIC должен содержать 24 слова');
  const kp = await L.mnemonicToPrivateKey(process.env.TON_MNEMONIC.trim().split(/\s+/));
  const ver = (process.env.TON_WALLET_VERSION || 'v4r2').toLowerCase();
  const contract = ver === 'v5r1' || ver === 'v5' ? L.WalletContractV5R1.create({ workchain: 0, publicKey: kp.publicKey }) : L.WalletContractV4.create({ workchain: 0, publicKey: kp.publicKey });
  const init = L.beginCell().store(L.storeStateInit(contract.init)).endCell().toBoc().toString('base64');
  W = { L, kp, contract, friendly: contract.address.toString({ urlSafe: true, bounceable: false }), raw: contract.address.toRawString(), publicKeyHex: kp.publicKey.toString('hex'), stateInit: init };
  return W;
}
export async function info(address) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(`${API()}/getWalletInformation?address=${encodeURIComponent(address)}`, { headers: hdr(), signal: AbortSignal.timeout(20000) });
    if (r.status === 429) { await new Promise(s => setTimeout(s, 1200 * (i + 1))); continue; }
    const j = await r.json(); if (!j.ok) throw new Error('toncenter: ' + JSON.stringify(j)); return j.result;
  }
  throw new Error('toncenter: rate limit');
}
export async function status() {
  const w = await wallet(); const i = await info(w.friendly);
  return { address: w.friendly, balance_ton: Number(i.balance || 0) / 1e9, seqno: Number(i.seqno || 0), state: String(i.account_state || '') };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
let lock = Promise.resolve();
/** Подписывает и отправляет одно сообщение из ответа Fragment. Возвращает base64 BOC. */
export function sendMessages(messages) {
  const run = lock.then(() => _send(messages)); lock = run.catch(() => {}); return run;
}
async function _send(messages) {
  if (messages.length !== 1) throw new TonSendError(`Fragment вернул ${messages.length} сообщений, поддерживается 1`);
  const m = messages[0], amount = BigInt(m.amount), w = await wallet(), L = w.L;
  let inf;
  try { inf = await info(w.friendly); } catch (e) { throw new TonSendError('toncenter недоступен: ' + e.message); }
  const state = String(inf.account_state || '').toLowerCase(), bal = BigInt(inf.balance || 0), seqno = Number(inf.seqno || 0);
  if (state === 'frozen') throw new TonSendError('TON-кошелёк заморожен — отправка остановлена');
  if (bal < amount + 50_000_000n + (seqno === 0 ? 100_000_000n : 0n)) throw new TonSendError(`На TON-кошельке бота мало средств: ${Number(bal) / 1e9} TON, нужно ≈ ${Number(amount + 50_000_000n) / 1e9}`);
  let boc;
  try {
    let body; if (m.payload) { const s = String(m.payload).trim().replace(/-/g, '+').replace(/_/g, '/'); body = L.Cell.fromBase64(s + '='.repeat((4 - s.length % 4) % 4)); }
    const transfer = w.contract.createTransfer({ seqno, secretKey: w.kp.secretKey, sendMode: L.SendMode.PAY_GAS_SEPARATELY | L.SendMode.IGNORE_ERRORS, messages: [L.internal({ to: L.Address.parse(m.address), value: amount, bounce: true, body })] });
    const ext = L.external({ to: w.contract.address, init: seqno === 0 ? w.contract.init : undefined, body: transfer });
    boc = L.beginCell().store(L.storeMessage(ext)).endCell().toBoc().toString('base64');
  } catch (e) { throw new TonSendError('Не смог собрать транзакцию: ' + e.message); }
  try {
    const r = await fetch(`${API()}/sendBoc`, { method: 'POST', headers: hdr(), body: JSON.stringify({ boc }), signal: AbortSignal.timeout(25000) });
    const j = await r.json();
    if (!j.ok) { if (r.status === 400 || r.status === 422) throw new TonSendError('TON Center отклонил: ' + JSON.stringify(j)); throw new TonUncertain('TON Center: неоднозначный ответ ' + JSON.stringify(j)); }
  } catch (e) { if (e instanceof TonSendError || e instanceof TonUncertain) throw e; throw new TonUncertain('TON Center не ответил: ' + e.message); }
  const end = Date.now() + 90_000;
  while (Date.now() < end) {
    await sleep(4000);
    try { const i2 = await info(w.friendly); if (Number(i2.seqno || 0) > seqno) return boc; } catch { /* ждём */ }
  }
  throw new TonUncertain('seqno не вырос за 90 с — транзакция могла уйти, проверьте вручную');
}
/** Последние транзакции адреса (для приёма TON). */
export async function transactions(address, limit = 60) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`${API()}/getTransactions?address=${encodeURIComponent(address)}&limit=${limit}`, { headers: hdr(), signal: AbortSignal.timeout(20000) });
    if (r.status === 429) { await sleep(1200 * (i + 1)); continue; }
    const j = await r.json(); if (!j.ok) throw new Error('toncenter: ' + JSON.stringify(j)); return j.result || [];
  }
  throw new Error('toncenter: rate limit');
}
