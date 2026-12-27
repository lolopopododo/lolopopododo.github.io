import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createECDH, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const ACTIVATION = /ACTIVATION=(.+)/.exec(readFileSync('serveur/.dev.vars', 'utf8'))[1].trim();
const lignes = p => p.locator('#list button');
const onglet = (p, t) => p.locator(`nav [data-t=${t}]`).click();
const couche = async (p, q = 'pipi') => { await p.click('#tiles [data-k=couche]'); await p.click(`[data-quick=${q}]`); };
const carnet = p => p.evaluate(() => { const s = JSON.parse(localStorage.getItem('carnet-bebe')), r = {}; for (const [k, d] of Object.entries(s.days)) for (const [i, v] of Object.entries(d.e)) if (v) r[i] = [k, v]; return { r, mes: s.mes, cfg: s.cfg }; });
const invitation = p => p.evaluate(() => 'Rejoins-moi !\n\nLOLO-' + JSON.parse(localStorage.getItem('carnet-bebe-partage')).code);
const telephone = async (browser, info, nom, avant) => {
  const { viewport, isMobile, hasTouch } = info.project.use;
  const c = await browser.newContext({ viewport, isMobile, hasTouch, locale: 'fr-FR', timezoneId: 'Europe/Paris', baseURL: info.project.use.baseURL, permissions: info.project.use.browserName === 'webkit' ? [] : ['notifications'] });
  const p = await c.newPage(); p.erreurs = []; p.on('pageerror', e => p.erreurs.push(String(e)));
  if (avant) await avant(p);
  await p.goto('/'); await p.fill('#c-nom', nom); if (nom === 'Lou') await p.fill('#c-nais', '2026-12-05'); await p.locator('#cfg .go').click();
  return p;
};
const rejoindre = async (p, code, nom) => { await onglet(p, 'bebe'); await p.click('#pcode'); await p.fill('#p-code', code); await p.fill('#p-nom', nom); await p.locator('#pf .go').click(); if (!code.includes('LOLO')) { await expect(p.locator('#p-err')).toContainText('nouveau carnet'); await p.locator('#pf .go').click(); } await expect(p.locator('#p-etat')).toContainText('À jour'); await onglet(p, 'jour'); };
const deux = async (browser, info, avantB) => {
  const a = await telephone(browser, info, 'Lou'); await couche(a);
  const b = await telephone(browser, info, 'Autre nom', avantB); await couche(b, 'deux');
  await rejoindre(a, ACTIVATION.toLowerCase(), 'Papa'); await rejoindre(b, await invitation(a), 'Maman');
  await synchro(a); return [a, b];
};
const synchro = p => p.evaluate(() => dispatchEvent(new Event('online')));
// Envoie tout de suite et attend que le serveur ait tout reçu.
const envoye = async p => { await synchro(p); await expect.poll(() => p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('carnet-bebe-partage')).meta).filter(m => m[2]).length)).toBe(0); };
const finir = async (...ps) => { for (const p of ps) { expect(p.erreurs).toEqual([]); await p.context().close(); } };

test('sans code, rien n\'est envoyé', async ({ browser }, info) => {
  const p = await telephone(browser, info, 'Lou'), dehors = [];
  p.on('request', r => { if (r.url().includes('8787')) dehors.push(r.url()); });
  await couche(p); await onglet(p, 'bebe'); await expect(p.locator('#partage')).toBeHidden();
  await p.click('#pcode'); await p.fill('#p-code', 'bonjour'); await p.locator('#pf .go').click();
  await expect(p.locator('#p-err')).toContainText('pas complet');
  await p.waitForTimeout(1500); expect(dehors).toEqual([]);
  await p.fill('#p-code', 'AAAA-BBBB-CCCC'); await p.locator('#pf .go').click(); await p.locator('#pf .go', { hasText: 'nouveau' }).click();
  await expect(p.locator('#p-err')).toContainText('ne peut pas être utilisé');
  expect(await p.evaluate(() => localStorage.getItem('carnet-bebe-partage'))).toBeNull();
  await finir(p);
});

