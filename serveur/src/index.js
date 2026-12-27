// Carnet partagé : boîte aux lettres chiffrée entre les téléphones d'une même famille.
// Le serveur ne reçoit que du contenu chiffré par les téléphones. La clé ne lui est jamais envoyée.
import { DurableObject } from 'cloudflare:workers';
import { envoyer, endpointOk } from './push.js';

const MAX_CORPS = 400_000, MAX_LOT = 200, MAX_FICHES = 60_000, PAGE = 400;
const hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
const texte = (x, n) => typeof x === 'string' && x.length > 0 && x.length <= n;

export class Carnet extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS fiches(i TEXT PRIMARY KEY, n INTEGER NOT NULL, d TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS parN ON fiches(n);
      CREATE TABLE IF NOT EXISTS abonnes(appareil TEXT PRIMARY KEY, endpoint TEXT, p256dh TEXT, auth TEXT);
      CREATE TABLE IF NOT EXISTS rappel(id INTEGER PRIMARY KEY, a INTEGER NOT NULL, m TEXT NOT NULL, fait INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS etat(cle TEXT PRIMARY KEY, v INTEGER)`);
  }
  lire(c) { return this.sql.exec('SELECT v FROM etat WHERE cle=?', c).toArray()[0]?.v ?? 0; }
  poser(c, v) { this.sql.exec('INSERT INTO etat VALUES(?,?) ON CONFLICT(cle) DO UPDATE SET v=excluded.v', c, v); }

  // Registre unique : compte les carnets ouverts et freine les essais de codes.
  ouvrirPlace(max) { const n = this.lire('carnets'); if (n >= max) return false; this.poser('carnets', n + 1); return true; }
  essai(max) { const h = Math.floor(Date.now() / 36e5); if (this.lire('heure') !== h) { this.poser('heure', h); this.poser('essais', 0); } const n = this.lire('essais') + 1; this.poser('essais', n); return n <= max; }

  existe() { return this.lire('ouvert') === 1; }
  ouvrir() { this.poser('ouvert', 1); }

  // Écrit seulement si le téléphone est à jour ; sinon il reçoit d'abord ce qui lui manque, puis réessaie.
  echanger({ depuis, fiches, avis, appareil, rappel }) {
    if (!this.existe()) return null;
    const n = this.lire('n');
    if (depuis > n) depuis = 0;
    if (depuis < n) {
      const l = this.sql.exec('SELECT i,n,d FROM fiches WHERE n>? ORDER BY n LIMIT ?', depuis, PAGE).toArray();
      const fin = l.length < PAGE;
      return { ok: false, n: fin ? n : l.at(-1).n, fiches: l.map(({ i, d }) => ({ i, d })), suite: !fin };
    }
    let m = n;
    if (fiches.length) {
      if (this.sql.exec('SELECT COUNT(*) c FROM fiches').one().c + fiches.length > MAX_FICHES) return { plein: true };
      for (const f of fiches) this.sql.exec('INSERT INTO fiches VALUES(?,?,?) ON CONFLICT(i) DO UPDATE SET n=excluded.n,d=excluded.d', f.i, ++m, f.d);
      this.poser('n', m);
      if (avis) this.ctx.waitUntil(this.prevenir(avis, appareil));
    }
    if (rappel !== undefined) this.programmer(rappel);
    return { ok: true, n: m, fiches: [], suite: false };
  }
  // Rappel de repas : une heure d'envoi en clair et un texte chiffré. Un seul à la fois, envoyé une seule fois.
  programmer(r) {
    const v = this.sql.exec('SELECT a FROM rappel').toArray()[0];
    if (!r) { if (v) { this.sql.exec('DELETE FROM rappel'); this.ctx.storage.deleteAlarm(); } return; }
    if (v?.a === r.a) return;
    const passe = r.a <= Date.now();
    this.sql.exec('INSERT INTO rappel VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET a=excluded.a,m=excluded.m,fait=excluded.fait', r.a, r.m, passe ? 1 : 0);
    if (passe) this.ctx.storage.deleteAlarm(); else this.ctx.storage.setAlarm(r.a);
  }
  async alarm() {
    const r = this.sql.exec('SELECT a,m,fait FROM rappel').toArray()[0];
    if (!r || r.fait) return;
    if (r.a > Date.now() + 1000) return this.ctx.storage.setAlarm(r.a);
    this.sql.exec('UPDATE rappel SET fait=1');
    await this.prevenir(r.m, '', 1800);
  }
  // Essai demandé depuis un téléphone : il ne part que vers lui, assez tard pour avoir le temps de le verrouiller.
  essayer({ appareil, avis }) {
    if (!this.existe()) return null;
    if (!this.sql.exec('SELECT 1 FROM abonnes WHERE appareil=?', appareil).toArray().length) return { ok: false };
    if (!(Date.now() < this.essaiA)) { this.essaiA = Date.now() + 10000; this.ctx.waitUntil(new Promise(r => setTimeout(r, 10000)).then(() => this.prevenir(avis, '', 1800, appareil))); }
    return { ok: true };
  }
  async prevenir(avis, sauf, ttl, seul = null) {
    await Promise.all(this.sql.exec('SELECT * FROM abonnes WHERE appareil<>? AND (? IS NULL OR appareil=?)', sauf, seul, seul).toArray().map(async a => {
      try { const s = await envoyer(a, avis, this.env, ttl); if (s === 404 || s === 410) this.sql.exec('DELETE FROM abonnes WHERE appareil=? AND endpoint=?', a.appareil, a.endpoint); } catch {}
    }));
  }
  abonner({ appareil, abo }) {
    if (!this.existe()) return null;
    this.sql.exec('DELETE FROM abonnes WHERE appareil=?', appareil);
    if (abo) {
      if (this.sql.exec('SELECT COUNT(*) c FROM abonnes').one().c >= 10) return { ok: false };
      this.sql.exec('DELETE FROM abonnes WHERE endpoint=?', abo.endpoint);
      this.sql.exec('INSERT INTO abonnes VALUES(?,?,?,?)', appareil, abo.endpoint, abo.p256dh, abo.auth);
    }
    return { ok: true };
  }
}

export default {
  async fetch(req, env) {
    const o = req.headers.get('Origin') || '', permis = o === env.ORIGINE || (env.ESSAI === '1' && /^http:\/\/localhost:\d+$/.test(o));
    const h = { 'Access-Control-Allow-Origin': permis ? o : env.ORIGINE, Vary: 'Origin', 'Cache-Control': 'no-store' };
    const rep = (s, x) => new Response(JSON.stringify(x), { status: s, headers: { ...h, 'Content-Type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...h, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization,Content-Type', 'Access-Control-Max-Age': '86400' } });
    if (req.method !== 'POST' || !permis) return rep(404, { erreur: 'introuvable' });
    const jeton = /^Bearer ([\w-]{43})$/.exec(req.headers.get('Authorization') || '')?.[1];
    if (!jeton) return rep(401, { erreur: 'code' });
    if (+req.headers.get('Content-Length') > MAX_CORPS) return rep(413, { erreur: 'taille' });
    let c; try { const t = await req.text(); if (t.length > MAX_CORPS) return rep(413, { erreur: 'taille' }); c = JSON.parse(t); } catch { return rep(400, { erreur: 'format' }); }
    if (!c || typeof c !== 'object') return rep(400, { erreur: 'format' });
    const carnet = env.CARNET.get(env.CARNET.idFromName('c:' + await hex(jeton))), chemin = new URL(req.url).pathname;

    if (chemin === '/ouvrir') {
      const reg = env.CARNET.get(env.CARNET.idFromName('registre'));
      if (!await reg.essai(+env.MAX_ESSAIS || 20)) return rep(429, { erreur: 'essais' });
      if (!env.ACTIVATION || !texte(c.activation, 100) || await hex(c.activation) !== await hex(env.ACTIVATION)) return rep(403, { erreur: 'code' });
      if (!await carnet.existe()) { if (!await reg.ouvrirPlace(+env.MAX_CARNETS)) return rep(403, { erreur: 'complet' }); await carnet.ouvrir(); }
      return rep(200, { ok: true });
    }
    if (!texte(c.appareil, 40)) return rep(400, { erreur: 'format' });
    let r;
    if (chemin === '/echanger') {
      const f = c.fiches;
      if (!Number.isInteger(c.depuis) || c.depuis < 0 || !Array.isArray(f) || f.length > MAX_LOT || !f.every(x => x && texte(x.i, 40) && texte(x.d, 16000)) || (c.avis != null && !texte(c.avis, 3000)) || (c.rappel != null && !(Number.isInteger(c.rappel.a) && c.rappel.a > 0 && c.rappel.a < Date.now() + 864e5 && texte(c.rappel.m, 3000)))) return rep(400, { erreur: 'format' });
      r = await carnet.echanger(c);
      if (r?.plein) return rep(507, { erreur: 'plein' });
    } else if (chemin === '/abonner') {
      const a = c.abo;
      if (a && !(texte(a.endpoint, 1000) && endpointOk(a.endpoint, env) && texte(a.p256dh, 100) && texte(a.auth, 40))) return rep(400, { erreur: 'format' });
      r = await carnet.abonner(c);
      if (r) r.vapid = env.VAPID_PUBLIC;
    } else if (chemin === '/essai') {
      if (!texte(c.avis, 3000)) return rep(400, { erreur: 'format' });
      r = await carnet.essayer(c);
    } else return rep(404, { erreur: 'introuvable' });
    return r ? rep(200, r) : rep(401, { erreur: 'code' });
  },
};
