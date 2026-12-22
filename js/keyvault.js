// keyvault.js — keeps the GitHub key locked with the user's passcode (ADR-014).
// Only the locked form is stored. The unlocked key lives in the open page's memory and nowhere else.

const STORE_KEY = 'akapcrm.vault';
const ITERATIONS = 600000; // PBKDF2-SHA256, the current OWASP recommendation
export const MIN_PASSCODE = 8;

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(passcode, salt, iterations) {
  const material = await crypto.subtle.importKey('raw', enc.encode(passcode), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, material,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function lockKey(token, passcode, info = {}, { storage = localStorage, iterations = ITERATIONS } = {}) {
  if (!token) throw new Error('Paste your access key.');
  if ((passcode || '').length < MIN_PASSCODE) throw new Error(`Choose a passcode of at least ${MIN_PASSCODE} characters.`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passcode, salt, iterations);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(token)));
  storage.setItem(STORE_KEY, JSON.stringify({ v: 1, iterations, salt: b64(salt), iv: b64(iv), ct: b64(ct), ...info }));
}

export async function unlockKey(passcode, { storage = localStorage } = {}) {
  const v = vaultInfo({ storage });
  if (!v) throw new Error('No key is stored in this browser.');
  try {
    const key = await deriveKey(passcode, unb64(v.salt), v.iterations);
    return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.iv) }, key, unb64(v.ct)));
  } catch {
    throw new Error('That passcode is not right. Try again, or forget the key and start again.');
  }
}

export function vaultInfo({ storage = localStorage } = {}) {
  try {
    const v = JSON.parse(storage.getItem(STORE_KEY) || 'null');
    return v && v.v === 1 ? v : null;
  } catch { return null; }
}

/** Change what is remembered beside the locked key, such as who uses this browser. The key itself is untouched. */
export function updateVaultInfo(info, { storage = localStorage } = {}) {
  const v = vaultInfo({ storage });
  if (!v) return;
  const { v: version, iterations, salt, iv, ct } = v;
  storage.setItem(STORE_KEY, JSON.stringify({ ...v, ...info, v: version, iterations, salt, iv, ct }));
}

export function forgetKey({ storage = localStorage } = {}) {
  storage.removeItem(STORE_KEY);
}
