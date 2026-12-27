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
const tuile = async (page, k) => { if (k === 'dodo') { await page.click('#plus'); return page.locator('#frm [data-k=dodo]').click(); } await page.locator(`#tiles [data-k=${k}]`).click(); };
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
  await expect(page.locator('#dit')).toContainText('3 h 00 de dodo');
  await expect(page.locator('.couv')).toHaveCount(1);
  await page.click('#prev');
  await expect(page.locator('#dit')).toContainText('2 h 00 de dodo');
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
  expect([m.name, m.short_name]).toEqual(['Lolo Popo Dodo', 'Lolo Popo Dodo']);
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

test('la journée place chaque saisie sur le bon fil, à la bonne heure', async ({ page }) => {
  await page.evaluate(k => {
    const s = JSON.parse(localStorage.getItem('carnet-bebe')), e = {}, [a, m, j] = k.split('-').map(Number);
    [['sein', 0], ['bib', 6], ['couche', 12], ['temp', 17], ['med', 3], ['note', 9], ['tire', 15], ['soin', 20], ['dodo', 22]].forEach(([k, h]) => { const t = new Date(a, m - 1, j, h).getTime(); e[k] = { id: k, k, t, end: k === 'dodo' || k === 'sein' ? t + 36e5 : null, side: 'G', ml: 60, what: 'pipi', v: 37, name: 'x', txt: 'x' }; });
    s.days = { [k]: { d: k, e } }; localStorage.setItem('carnet-bebe', JSON.stringify(s));
  }, jourLocal(-1));
  await page.reload(); await page.click('#prev');
  await expect(page.locator('.fil .h')).toHaveText(['0h', '2h', '4h', '6h', '6h', '8h', '10h', '12h', '12h', '14h', '16h', '18h', '18h', '20h', '22h', '24h']);
  // L'heure est relue à partir de la position du point d'attache, comparée aux repères écrits sur le fil.
  const vu = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.fil')].flatMap((f, i) => {
    const x = [...f.querySelectorAll('.h')].map(t => +t.getAttribute('x')), h = c => Math.round((i * 6 + (c - x[0]) / (x[3] - x[0]) * 6) * 10) / 10;
    const pts = [...f.querySelectorAll('svg > circle')].map(c => h(+c.getAttribute('cx')));
    return [...[...f.querySelectorAll('.pin')].map((p, n) => [p.dataset.pin, pts[n]]), ...[...f.querySelectorAll('.couv')].filter(c => c.querySelector('svg')).map(c => [c.dataset.pin, h(parseFloat(c.style.left))])];
  })));
  expect(vu).toEqual({ sein: 0, bib: 6, couche: 12, temp: 17, med: 3, note: 9, tire: 15, soin: 20, dodo: 22 });
});

test('toucher un logo ouvre tout de suite le détail', async ({ page }) => {
  await tuile(page, 'couche'); await page.click('[data-full]'); await page.click('[data-v=selles]'); await page.selectOption('#f-color', 'Jaune');
  await page.fill('#f-txt', 'après le bain <b>'); await valider(page);
  const pin = page.locator('.pin'); await expect(pin).toHaveCount(1); await pin.evaluate(e => e.scrollIntoView({ block: 'center' })); // sinon caché par la barre d'onglets sur un petit écran
  const o = await pin.boundingBox(); await page.mouse.move(o.x + 17, o.y + 17); await page.mouse.down();
  const b = page.locator('#bulle'); await expect(b).toBeVisible(); // dès que le doigt touche, avant même de le relever
  await page.mouse.up(); await expect(b).toBeVisible();
  for (const t of ['Couche : selles', 'Jaune', 'après le bain <b>', 'À ']) await expect(b).toContainText(t);
  const q = await b.boundingBox(), l = page.viewportSize().width; expect(q.x).toBeGreaterThanOrEqual(0); expect(q.x + q.width).toBeLessThanOrEqual(l); expect(q.y).toBeGreaterThanOrEqual(0);
  await b.locator('button').click(); await expect(page.locator('#dt')).toContainText('Modifier'); await expect(b).toBeHidden();
  await page.click('#x'); await pin.click(); await expect(b).toBeVisible();
  await page.locator('h2', { hasText: 'Journal' }).click(); await expect(b).toBeHidden();
  await pin.focus(); await page.keyboard.press('Enter'); await expect(b).toBeVisible(); await page.keyboard.press('Escape'); await expect(b).toBeHidden();
});

