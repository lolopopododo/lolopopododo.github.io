// Notification web chiffrée (RFC 8291, aes128gcm) et signée (RFC 8292, VAPID), sans dépendance.
const enc = new TextEncoder();
export const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...a) => { const r = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { r.set(x, i); i += x.length; } return r; };
const hkdf = async (ikm, salt, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));

export async function chiffrer(texte, p256dh, auth) {
  const ua = unb64(p256dh), ecdh = { name: 'ECDH', namedCurve: 'P-256' };
  const moi = await crypto.subtle.generateKey(ecdh, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', moi.publicKey));
  const commun = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, ecdh, false, []) }, moi.privateKey, 256));
  const ikm = await hkdf(commun, unb64(auth), join(enc.encode('WebPush: info\0'), ua, pub), 32);
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const cle = await hkdf(ikm, sel, enc.encode('Content-Encoding: aes128gcm\0'), 16), iv = await hkdf(ikm, sel, enc.encode('Content-Encoding: nonce\0'), 12);
  const k = await crypto.subtle.importKey('raw', cle, 'AES-GCM', false, ['encrypt']);
  const corps = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, join(enc.encode(texte), new Uint8Array([2]))));
  return join(sel, new Uint8Array([0, 0, 16, 0, pub.length]), pub, corps);
}

async function jeton(endpoint, env) {
  const p = unb64(env.VAPID_PUBLIC), k = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64(p.slice(1, 33)), y: b64(p.slice(33)), d: env.VAPID_PRIVATE }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const t = b64(enc.encode('{"typ":"JWT","alg":"ES256"}')) + '.' + b64(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: env.ORIGINE })));
  return t + '.' + b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(t)));
}

export const envoyer = async (abo, texte, env, ttl = 43200) => (await fetch(abo.endpoint, {
  method: 'POST',
  headers: { TTL: String(ttl), Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: `vapid t=${await jeton(abo.endpoint, env)}, k=${env.VAPID_PUBLIC}` },
  body: await chiffrer(texte, abo.p256dh, abo.auth),
})).status;

// Seuls les services de notification connus sont acceptés, pour que le serveur ne contacte jamais une adresse quelconque.
export const endpointOk = (u, env) => {
  try {
    const { protocol, hostname: h } = new URL(u);
    if (env.ESSAI === '1' && h === '127.0.0.1') return true;
    return protocol === 'https:' && (h === 'fcm.googleapis.com' || ['.push.apple.com', '.push.services.mozilla.com', '.notify.windows.com'].some(s => h.endsWith(s)));
  } catch { return false; }
};