test('deux parents : réunir, ajouter, modifier, déplacer, supprimer', async ({ browser }, info) => {
  const [a, b] = await deux(browser, info);
  await expect(lignes(a)).toHaveCount(2); await expect(lignes(b)).toHaveCount(2);
  await expect(b.locator('#nom')).toHaveText('Lou');
  await a.click('#tiles [data-k=bib]'); await a.locator('#frm .go').click(); await expect(lignes(a)).toHaveCount(3);
  await envoye(a); await synchro(b);
  await expect(lignes(b).filter({ hasText: '60 ml' })).toHaveCount(1);
  await lignes(b).filter({ hasText: '60 ml' }).click(); await b.click('[data-step="10"]');
  const hier = await b.evaluate(() => { const d = new Date(Date.now() - 864e5); return d.toLocaleDateString('sv-SE') + 'T10:00'; });
  await b.fill('#f-t', hier); await b.locator('#frm .go').click();
  await expect(lignes(b)).toHaveCount(2); await envoye(b); await synchro(a);
  await expect(lignes(a)).toHaveCount(2); await a.click('#prev'); await expect(lignes(a)).toContainText('70 ml');
  await lignes(a).click(); await a.click('[data-del]'); await envoye(a); await synchro(b);
  await b.click('#prev'); await expect(lignes(b)).toHaveCount(0);
  await onglet(b, 'tend'); await b.click('#addm'); await b.fill('#f-kg', '4,2'); await b.locator('#frm .go').click(); await envoye(b); await synchro(a);
  await onglet(a, 'tend'); await expect(a.locator('#mlist button')).toContainText('4,2 kg');
  await a.locator('#mlist button').click(); await a.click('[data-del]'); await envoye(a); await synchro(b);
  await expect(b.locator('#mlist button')).toHaveCount(0);
  expect(await carnet(a)).toEqual(await carnet(b));
  await finir(a, b);
});

test('premier lancement : l\'invitation reçue se colle en entier et mène au même carnet', async ({ browser }, info) => {
  const a = await telephone(browser, info, 'Lou'); await couche(a); await rejoindre(a, ACTIVATION, 'Papa');
  await a.evaluate(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: async d => { window.message = d.text; } }); });
  await onglet(a, 'bebe'); await a.click('#p-inv'); const m = await a.evaluate(() => window.message);
  expect(m).toMatch(/LOLO-[A-Z2-7]{52}$/);
  const c = await browser.newContext({ viewport: info.project.use.viewport, locale: 'fr-FR', baseURL: info.project.use.baseURL }), b = await c.newPage(); b.erreurs = []; b.on('pageerror', e => b.erreurs.push(String(e)));
  await b.goto('/');
  expect((await b.locator('#pcode').boundingBox()).y).toBeLessThan((await b.locator('#cfg').boundingBox()).y);
  await b.evaluate(t => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => t } }); }, 'Papa : ' + m.replace(/(.{40})$/, '\n$1') + '\n');
  await b.click('#pcode'); await b.click('#p-coller'); await b.fill('#p-nom', 'Maman'); await b.locator('#pf .go').click();
  await expect(b.locator('#p-etat')).toContainText('À jour'); await expect(b.locator('#nom')).toHaveText('Lou');
  expect(await b.locator('#p-rep').textContent()).toBe(await a.locator('#p-rep').textContent());
  await onglet(b, 'jour'); await expect(lignes(b)).toHaveCount(1);
  await finir(a, b);
});