test('batterie : le dodo ne réveille l\'application qu\'une fois par minute, jamais en arrière-plan', async ({ page }) => {
  await page.clock.setSystemTime(new Date(jourLocal(0) + 'T12:00:00+01:00')); await page.reload();
  await tuile(page, 'dodo'); await page.click('[data-go]'); await page.clock.fastForward(7000);
  await expect(page.locator('#run b')).toHaveText('Dodo · 0 min');
  const compter = () => page.evaluate(() => { window.nb = 0; window.obs?.disconnect(); (window.obs = new MutationObserver(l => window.nb += l.some(m => m.target.dataset?.run || m.target.id === 'run'))).observe(document.querySelector('#run'), { childList: true, subtree: true }); });
  await compter(); await page.clock.runFor(10 * 60e3); expect(await page.evaluate(() => window.nb)).toBeLessThanOrEqual(11);
  await expect(page.locator('#run b')).toHaveText('Dodo · 10 min');
  const cacher = v => page.evaluate(v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await cacher(true); await compter(); await page.clock.runFor(60 * 60e3); expect(await page.evaluate(() => window.nb)).toBe(0);
  await cacher(false); await expect(page.locator('#run b')).toHaveText('Dodo · 1 h 10'); // la durée reste juste au retour
  await page.locator('[data-stop]').click(); await expect(lignes(page)).toContainText('1 h 10');
});

test('pendant un dodo, une question avant de noter autre chose', async ({ page }) => {
  await page.clock.setSystemTime(new Date(jourLocal(0) + 'T12:00:00+01:00')); await page.reload();
  const q = page.locator('#veille'), run = page.locator('#run b');
  await tuile(page, 'dodo'); await expect(q).toBeHidden(); await page.click('[data-go]'); await page.clock.runFor(60 * 60e3);
  // Fermer : rien n'est noté, le dodo continue.
  await tuile(page, 'bib'); await expect(q).toContainText('Lou dort toujours ?'); await expect(q).toContainText('il y a 1 h 00'); await largeurOk(page);
  await page.click('#v-x'); await expect(page.locator('#dlg')).toBeHidden(); await expect(run).toHaveText('Dodo · 1 h 00'); await expect(lignes(page)).toHaveCount(1);
  // Oui : on note, le dodo continue, et la question ne revient pas tout de suite.
  await tuile(page, 'bib'); await page.click('#v-oui'); await valider(page); await expect(lignes(page)).toHaveCount(2); await expect(run).toHaveText('Dodo · 1 h 00');
  await tuile(page, 'couche'); await expect(q).toBeHidden(); await page.click('[data-quick=pipi]'); await expect(lignes(page)).toHaveCount(3);
  // Impossible de lancer un second dodo.
  await page.click('#plus'); await expect(page.locator('#frm [data-k=temp]')).toBeVisible(); await expect(page.locator('#frm [data-k=dodo]')).toHaveCount(0); await page.click('#x');
  // Dix minutes plus tard elle revient, aussi pour « Autre » et les soins ; un autre jour, jamais.
  await page.clock.runFor(11 * 60e3); await page.click('#plus'); await expect(q).toBeVisible(); await page.keyboard.press('Escape'); await expect(q).toBeHidden();
  await page.click('#prev'); await tuile(page, 'couche'); await expect(q).toBeHidden(); await page.click('#x'); await page.click('#next');
  // Non : le dodo s'arrête, puis la saisie demandée se fait ; Annuler relance le dodo.
  await page.locator('[data-care=Bain]').click(); await page.click('#v-non'); await expect(run).toHaveCount(0); await expect(page.locator('[data-care=Bain]')).toHaveAttribute('aria-pressed', 'true');
  await annuler(page); await expect(run).toHaveText('Dodo · 1 h 11'); await expect(lignes(page)).toHaveCount(4);
  await page.click('#plus'); await page.click('#v-non'); await expect(run).toHaveCount(0); await page.click('#x');
  await tuile(page, 'bib'); await expect(q).toBeHidden(); await expect(page.locator('#frm')).toBeVisible();
});

test('rappel des repas : réglage à la main et heure du prochain repas', async ({ page }) => {
  await page.clock.setSystemTime(new Date(jourLocal(0) + 'T12:00:00+01:00')); await page.reload();
  const dit = page.locator('#dit'), etat = page.locator('#r-etat'), h = page.locator('#r-h');
  await tuile(page, 'bib'); await valider(page); await expect(dit).not.toContainText('Prochain');
  await onglet(page, 'bebe'); await expect(h).toHaveValue(''); await expect(page.locator('#r-non')).toBeHidden();
  for (const faux of ['', 'abc', '0', '13', '2h75', '<b>']) { await h.fill(faux); await page.click('#r-ok'); await expect(page.locator('#r-err')).toBeVisible(); }
  for (const [t, v] of [['2,5', '2 h 30'], ['2h30', '2 h 30'], ['4:15', '4 h 15'], ['3 h', '3 h 00'], ['3', '3 h 00']]) { await h.fill(t); await page.click('#r-ok'); await expect(h).toHaveValue(v); await expect(page.locator('#r-err')).toBeHidden(); }
  await expect(etat).toContainText('vers 15:00'); await expect(page.locator('#r-avis')).toContainText('sans notification'); await largeurOk(page);
  await page.click('#r-p'); await expect(h).toHaveValue('3 h 15'); await page.click('#r-m'); await expect(h).toHaveValue('3 h 00');
  // La fiche du bébé et le rechargement gardent le réglage.
  await page.locator('#cfg .go').click(); await page.reload(); await expect(dit).toContainText('Prochain repas vers 15:00');
  // Un sein puis l'autre à la suite : un seul repas, compté depuis le début.
  await page.clock.runFor(20 * 60e3); await tuile(page, 'bib'); await valider(page); await expect(dit).toContainText('Prochain repas vers 15:00');
  await page.clock.runFor(161 * 60e3); await expect(dit.locator('b')).toHaveText("C'est l'heure de manger"); await expect(dit).toContainText('à 12:20');
  await tuile(page, 'bib'); await valider(page); await expect(dit).toContainText('Prochain repas vers 18:01');
  await onglet(page, 'bebe'); await page.click('#r-non'); await expect(h).toHaveValue(''); await annuler(page); await expect(h).toHaveValue('3 h 00');
  await page.click('#r-non'); await onglet(page, 'jour'); await expect(dit).not.toContainText('Prochain'); expect((await lire(page)).cfg.repas).toBeUndefined();
});

test('fenêtres : aucun bouton ni champ n\'en touche un autre, même sur un petit écran', async ({ page }) => {
  await page.evaluate(k => {
    const s = JSON.parse(localStorage.getItem('carnet-bebe')), e = {}, [a, m, j] = k.split('-').map(Number), t = new Date(a, m - 1, j, 9).getTime();
    for (const [q, o] of Object.entries({ sein: { side: 'G', end: t + 6e5 }, bib: { ml: 90, milk: 'maternel' }, couche: { what: 'deux', color: 'Jaune' }, dodo: { end: t + 36e5 }, tire: { ml: 80 }, temp: { v: 37 }, med: { name: 'Sirop' }, note: { txt: 'x' }, soin: { name: 'Bain' } })) e[q] = { id: q, k: q, t, end: null, ...o };
    s.days = { [k]: { d: k, e } }; localStorage.setItem('carnet-bebe', JSON.stringify(s));
  }, jourLocal(-1));
  const serres = () => page.evaluate(() => { const d = document.querySelector('dialog[open]'), L = [...d.querySelectorAll('button,input,select,textarea,summary,h2')].filter(x => x.checkVisibility()).map(x => [x.textContent.trim().slice(0, 20) || x.id, x.getBoundingClientRect()]), r = [];
    L.forEach(([a, p], i) => L.slice(i + 1).forEach(([b, q]) => { if (Math.max(p.left - q.right, q.left - p.right, p.top - q.bottom, q.top - p.bottom) < 7.5) r.push(a + ' / ' + b); })); if (d.scrollWidth > d.clientWidth) r.push('déborde'); return r; });
  const l = page.viewportSize();
  for (const w of [320, l.width]) {
    await page.setViewportSize({ width: w, height: l.height }); await page.reload();
    for (const k of ['sein', 'bib', 'couche', 'dodo']) { await tuile(page, k); expect([w, k, await serres()]).toEqual([w, k, []]); if (await page.locator('#more').count()) { await page.click('#more summary'); expect([w, k + ' déplié', await serres()]).toEqual([w, k + ' déplié', []]); } await page.click('#x'); }
    await page.click('#plus'); expect(await serres()).toEqual([]); await page.click('#x');
    for (const k of ['temp', 'med', 'tire', 'note', 'mes']) { await autre(page, k); expect([w, k, await serres()]).toEqual([w, k, []]); await page.click('#x'); }
    await onglet(page, 'tend'); await page.click('#addr'); expect(await serres()).toEqual([]); for (const n of ['Couches', 'Lait en poudre', "Bouteilles d'eau", 'Autre chose']) { await page.locator('#frm button', { hasText: n }).click(); expect([w, n, await serres()]).toEqual([w, n, []]); await page.click('#x'); await page.click('#addr'); } await page.click('#x'); await onglet(page, 'jour');
    await page.click('#prev'); for (const k of ['sein', 'bib', 'couche', 'dodo', 'tire', 'temp', 'med', 'note', 'soin']) { await page.locator(`#list [data-ev=${k}]`).click(); expect([w, 'modifier ' + k, await serres()]).toEqual([w, 'modifier ' + k, []]); await page.click('#x'); }
  }
});

test('minuit passé pendant un dodo : le premier geste compte déjà pour le nouveau jour', async ({ page }) => {
  await page.clock.setSystemTime(new Date(jourLocal(0) + 'T23:58:50+01:00')); await page.reload();
  await tuile(page, 'dodo'); await page.click('[data-go]'); await page.clock.runFor(72e3); // 00:00:02, avant le rafraîchissement de la minute
  await page.locator('[data-care=Bain]').click(); await expect(page.locator('#veille')).toBeVisible(); await page.click('#v-oui');
  const s = await lire(page), k = jourLocal(1); expect(Object.values(s.days[k]?.e || {}).map(e => [e.k, new Date(e.t).getMinutes()])).toEqual([['soin', 0]]);
});

const reserve = async (page, choix, champs) => { await onglet(page, 'tend'); await page.click('#addr'); await page.locator('#frm button', { hasText: choix }).click(); for (const [f, v] of Object.entries(champs)) await page.fill('#f-' + f, v); await page.locator('#frm .go').click(); };
const rs = (page, nom) => page.locator('.rs', { hasText: nom });

test('réserves : couches décomptées, paquet, alerte, correction, suppression', async ({ page }) => {
  await page.clock.setSystemTime(new Date(jourLocal(0) + 'T12:00:00+01:00')); await page.reload();
  await tuile(page, 'couche'); await page.click('[data-quick=pipi]'); await page.clock.runFor(1000); // avant le comptage : ne compte pas
  await reserve(page, 'Couches', { q: '12', lot: '44', s: '10' });
  await expect(rs(page, 'Couches')).toContainText('Il en reste 12 couches'); await page.clock.runFor(1000);
  await onglet(page, 'jour'); await tuile(page, 'couche'); await page.click('[data-quick=selles]'); await expect(page.locator('#toast')).toContainText('Couche enregistrée'); await expect(page.locator('#dit')).not.toContainText('court');
  await tuile(page, 'couche'); await page.click('[data-quick=pipi]'); await expect(page.locator('#toast')).toContainText('Couches : il en reste 10 couches');
  await expect(page.locator('#dit [data-res]')).toHaveText('Bientôt à court : Couches (10)'); await largeurOk(page);
  await annuler(page); await expect(page.locator('#dit')).not.toContainText('court'); // annuler rend la couche
  await tuile(page, 'couche'); await page.click('[data-quick=pipi]'); await page.click('#dit [data-res]'); await expect(rs(page, 'Couches')).toHaveClass(/bas/);
  await rs(page, 'Couches').locator('[data-rp]').click(); await expect(rs(page, 'Couches')).toContainText('54 couches'); await expect(rs(page, 'Couches')).not.toHaveClass(/bas/);
  await annuler(page); await expect(rs(page, 'Couches')).toContainText('10 couches');
  await rs(page, 'Couches').locator('[data-rm]').click(); await expect(rs(page, 'Couches')).toContainText('9 couches');
  // Ouvrir puis enregistrer sans rien changer ne fausse pas le compte ; corriger le chiffre repart de là.
  await rs(page, 'Couches').locator('.nm').click(); await page.fill('#f-s', '3'); await page.locator('#frm .go').click(); await expect(rs(page, 'Couches')).toContainText('9 couches');
  await rs(page, 'Couches').locator('.nm').click(); await page.fill('#f-q', '1'); await page.locator('#frm .go').click(); await expect(rs(page, 'Couches')).toContainText('1 couche'); await page.clock.runFor(1000);
  await onglet(page, 'jour'); for (let i = 0; i < 3; i++) { await tuile(page, 'couche'); await page.click('[data-quick=pipi]'); await page.clock.runFor(1000); }
  await onglet(page, 'tend'); await expect(rs(page, 'Couches')).toContainText("Il n'y en a plus"); await rs(page, 'Couches').locator('[data-rp]').click(); await expect(rs(page, 'Couches')).toContainText('44 couches');
  await page.reload(); await onglet(page, 'tend'); await expect(rs(page, 'Couches')).toContainText('44 couches');
  await page.click('#addr'); await expect(page.locator('#frm button', { hasText: 'Couches' })).toHaveCount(0); await page.click('#x');
  await rs(page, 'Couches').locator('.nm').click(); await page.click('[data-del]'); await expect(page.locator('.rs')).toHaveCount(0); await annuler(page); await expect(rs(page, 'Couches')).toContainText('44 couches');
});

test('réserves : lait et eau suivis par les biberons, ajout à la main, erreurs, copie', async ({ page, browser }, info) => {
  await reserve(page, 'Lait en poudre', { q: '1', g: '', p: '5', s: '0,9' }); await expect(page.locator('#err')).toContainText('les deux chiffres');
  await page.fill('#f-g', '50'); await page.locator('#frm .go').click(); await expect(rs(page, 'Lait')).toContainText('1 boîte'); // 50 g à 5 g pour 100 ml : 1000 ml
  await reserve(page, "Bouteilles d'eau", { q: '6', lot: '6', l: '1', s: '' }); await expect(rs(page, 'eau').locator('[data-rp]')).toHaveText('+6');
  await page.clock.runFor(1000); await onglet(page, 'jour');
  await tuile(page, 'bib'); await page.fill('#f-ml', '200'); await page.click('[data-v=maternel]'); await valider(page); await page.clock.runFor(1000);
  await onglet(page, 'tend'); await expect(rs(page, 'Lait')).toContainText('Il en reste 1 boîte'); await onglet(page, 'jour');
  await tuile(page, 'bib'); await page.fill('#f-ml', '200'); await page.click('[data-v=infantile]'); await valider(page); await expect(page.locator('#toast')).toContainText('Lait en poudre : il en reste 0,8 boîte');
  await onglet(page, 'tend'); await expect(rs(page, 'eau')).toContainText('5,8 bouteilles'); await expect(rs(page, 'eau')).not.toHaveClass(/bas/);
  const piege = '<img src=x onerror=alert(1)>'; await reserve(page, 'Autre chose', { n: piege, q: '2' }); await expect(rs(page, piege)).toHaveCount(1); expect(await page.locator('#reserves img').count()).toBe(0);
  await page.click('#addr'); await page.locator('#frm button', { hasText: 'Autre chose' }).click(); for (const [q, m] of [['', 'nom'], ['abc', 'combien'], ['-1', 'combien']]) { if (q) await page.fill('#f-n', 'Liniment'); await page.fill('#f-q', q); await page.locator('#frm .go').click(); await expect(page.locator('#err')).toContainText(m); } await page.click('#x');
  await reserve(page, 'Lingettes', { q: '3' }); await rs(page, 'Lingettes').locator('[data-rm]').click(); await expect(rs(page, 'Lingettes')).toContainText('Il en reste 2'); await largeurOk(page);
  // La copie de sauvegarde contient les réserves.
  await onglet(page, 'bebe'); const [d] = await Promise.all([page.waitForEvent('download'), page.click('#bk')]), copie = JSON.parse(await readFile(await d.path(), 'utf8'));
  expect(Object.keys(copie.res)).toHaveLength(4); copie.res.faux = { n: 'x', q: 'beaucoup', t: 1 };
  await page.evaluate(() => localStorage.removeItem('carnet-bebe')); await page.goto('about:blank'); await page.goto('/'); await importer(page, copie);
  await onglet(page, 'tend'); await expect(page.locator('.rs')).toHaveCount(4); await expect(rs(page, 'eau')).toContainText('5,8 bouteilles'); await expect(rs(page, 'Lait')).toContainText('0,8 boîte');
});

test('suivre bébé : le cœur propose le dodo après un repas et rattrape les oublis', async ({ page }) => {
  await page.clock.setSystemTime(new Date(jourLocal(0) + 'T08:00:00+01:00')); await page.reload();
  const dit = page.locator('#dit'), run = page.locator('#run b'), dp = v => page.locator(`#dit [data-dp=${v}]`), min = n => page.clock.runFor(n * 60e3), bib = async () => { await tuile(page, 'bib'); await valider(page); };
  const dodos = async () => Object.values((await lire(page)).days).flatMap(d => Object.values(d.e)).filter(e => e?.k === 'dodo').map(e => [e.t, e.end].map(t => t && new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })));
  await expect(page.locator('#tiles button')).toHaveCount(3); await expect(dit.locator('[data-dp]')).toHaveCount(0);
  // Une couche seule ne propose rien ; un biberon, si. Une touche lance le dodo.
  await tuile(page, 'couche'); await page.click('[data-quick=pipi]'); await expect(dit.locator('[data-dp]')).toHaveCount(0);
  await bib(); await expect(dp('go')).toHaveText("Je m'endors"); await largeurOk(page); await min(10); await dp('go').click(); await expect(run).toHaveText('Dodo · 0 min'); await expect(dit).toContainText('Chut, je dors'); await expect(dit.locator('[data-dp]')).toHaveCount(0);
  await min(50); await page.locator('[data-stop]').click(); expect(await dodos()).toEqual([['08:10', '09:00']]); await expect(dit.locator('[data-dp]')).toHaveCount(0); // réveillé : plus de question
  // Oubli complet : au repas suivant, une touche ajoute le dodo.
  await min(120); await bib(); await expect(dit).not.toContainText("J'ai dormi"); // éveillé depuis 9 h, sans repas entre-temps
  await min(180); await expect(dit).toContainText('Je dors depuis 11:00 ?'); await bib(); await expect(dit).toContainText("J'ai dormi de 11:00 à 14:00 ?"); await largeurOk(page);
  await dp('oui').click(); expect(await dodos()).toEqual([['08:10', '09:00'], ['11:00', '14:00']]); await expect(dp('go')).toBeVisible();
  await annuler(page); await expect(dit).toContainText("J'ai dormi de 11:00 à 14:00 ?"); expect(await dodos()).toHaveLength(1);
  // Une couche notée juste avant le repas ne fait pas oublier la question ; un rechargement non plus.
  await tuile(page, 'couche'); await page.click('[data-quick=pipi]'); await page.reload(); await expect(dit).toContainText("J'ai dormi de 11:00 à 14:00 ?");
  await dp('ajuster').click(); await page.fill('#f-t', jourLocal(0) + 'T11:30'); await valider(page); expect((await dodos())[1]).toEqual(['11:30', '14:00']); await expect(dit).not.toContainText("J'ai dormi");
  // Ouverture pendant le silence : « Oui » reprend le dodo depuis le dernier signe d'éveil.
  await min(60); await expect(dit).toContainText('Je dors depuis 14:00 ?'); await dp('encore').click(); await expect(run).toHaveText('Dodo · 1 h 00'); await page.locator('[data-stop]').click();
  // « Non » : la question s'en va, reste à l'écart après un rechargement, et repart de ce moment-là.
  await min(5); await bib(); await min(50); await dp('non').click(); await expect(dit).not.toContainText('Je dors depuis'); await page.reload(); await expect(dp('go')).toBeVisible();
  await min(46); await expect(dit).toContainText('Je dors depuis 15:55 ?'); expect(await dodos()).toHaveLength(3);
  // Tétée en cours : rien n'est demandé. Jour précédent : non plus.
  await tuile(page, 'sein'); await page.locator('#frm [data-side=G]').first().click(); await expect(dit.locator('[data-dp]')).toHaveCount(0); await page.locator('[data-stop]').click(); await expect(dit).toContainText("J'ai dormi de 15:55 à 16:41 ?");
  await page.click('#prev'); await expect(dit.locator('[data-dp]')).toHaveCount(0);
});

