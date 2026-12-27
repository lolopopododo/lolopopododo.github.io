// Changer ce numéro à chaque mise en ligne : les téléphones prennent alors la nouvelle version.
const V='carnet-bebe-18';
const FILES=['./','index.html','manifest.webmanifest','confidentialite.html','icon-180.png','icon-192.png','icon-512.png','fonts/fonts.css','theme.css','theme.js','partage.js','fonts/nunito.woff2','fonts/fredoka.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('carnet-bebe-')&&n!==V).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&new URL(e.request.url).origin===location.origin)e.respondWith(caches.open(V).then(async c=>await c.match(e.request,{ignoreSearch:true})||fetch(e.request)))});

// Carnet partagé : la notification arrive chiffrée, elle est lue ici avec la clé gardée sur le téléphone.
const cle=()=>new Promise(ok=>{const r=indexedDB.open('lolo-partage',1);r.onupgradeneeded=()=>r.result.createObjectStore('c');r.onerror=()=>ok(null);r.onsuccess=()=>{const g=r.result.transaction('c').objectStore('c').get('aes');g.onsuccess=()=>{r.result.close();ok(g.result)};g.onerror=()=>ok(null)}});
// Pas de « tag » : une notification qui en remplace une autre peut arriver sans son ni bandeau.
self.addEventListener('push',e=>e.waitUntil((async()=>{let m={t:'Nouveauté dans le carnet',b:''};try{const b=Uint8Array.from(atob(e.data.text().replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));m=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12),additionalData:new TextEncoder().encode('avis')},await cle(),b.slice(12))))}catch{}
for(const c of await self.clients.matchAll({type:'window'}))c.postMessage('nouveau');await self.registration.showNotification(String(m.t),{body:String(m.b||''),icon:'icon-192.png',lang:'fr'})})()));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window'}).then(l=>l[0]?l[0].focus():self.clients.openWindow('./')))});