test('entré par erreur dans un carnet séparé, on rejoint le bon avec l\'invitation', async ({ browser }, info) => {
  const a = await telephone(browser, info, 'Lou'); await couche(a); await a.click('#tiles [data-k=bib]'); await a.locator('#frm .go').click();
  await rejoindre(a, ACTIVATION, 'Papa');
  const b = await telephone(browser, info, 'Erreur'); await rejoindre(b, ACTIVATION, 'Maman'); await couche(b, 'selles'); await envoye(b);
  await expect(lignes(b)).toHaveCount(1);
  await onglet(b, 'bebe'); await b.click('#p-autre'); await b.fill('#p-code', await invitation(a)); await b.fill('#p-nom', 'Maman'); await b.locator('#pf .go').click();
  await expect(b.locator('#pd')).toBeHidden(); await expect(b.locator('#nom')).toHaveText('Lou');
  await expect(b.locator('#c-nais')).toHaveValue('2026-12-05');
  await onglet(b, 'jour'); await expect(lignes(b)).toHaveCount(3);
  await synchro(a); await expect(lignes(a)).toHaveCount(3); expect(await carnet(a)).toEqual(await carnet(b));
  await finir(a, b);
});

test('hors ligne des deux côtés, la modification la plus récente gagne', async ({ browser }, info) => {
  test.setTimeout(45000);
  const [a, b] = await deux(browser, info); await expect(lignes(b)).toHaveCount(2);
  const couper = p => p.evaluate(() => { window.vrai = fetch; window.fetch = () => Promise.reject(new TypeError('réseau')); }), rendre = p => p.evaluate(() => { window.fetch = window.vrai; });
  await couper(a); await couper(b);
  const noter = async (p, t) => { await lignes(p).filter({ hasText: 'Couche : pipi et selles' }).click(); await p.fill('#f-txt', t); await p.locator('#frm .go').click(); };
  await noter(a, 'ancien'); await a.waitForTimeout(30); await noter(b, 'récent'); await couche(a); await couche(b);
  await onglet(a, 'bebe'); await expect(a.locator('#p-etat')).toContainText('retour du réseau'); await onglet(a, 'jour');
  await rendre(b); await envoye(b); await rendre(a); await synchro(a);
  await expect(lignes(a)).toHaveCount(4); await expect(lignes(a).filter({ hasText: 'récent' })).toHaveCount(1);
  await synchro(b); await expect(lignes(b)).toHaveCount(4);
  expect(await carnet(a)).toEqual(await carnet(b));
  await finir(a, b);
});

test('perdre les données d\'un téléphone n\'efface pas celles de l\'autre', async ({ browser }, info) => {
  const [a, b] = await deux(browser, info); await expect(lignes(b)).toHaveCount(2);
  await b.evaluate(() => localStorage.setItem('carnet-bebe', '{abîmé')); await b.reload(); await onglet(b, 'jour');
  await expect(lignes(b)).toHaveCount(2);
  await envoye(b); await synchro(a); await envoye(a);
  await expect(lignes(a)).toHaveCount(2); await expect(a.locator('#nom')).toHaveText('Lou');
  await onglet(b, 'bebe'); await b.click('#p-quit'); await b.click('#p-oui'); await expect(b.locator('#partage')).toBeHidden();
  await onglet(b, 'jour'); await expect(lignes(b)).toHaveCount(2);
  await finir(a, b);
});

test('le serveur ne voit que du contenu chiffré', async ({ browser }, info) => {
  const a = await telephone(browser, info, 'PrénomSecret'), envois = [];
  a.on('request', r => { if (r.url().includes('8787') && r.method() === 'POST') envois.push(r.postData() + JSON.stringify(r.headers())); });
  await couche(a); await rejoindre(a, ACTIVATION, 'Papa'); await couche(a, 'selles'); await envoye(a);
  const code = (await invitation(a)).slice(-43), tout = envois.join('\n');
  expect(envois.length).toBeGreaterThan(2);
  for (const mot of ['PrénomSecret', 'couche', 'pipi', 'selles', 'Papa', code]) expect(tout).not.toContain(mot);
  await finir(a);
});