test('suivre bébé : la nuit, et une application laissée de côté', async ({ page }) => {
  await page.clock.setSystemTime(new Date(jourLocal(0) + 'T22:30:00+01:00')); await page.reload(); const dit = page.locator('#dit');
  await tuile(page, 'bib'); await valider(page); await page.clock.fastForward(4 * 36e5); await tuile(page, 'bib'); await valider(page);
  await expect(dit).toContainText("J'ai dormi de 22:30 à 02:30 ?"); await page.locator('#dit [data-dp=oui]').click(); await expect(dit).toContainText('2 h 30 de dodo'); await page.click('#prev'); await expect(dit).toContainText('1 h 30 de dodo'); await page.click('#next');
  await page.clock.fastForward(13 * 36e5); await expect(dit.locator('[data-dp]')).toHaveCount(0); await tuile(page, 'bib'); await valider(page); await expect(dit).not.toContainText("J'ai dormi"); // plus de 12 h sans rien noter
});

test('une journée très remplie : aucun logo ne se chevauche', async ({ page }) => {
  await page.evaluate(k => {
    const s = JSON.parse(localStorage.getItem('carnet-bebe')), e = {}, [a, m, j] = k.split('-').map(Number);
    for (let i = 0; i < 30; i++) { const t = new Date(a, m - 1, j, 0, i * 47).getTime(); e['i' + i] = { id: 'i' + i, k: i % 2 ? 'bib' : 'couche', t, ml: 60, what: 'pipi', end: null }; }
    s.days = { [k]: { d: k, e } }; localStorage.setItem('carnet-bebe', JSON.stringify(s));
  }, jourLocal(-1));
  await page.reload(); await page.click('#prev');
  const min = await page.evaluate(() => { let d = 999, n = 0; for (const f of document.querySelectorAll('.fil')) { const P = [...f.querySelectorAll('.pin')].map(p => [parseFloat(p.style.left), parseFloat(p.style.top)]); n += P.length; P.forEach((a, i) => P.slice(i + 1).forEach(b => d = Math.min(d, Math.hypot(a[0] - b[0], a[1] - b[1])))); } return [n, d]; });
  expect(min[0]).toBe(30); expect(min[1]).toBeGreaterThan(34);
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
