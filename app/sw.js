// Changer ce numéro à chaque mise en ligne : les téléphones prennent alors la nouvelle version.
const V='carnet-bebe-5';
const FILES=['./','index.html','manifest.webmanifest','confidentialite.html','icon-180.png','icon-192.png','icon-512.png','fonts/fonts.css','theme.css','theme.js','fonts/nunito.woff2','fonts/fredoka.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('carnet-bebe-')&&n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)e.respondWith(caches.open(V).then(async c=>await c.match(e.request,{ignoreSearch:true})||fetch(e.request)))});