test('l\'autre parent reçoit une notification avec l\'intitulé', async ({ browser }, info) => {
  test.skip(info.project.name !== 'android-390', 'La réception réelle sur iPhone se vérifie sur le téléphone');
  // Faux service de notification : il déchiffre comme le ferait un vrai téléphone.
  const ecdh = createECDH('prime256v1'), pub = ecdh.generateKeys(), auth = randomBytes(16), recus = [];
  const srv = createServer((q, r) => { const m = []; q.on('data', d => m.push(d)).on('end', () => { recus.push([q.headers, Buffer.concat(m)]); r.writeHead(201).end(); }); });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const [a, b] = await deux(browser, info, p => p.addInitScript(([e, k, s]) => {
    PushManager.prototype.subscribe = async function (o) { window.optionsAvis = o.userVisibleOnly; return { endpoint: e, options: o, toJSON: () => ({ endpoint: e, keys: { p256dh: k, auth: s } }) }; };
  }, [`http://127.0.0.1:${srv.address().port}/x`, pub.toString('base64url'), auth.toString('base64url')]));
  await onglet(b, 'bebe'); await b.click('#p-avis'); await expect(b.locator('#p-avis')).toHaveText('Couper les notifications');
  await onglet(b, 'jour'); await couche(a, 'selles'); await expect.poll(() => recus.length).toBe(1);
  await couche(b); await envoye(b); expect(recus.length).toBe(1); // pas d'avis pour ses propres saisies
  const [h, c] = recus[0]; expect(h.authorization).toMatch(/^vapid t=.+, k=.+/);
  const cle = c.subarray(21, 86), hk = (i, s, n, l) => Buffer.from(hkdfSync('sha256', i, s, n, l));
  const ikm = hk(ecdh.computeSecret(cle), auth, Buffer.concat([Buffer.from('WebPush: info\0'), pub, cle]), 32), sel = c.subarray(0, 16);
  const d = createDecipheriv('aes-128-gcm', hk(ikm, sel, 'Content-Encoding: aes128gcm\0', 16), hk(ikm, sel, 'Content-Encoding: nonce\0', 12)); d.setAuthTag(c.subarray(-16));
  const clair = Buffer.concat([d.update(c.subarray(86, -16)), d.final()]); expect(clair.at(-1)).toBe(2);
  const message = clair.subarray(0, -1).toString(); expect(message).not.toContain('Couche');
  // Le message est remis au téléphone, qui l'affiche.
  const s = await b.context().newCDPSession(b); let id; s.on('ServiceWorker.workerRegistrationUpdated', e => { id = e.registrations.at(-1)?.registrationId ?? id; });
  await s.send('ServiceWorker.enable'); await expect.poll(() => id).toBeTruthy();
  await s.send('ServiceWorker.deliverPushMessage', { origin: new URL(b.url()).origin, registrationId: id, data: message });
  const vus = () => b.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => n.title + ' | ' + n.body));
  await expect.poll(vus).toHaveLength(1); expect((await vus())[0]).toMatch(/^Couche : selles \| \d\d:\d\d, par Papa$/);
  srv.close(); await finir(a, b);
});

