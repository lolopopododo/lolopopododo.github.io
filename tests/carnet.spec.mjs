import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const erreurs = new WeakMap();
const surveiller = page => {
  const e = []; erreurs.set(page, e);
  page.on('pageerror', x => e.push(String(x)));
  page.on('console', m => m.type() === 'error' && e.push(m.text()));
};
const largeurOk = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
const onglet = (page, t) => page.locator(`nav [data-t=${t}]`).click();
const tuile = (page, k) => page.locator(`#tiles [data-k=${k}]`).click();
const autre = async (page, k) => { await page.click('#plus'); await page.locator(`#frm [data-k=${k}]`).click(); };
const lignes = page => page.locator('#list button');
const valider = page => page.locator('#frm .go', { hasText: 'Enregistrer' }).click();
const annuler = page => page.locator('#toast button').click();
// Le bandeau « Annuler » reste 6 s : on avance l'horloge au lieu d'attendre.
const ouvrir = async page => { await page.clock.fastForward(6500); await expect(page.locator('#toast')).toBeHidden(); await lignes(page).click(); };
const lire = page => page.evaluate(() => JSON.parse(localStorage.getItem('carnet-bebe')));
const jourLocal = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); };
const commencer = async page => {
  await page.goto('/');
  await page.fill('#c-nom', 'Lou');
  await page.fill('#c-nais', jourLocal(-20));
  await page.locator('#cfg .go').click();
  await expect(page.locator('#nom')).toHaveText('Lou');
};
const importer = (page, donnees) => page.locator('#bf').setInputFiles({ name: 'copie.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(donnees)) });

test.beforeEach(async ({ page }) => { surveiller(page); await page.clock.install(); await commencer(page); });
test.afterEach(async ({ page }) => { await largeurOk(page); expect(erreurs.get(page)).toEqual([]); });

// Ajoute (chaque fonction), puis modifie, supprime et annule.
const types = {
  sein: { ajout: async p => { await tuile(p, 'sein'); await p.locator('[data-side=G]').first().click(); await p.locator('[data-stop]').click(); }, texte: 'Tétée gauche', modif: p => p.locator('[data-set=side][data-v=D]').click(), apres: 'Tétée droite' },
  bib: { ajout: async p => { await tuile(p, 'bib'); await valider(p); }, texte: '60 ml', modif: p => p.locator('[data-step="10"]').click(), apres: '70 ml' },
  couche: { ajout: async p => { await tuile(p, 'couche'); await p.click('[data-quick=pipi]'); }, texte: 'Couche : pipi', modif: async p => { await p.click('[data-v=deux]'); await p.selectOption('#f-color', 'Jaune'); }, apres: 'Jaune' },
  dodo: { ajout: async p => { await tuile(p, 'dodo'); await p.click('[data-go]'); await p.locator('[data-stop]').click(); }, texte: 'Dodo', modif: p => p.fill('#f-txt', 'dans la poussette'), apres: 'dans la poussette' },
  tire: { ajout: async p => { await autre(p, 'tire'); await valider(p); }, texte: 'Tire-lait', modif: p => p.fill('#f-ml', '95'), apres: '95 ml' },
  temp: { ajout: async p => { await autre(p, 'temp'); await p.fill('#f-v', '37,2'); await valider(p); }, texte: '37,2 °C', modif: p => p.fill('#f-v', '37,5'), apres: '37,5 °C' },
  med: { ajout: async p => { await autre(p, 'med'); await p.fill('#f-name', 'Sirop'); await valider(p); }, texte: 'Sirop', modif: p => p.fill('#f-name', 'Gouttes'), apres: 'Gouttes' },
  note: { ajout: async p => { await autre(p, 'note'); await p.fill('#f-txt', 'Premier sourire'); await valider(p); }, texte: 'Premier sourire', modif: p => p.fill('#f-txt', 'Deux sourires'), apres: 'Deux sourires' },
  soin: { ajout: p => p.locator('[data-care=Bain]').click(), texte: 'Bain', modif: p => p.fill('#f-name', 'Bain du soir'), apres: 'Bain du soir' },
};
for (const [nom, t] of Object.entries(types)) test(`${nom} : ajouter, modifier, supprimer, annuler`, async ({ page }) => {
  await t.ajout(page);
  await expect(lignes(page)).toHaveCount(1);
  await expect(lignes(page)).toContainText(t.texte);
  await ouvrir(page); await largeurOk(page);
  await t.modif(page); await valider(page);
  await expect(lignes(page)).toContainText(t.apres);
  await annuler(page);
  await expect(lignes(page)).toContainText(t.texte);
  await expect(lignes(page)).not.toContainText(t.apres);
  await ouvrir(page); await page.click('[data-del]');
  await expect(lignes(page)).toHaveCount(0);
  await annuler(page);
  await expect(lignes(page)).toHaveCount(1);
  await page.reload();
  await expect(lignes(page)).toContainText(t.texte);
});

test('mesure : ajouter, modifier, supprimer, annuler', async ({ page }) => {
  await onglet(page, 'tend'); await largeurOk(page);
  await page.click('#addm'); await page.fill('#f-kg', '3,45'); await valider(page);
  await expect(page.locator('#mlist button')).toContainText('3,45 kg');
  await page.locator('#mlist button').click(); await page.fill('#f-kg', '3,6'); await valider(page);
  await expect(page.locator('#mlist button')).toContainText('3,6 kg');
  await page.locator('#mlist button').click(); await page.click('[data-del]');
  await expect(page.locator('#mlist button')).toHaveCount(0);
  await annuler(page);
  await expect(page.locator('#mlist button')).toContainText('3,6 kg');
  await page.reload(); await onglet(page, 'tend');
  await expect(page.locator('#mlist button')).toContainText('3,6 kg');
});

test('un sommeil qui passe minuit est partagé entre les deux jours', async ({ page }) => {
  await page.click('#prev'); await tuile(page, 'dodo'); await page.click('#more summary');
  await page.fill('#f-t', jourLocal(-2) + 'T22:00'); await page.fill('#f-end', jourLocal(-1) + 'T03:00');
  await valider(page);
  await expect(page.locator('#l-dodo')).toHaveText('3 h 00 ce jour');
  await expect(page.locator('#ring .arc')).toHaveCount(1);
  await page.click('#prev');
  await expect(page.locator('#l-dodo')).toHaveText('2 h 00 ce jour');
  await expect(lignes(page)).toContainText('5 h 00');
});

test('un chrono survit au rechargement', async ({ page }) => {
  await tuile(page, 'sein'); await page.locator('[data-side=D]').first().click();
  await page.reload();
  await expect(page.locator('#run b')).toContainText('Tétée droite');
  await page.click('[data-sw]');
  await expect(page.locator('#run b')).toContainText('Tétée gauche');
});

test('alertes de température et de selles', async ({ page }) => {
  await autre(page, 'temp'); await page.fill('#f-v', '38');
  await expect(page.locator('#fev')).toContainText('sans attendre');
  await page.click('#x');
  await tuile(page, 'couche'); await page.click('[data-full]'); await page.click('[data-v=selles]');
  await page.selectOption('#f-color', 'Blanc, beige ou décoloré');
  await expect(page.locator('#frm')).toContainText('avis médical rapide');
});

test('fonctionne hors ligne', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright ne sait pas couper le réseau de ce service sous WebKit : à vérifier sur un vrai iPhone');
  await tuile(page, 'bib'); await valider(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(lignes(page)).toContainText('60 ml');
  await tuile(page, 'couche'); await page.click('[data-quick=pipi]');
  await page.reload();
  await expect(lignes(page)).toHaveCount(2);
  await context.setOffline(false);
});

test('copie puis reprise dans un navigateur vierge', async ({ page, browser }) => {
  await tuile(page, 'bib'); await valider(page);
  await onglet(page, 'bebe'); await largeurOk(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#bk')]);
  const copie = JSON.parse(await readFile(await dl.path(), 'utf8'));
  const c2 = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  const p2 = await c2.newPage(); surveiller(p2);
  await p2.goto('/'); await importer(p2, copie);
  await expect(p2.locator('#nom')).toHaveText('Lou');
  await onglet(p2, 'jour');
  await expect(lignes(p2)).toContainText('60 ml');
  expect((await lire(p2)).days).toEqual((await lire(page)).days);
  expect(erreurs.get(p2)).toEqual([]);
  await c2.close();
});

test('une copie piégée ou abîmée ne casse rien', async ({ page }) => {
  await tuile(page, 'bib'); await valider(page);
  const d = jourLocal(0), t = Date.now() - 6e4, piege = '<img src=x onerror="window.piege=1">';
  await onglet(page, 'bebe');
  await importer(page, { app: 'carnet-bebe', v: 1, cfg: null, mes: { m1: { d, kg: piege }, m2: { d, kg: 4 }, m3: null }, days: { [d]: { e: {
    a: { id: 'a', k: 'temp', t, v: null }, b: { id: 'b', k: 'constructor', t }, c: { id: 'c', k: 'note', t, txt: piege },
    d: { id: 'd', k: 'bib', t, ml: piege, milk: piege }, e: 'texte', f: { id: 'f', k: 'dodo', t, end: 'jamais' } } }, '2026-01-01': null } });
  await onglet(page, 'tend');
  await expect(page.locator('#mlist button')).toHaveCount(1);
  await onglet(page, 'jour');
  await expect(lignes(page).filter({ hasText: '60 ml' })).toHaveCount(1);
  await expect(lignes(page).filter({ hasText: 'onerror' }).first()).toBeVisible();
  await page.reload(); await expect(lignes(page).first()).toBeVisible();
  expect(await page.evaluate(() => window.piege)).toBeUndefined();
});

test('reprendre une copie ne dédouble pas une saisie déplacée à un autre jour', async ({ page }) => {
  const t = Date.now(), hier = t - 864e5, e = { id: 'z1', k: 'bib', ml: 80, milk: 'maternel', end: null };
  await onglet(page, 'bebe');
  await importer(page, { app: 'carnet-bebe', days: { [jourLocal(0)]: { e: { z1: { ...e, t } } } } });
  await expect(page.locator('#toast')).toContainText('Copie ajoutée');
  await importer(page, { app: 'carnet-bebe', days: { [jourLocal(0)]: { e: { z1: null } }, [jourLocal(-1)]: { e: { z1: { ...e, t: hier } } } } });
  await expect.poll(async () => Object.values((await lire(page)).days).filter(x => x.e.z1).length).toBe(1);
});

test('une saisie faite dans un autre fuseau horaire peut être supprimée', async ({ page }) => {
  await page.evaluate(([k, t]) => { const s = JSON.parse(localStorage.getItem('carnet-bebe')); s.days = { [k]: { d: k, e: { v1: { id: 'v1', k: 'bib', t, ml: 90, milk: 'maternel', end: null } } } }; localStorage.setItem('carnet-bebe', JSON.stringify(s)); }, [jourLocal(0), Date.now() - 864e5]);
  await page.reload();
  await ouvrir(page); await page.click('[data-del]');
  await expect(lignes(page)).toHaveCount(0);
});

test('un carnet illisible est mis de côté, jamais écrasé', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('carnet-bebe', '{"days":{abîmé'));
  await page.reload();
  await expect(page.locator('#msg')).toBeVisible();
  await onglet(page, 'jour'); await tuile(page, 'couche'); await page.click('[data-quick=pipi]');
  expect(await page.evaluate(() => Object.keys(localStorage).some(k => localStorage.getItem(k).includes('abîmé')))).toBe(true);
});

test('deux fenêtres ouvertes ne s\'effacent pas l\'une l\'autre', async ({ page, context }) => {
  const p2 = await context.newPage(); surveiller(p2); await p2.goto('/');
  await tuile(page, 'bib'); await valider(page);
  await expect(lignes(p2)).toHaveCount(1);
  await tuile(p2, 'couche'); await p2.click('[data-quick=pipi]');
  await expect(lignes(page)).toHaveCount(2);
  expect(erreurs.get(p2)).toEqual([]);
});

test('le nom de l\'application est affiché partout', async ({ page, browser }) => {
  const m = await (await page.request.get('/manifest.webmanifest')).json();
  expect([m.name, m.short_name]).toEqual(['Lolo Popo Dodo', 'Lolo Dodo']);
  const c = await browser.newContext({ viewport: { width: 360, height: 740 } }), p = await c.newPage();
  await p.goto('/'); await expect(p).toHaveTitle('Lolo Popo Dodo'); await expect(p.locator('#nom')).toHaveText('Lolo Popo Dodo');
  await largeurOk(p); await c.close();
});

test('couleurs jour et nuit : réglage gardé, saisies intactes', async ({ page }) => {
  const fond = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  await tuile(page, 'bib'); await valider(page);
  expect(await fond()).toBe('#fff7ef');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(fond).toBe('#271d2c');
  await onglet(page, 'bebe'); await page.click('[data-th=jour]');
  await expect(page.locator('[data-th=jour]')).toHaveAttribute('aria-pressed', 'true');
  expect(await fond()).toBe('#fff7ef');
  await page.click('[data-th=nuit]'); await page.emulateMedia({ colorScheme: 'light' }); await page.reload();
  expect(await fond()).toBe('#271d2c');
  await expect(lignes(page)).toContainText('60 ml');
});

test('le cadran place chaque saisie à la bonne heure, avec son logo', async ({ page }) => {
  await page.evaluate(k => {
    const s = JSON.parse(localStorage.getItem('carnet-bebe')), e = {}, [a, m, j] = k.split('-').map(Number);
    [['sein', 0], ['bib', 6], ['couche', 12], ['temp', 18], ['med', 3], ['note', 9], ['tire', 15], ['soin', 21], ['dodo', 22]].forEach(([k, h]) => { const t = new Date(a, m - 1, j, h).getTime(); e[k] = { id: k, k, t, end: k === 'dodo' || k === 'sein' ? t + 36e5 : null, side: 'G', ml: 60, what: 'pipi', v: 37, name: 'x', txt: 'x' }; });
    s.days = { [k]: { d: k, e } }; localStorage.setItem('carnet-bebe', JSON.stringify(s));
  }, jourLocal(-1));
  await page.reload(); await page.click('#prev');
  await expect(page.locator('#ring .h')).toHaveText(['0h', '3h', '6h', '9h', '12h', '15h', '18h', '21h']);
  const vu = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#ring .ev')].map(g => { const [x, y] = g.getAttribute('transform').match(/[\d.]+/g).map(Number); return [g.dataset.kind, Math.round(((Math.atan2(x + 14 - 200, 200 - y - 14) / Math.PI * 12) + 24) % 24 * 10) / 10 % 24]; })));
  expect(vu).toEqual({ sein: 0, bib: 6, couche: 12, temp: 18, med: 3, note: 9, tire: 15, soin: 21, dodo: 22 });
});

test('une journée très remplie : aucun logo ne se chevauche', async ({ page }) => {
  await page.evaluate(k => {
    const s = JSON.parse(localStorage.getItem('carnet-bebe')), e = {}, [a, m, j] = k.split('-').map(Number);
    for (let i = 0; i < 30; i++) { const t = new Date(a, m - 1, j, 0, i * 47).getTime(); e['i' + i] = { id: 'i' + i, k: i % 2 ? 'bib' : 'couche', t, ml: 60, what: 'pipi', end: null }; }
    s.days = { [k]: { d: k, e } }; localStorage.setItem('carnet-bebe', JSON.stringify(s));
  }, jourLocal(-1));
  await page.reload(); await page.click('#prev');
  const min = await page.evaluate(() => { const P = [...document.querySelectorAll('#ring .ev')].map(g => g.getAttribute('transform').match(/[\d.]+/g).map(Number)); let d = 999; P.forEach((a, i) => P.slice(i + 1).forEach(b => d = Math.min(d, Math.hypot(a[0] - b[0], a[1] - b[1])))); return [P.length, d]; });
  expect(min[0]).toBe(30); expect(min[1]).toBeGreaterThan(28);
});

test('aucun texte ne déborde de sa vignette', async ({ page }) => {
  const debords = () => page.evaluate(() => [...document.querySelectorAll('button,input,.card')].filter(b => b.offsetParent && b.scrollWidth > b.clientWidth + 1).map(b => b.id || b.textContent));
  expect(await debords()).toEqual([]);
  await page.click('#plus'); expect(await debords()).toEqual([]);
  for (const k of ['temp', 'med', 'tire', 'note', 'mes']) { await page.locator(`#frm [data-k=${k}]`).click(); expect(await debords()).toEqual([]); await page.click('#x'); await page.click('#plus'); }
  await page.click('#x');
  for (const k of ['sein', 'bib', 'couche', 'dodo']) { await tuile(page, k); expect(await debords()).toEqual([]); await page.click('#x'); }
  await onglet(page, 'bebe'); expect(await debords()).toEqual([]);
});

test('aucune ressource chargée depuis un autre site', async ({ page }) => {
  const dehors = []; page.on('request', r => { const u = new URL(r.url()); if (/^http/.test(u.protocol) && u.hostname !== 'localhost') dehors.push(r.url()); });
  await page.reload(); await page.goto('/confidentialite.html'); await expect(page.locator('h1')).toHaveText('Confidentialité');
  expect(dehors).toEqual([]);
});