test('rappel de repas : envoyé à l\'heure à tous, repoussé par un nouveau repas, texte illisible pour le serveur', async ({ browser }, info) => {
  test.setTimeout(60000);
  test.skip(info.project.name !== 'android-390', 'La réception réelle sur iPhone se vérifie sur le téléphone');
  const ecdh = createECDH('prime256v1'), pub = ecdh.generateKeys(), auth = randomBytes(16), recus = [], envois = [];
  const srv = createServer((q, r) => { const m = []; q.on('data', d => m.push(d)).on('end', () => { recus.push({ u: q.url, t: Date.now(), ttl: q.headers.ttl, c: Buffer.concat(m) }); r.writeHead(201).end(); }); });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const faux = x => p => p.addInitScript(([e, k, s]) => { PushManager.prototype.subscribe = async function (o) { return { endpoint: e, options: o, toJSON: () => ({ endpoint: e, keys: { p256dh: k, auth: s } }) }; }; }, [`http://127.0.0.1:${srv.address().port}/${x}`, pub.toString('base64url'), auth.toString('base64url')]);
  const a = await telephone(browser, info, 'Lou', faux('a')), b = await telephone(browser, info, 'Autre', faux('b'));
  a.on('request', r => { if (r.url().includes('/echanger')) envois.push(r.postData()); });
  await rejoindre(a, ACTIVATION, 'Papa'); await rejoindre(b, await invitation(a), 'Maman');
  for (const p of [a, b]) { await onglet(p, 'bebe'); await p.click('#p-avis'); await expect(p.locator('#p-avis')).toHaveText('Couper les notifications'); }
  // Le dernier repas date d'il y a 30 min moins 6 s : avec un écart de 30 min, le rappel doit partir dans 6 s.
  const repas = s => a.evaluate(s => { const c = Carnet.lire(), t = Date.now() - 18e5 + s * 1000, k = new Date(t).toLocaleDateString('sv-SE'), id = 'r' + t; (c.days[k] ??= { d: k, e: {} }).e[id] = { id, k: 'bib', t, end: null, ml: 60, milk: 'maternel' }; Carnet.poser(c.days, c.mes, c.cfg); return t + 18e5; }, s);
  await a.fill('#r-h', '0h30'); await a.click('#r-ok'); await expect(a.locator('#r-avis')).toBeHidden();
  const du = await repas(6); await envoye(a); await synchro(b); await expect(b.locator('#r-h')).toHaveValue('0 h 30'); await expect(b.locator('#r-etat')).toContainText('prochain repas vers');
  const rappels = () => recus.filter(r => r.ttl === '1800');
  expect(rappels()).toHaveLength(0);
  await expect.poll(() => rappels().map(r => r.u).sort(), { timeout: 12000 }).toEqual(['/a', '/b']);
  for (const r of rappels()) { expect(r.t - du).toBeGreaterThan(-1000); expect(r.t - du).toBeLessThan(3000); }
  for (const e of envois) for (const mot of ['Lou', 'manger', 'Dernier repas', '"repas"']) expect(e).not.toContain(mot);
  // Le texte, déchiffré par le téléphone, est le bon.
  const c = rappels()[0].c, cle = c.subarray(21, 86), hk = (i, s, n, l) => Buffer.from(hkdfSync('sha256', i, s, n, l));
  const ikm = hk(ecdh.computeSecret(cle), auth, Buffer.concat([Buffer.from('WebPush: info\0'), pub, cle]), 32), sel = c.subarray(0, 16);
  const d = createDecipheriv('aes-128-gcm', hk(ikm, sel, 'Content-Encoding: aes128gcm\0', 16), hk(ikm, sel, 'Content-Encoding: nonce\0', 12)); d.setAuthTag(c.subarray(-16));
  const message = Buffer.concat([d.update(c.subarray(86, -16)), d.final()]).subarray(0, -1).toString();
  const s = await b.context().newCDPSession(b); let id; s.on('ServiceWorker.workerRegistrationUpdated', e => { id = e.registrations.at(-1)?.registrationId ?? id; });
  await s.send('ServiceWorker.enable'); await expect.poll(() => id).toBeTruthy();
  await s.send('ServiceWorker.deliverPushMessage', { origin: new URL(b.url()).origin, registrationId: id, data: message });
  await expect.poll(() => b.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => n.title + ' | ' + n.body).join())).toMatch(/^Lou : c'est l'heure de manger \| Dernier repas à \d\d:\d\d, il y a 30 min\.$/);
  // Un second rappel s'affiche à côté du premier : il ne le remplace pas en silence.
  await s.send('ServiceWorker.deliverPushMessage', { origin: new URL(b.url()).origin, registrationId: id, data: message });
  await expect.poll(() => b.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => n.tag))).toEqual(['', '']);
  // Bouton d'essai : vers ce téléphone seulement, après une dizaine de secondes.
  const avant = recus.length, t0 = Date.now(); await onglet(a, 'bebe'); await a.click('#r-essai'); await expect(a.locator('#toast')).toContainText('dans 10 secondes');
  await expect.poll(() => recus.slice(avant).map(r => r.u), { timeout: 14000 }).toEqual(['/a']); expect(Date.now() - t0).toBeGreaterThan(9000);
  // Une synchronisation de plus ne le renvoie pas ; un repas noté à temps repousse le suivant.
  await synchro(a); await repas(5); await envoye(a); await onglet(a, 'jour'); await a.click('#tiles [data-k=bib]'); await a.locator('#frm .go').click(); await envoye(a);
  await a.evaluate(() => { const c = Carnet.lire(); for (const d of Object.values(c.days)) for (const i in d.e) if (i[0] === 'r') { d.e[i] = null; } Carnet.poser(c.days, c.mes, c.cfg); }); await envoye(a);
  await a.waitForTimeout(6500); expect(rappels()).toHaveLength(3); // deux rappels et l'essai
  srv.close(); await finir(a, b);
});

test('un téléphone resté sur l\'ancienne version retrouve le réglage du rappel après sa mise à jour', async ({ browser }, info) => {
  const [a, b] = await deux(browser, info); await onglet(a, 'bebe'); await a.fill('#r-h', '3'); await a.click('#r-ok'); await envoye(a); await synchro(b);
  await expect.poll(async () => (await carnet(b)).cfg.repas).toBe(180);
  // État laissé par la version 12 : fiche reçue sans le réglage, avec la marque de cette fiche réduite, et notée comme lue.
  await b.goto('/confidentialite.html');
  await b.evaluate(() => {
    const empreinte=s=>{let a=0xdeadbeef,b=0x41c6ce57;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);return(4294967296*(2097151&b)+(a>>>0)).toString(36)};
    const c = JSON.parse(localStorage.getItem('carnet-bebe')), p = JSON.parse(localStorage.getItem('carnet-bebe-partage'));
    delete c.cfg.repas; delete p.fiche2; p.meta.c[1] = empreinte(JSON.stringify(['', { name: c.cfg.name, birth: c.cfg.birth, care: c.cfg.care }]));
    localStorage.setItem('carnet-bebe', JSON.stringify(c)); localStorage.setItem('carnet-bebe-partage', JSON.stringify(p));
  });
  expect((await carnet(b)).cfg.repas).toBeUndefined();
  await b.goto('/'); await expect.poll(async () => (await carnet(b)).cfg.repas).toBe(180); await envoye(b); await synchro(a);
  expect((await carnet(a)).cfg.repas).toBe(180); await finir(a, b);
});

test('réserves partagées : même chiffre chez les deux parents, même après une mise à jour tardive', async ({ browser }, info) => {
  const [a, b] = await deux(browser, info), r = p => p.locator('.rs', { hasText: 'Couches' });
  await onglet(a, 'tend'); await a.click('#addr'); await a.locator('#frm button', { hasText: 'Couches' }).click(); await a.fill('#f-q', '20'); await a.fill('#f-lot', '30'); await a.locator('#frm .go').click(); await envoye(a);
  await synchro(b); await onglet(b, 'tend'); await expect(r(b)).toContainText('20 couches');
  // Chacun note une couche en même temps : les deux comptent.
  await onglet(a, 'jour'); await onglet(b, 'jour'); await couche(a); await couche(b); await envoye(a); await envoye(b); await synchro(a);
  for (const p of [a, b]) { await onglet(p, 'tend'); await expect(r(p)).toContainText('18 couches'); }
  await r(b).locator('[data-rp]').click(); await envoye(b); await synchro(a); await expect(r(a)).toContainText('48 couches');
  // La version 15 avait reçu la réserve sans la connaître.
  await b.goto('/confidentialite.html'); await b.evaluate(() => { const c = JSON.parse(localStorage.getItem('carnet-bebe')), p = JSON.parse(localStorage.getItem('carnet-bebe-partage')); delete c.res; delete p.meta.rcouche; p.fiche2 = 1; localStorage.setItem('carnet-bebe', JSON.stringify(c)); localStorage.setItem('carnet-bebe-partage', JSON.stringify(p)); });
  await b.goto('/'); await onglet(b, 'tend'); await expect(r(b)).toContainText('48 couches');
  await r(a).locator('.nm').click(); await a.click('[data-del]'); await envoye(a); await synchro(b); await expect(r(b)).toHaveCount(0);
  await finir(a, b);
});
