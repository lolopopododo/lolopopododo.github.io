/* Carnet partagé entre les parents. Facultatif : rien n'est envoyé tant qu'aucun code n'a été entré.
   Tout est chiffré ici avant l'envoi ; le serveur ne reçoit jamais la clé (contenue dans le code d'invitation).
   index.html fournit window.Carnet (lire, poser, vérifier) et prévient par Partage.change() après chaque enregistrement. */
{
const SERVEUR=['localhost','127.0.0.1'].includes(location.hostname)?'http://127.0.0.1:8787':'https://lolo-partage.lolopopododo.workers.dev';
const CLE='carnet-bebe-partage',LOT=150,$=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const te=new TextEncoder(),b64=b=>{let s='';for(const x of new Uint8Array(b))s+=String.fromCharCode(x);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')},un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
/* code d'invitation : lettres et chiffres seulement, pour qu'aucune messagerie ne le transforme */
const A32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567',vers32=s=>{let r='',v=0,n=0;for(const x of un64(s)){v=v<<8|x;n+=8;while(n>=5){n-=5;r+=A32[v>>n&31]}v&=(1<<n)-1}return n?r+A32[v<<5-n&31]:r},de32=s=>{const o=[];let v=0,n=0;for(const c of s){v=v<<5|A32.indexOf(c);n+=5;if(n>=8){n-=8;o.push(v>>n&255)}v&=(1<<n)-1}return b64(new Uint8Array(o))};
const invitation=t=>{const m=/LOLO-([A-Z2-7]{52})/.exec(t.replace(/\s/g,'').toUpperCase());return m?de32(m[1]):/LOLO-([\w-]{43})(?![\w-])/.exec(t)?.[1]};
const empreinte=s=>{let a=0xdeadbeef,b=0x41c6ce57;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);return(4294967296*(2097151&b)+(a>>>0)).toString(36)};
/* S = {code, appareil, nom, n, avis, meta:{clé:[date du changement, empreinte ('x' = supprimé), à envoyer, déjà partagé]}} */
let S=null,K=null,titres={},occupe=false,encore=false,minuteur,etat='',quand=0;
const lireS=()=>{try{return JSON.parse(localStorage.getItem(CLE))}catch{return S}},garder=()=>{try{if(S)localStorage.setItem(CLE,JSON.stringify(S));else localStorage.removeItem(CLE)}catch{}};

/* chiffrement */
const cles=async code=>{const m=await crypto.subtle.importKey('raw',un64(code),'HKDF',false,['deriveBits','deriveKey']),p=i=>({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(32),info:te.encode('lolo-partage '+i)});
return{jeton:b64(await crypto.subtle.deriveBits(p('jeton'),m,256)),aes:await crypto.subtle.deriveKey(p('contenu'),m,{name:'AES-GCM',length:256},false,['encrypt','decrypt']),nom:await crypto.subtle.deriveKey(p('noms'),m,{name:'HMAC',hash:'SHA-256',length:256},false,['sign'])}};
const cacher=async c=>b64((await crypto.subtle.sign('HMAC',K.nom,te.encode(c))).slice(0,18));
const chiffrer=async(o,aad)=>{const t=JSON.stringify(o),iv=crypto.getRandomValues(new Uint8Array(12)),n=te.encode(t).length,d=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(aad)},K.aes,te.encode(t+' '.repeat((256-n%256)%256)))),r=new Uint8Array(12+d.length);r.set(iv);r.set(d,12);return b64(r)};
const dechiffrer=async(s,aad)=>{const b=un64(s);return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12),additionalData:te.encode(aad)},K.aes,b.slice(12))))};
/* la clé est aussi rangée là où le service de notification peut la lire */
const coffre=v=>new Promise((ok,non)=>{const r=indexedDB.open('lolo-partage',1);r.onupgradeneeded=()=>r.result.createObjectStore('c');r.onerror=()=>non(r.error);r.onsuccess=()=>{const t=r.result.transaction('c','readwrite');v?t.objectStore('c').put(v,'aes'):t.objectStore('c').clear();t.oncomplete=()=>{r.result.close();ok()};t.onerror=()=>non(t.error)}});

const appel=async(chemin,corps,k=K,vite)=>{const t=JSON.stringify(corps),r=await fetch(SERVEUR+chemin,{method:'POST',headers:{Authorization:'Bearer '+k.jeton,'Content-Type':'application/json'},body:t,keepalive:!!vite&&t.length<60000,signal:AbortSignal.timeout?.(15000)});const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error('serveur'),{code:r.status,motif:j.erreur});return j};

/* carnet du téléphone mis à plat : clé -> {t,i,k,v} */
const plat=()=>{const{days,mes,cfg,res}=Carnet.lire(),P={};
for(const k of Object.keys(days).sort())for(const[i,o]of Object.entries(days[k]?.e||{})){const v=o&&Carnet.saisie(i,o);if(o&&!v)continue;if(v||!P['e'+i]?.v)P['e'+i]={t:'e',i,k,v:v||null}}
for(const[i,m]of Object.entries(mes)){const v=Carnet.mesure(m);if(v)P['m'+i]={t:'m',i,v}}
for(const[i,r]of Object.entries(res)){const v=Carnet.reserve(r);if(v)P['r'+i]={t:'r',i,v}}
if(cfg.name||cfg.birth||cfg.care||cfg.repas)P.c={t:'c',i:'c',v:Carnet.fiche(cfg)};return P};
const marque=p=>p.v?empreinte(JSON.stringify([p.k||'',p.v])):'x';

/* repère ce qui a changé sur ce téléphone depuis la dernière fois */
const examiner=(P,debut)=>{const T=Date.now();for(const[c,p]of Object.entries(P)){const h=marque(p),m=S.meta[c];if(m&&m[1]===h)continue;
if(!p.v&&!m?.[3]){delete S.meta[c];continue}/* supprimé avant d'avoir été partagé */
S.meta[c]=[debut?1:Math.max(T,(m?.[0]||0)+1),h,1,m?.[3]||0]}
for(const[c,m]of Object.entries(S.meta))if(!(c in P)&&m[1]!=='x'){/* disparu sans avoir été supprimé : on le redemande au serveur */delete S.meta[c];S.n=0}};

const recevoir=(r,P,D)=>{const c=r.t==='c'?'c':r.t+r.i;let v=null;if(!['e','m','c','r'].includes(r.t)||!Number.isFinite(r.u)||!Carnet.idOk(r.i))return;
if(r.v){v=r.t==='e'?Carnet.jourOk(r.k)&&Carnet.saisie(r.i,r.v):r.t==='m'?Carnet.mesure(r.v):r.t==='r'?Carnet.reserve(r.v):Carnet.fiche(r.v);if(!v)return}
const m=S.meta[c],h=marque({k:r.t==='e'?r.k:'',v});
if(m&&m[1]===h){if(r.u>=m[0]){m[0]=r.u;m[2]=0}m[3]=1;return}
if(m&&(m[0]>r.u||(m[0]===r.u&&m[1]>h))){m[2]=1;m[3]=1;return}/* la version d'ici est plus récente : elle sera renvoyée */
S.meta[c]=[r.u,h,0,1];D.change=true;
if(r.t==='c'){if(v)D.cfg=v}else if(r.t==='m'){if(v)D.mes[r.i]=v;else delete D.mes[r.i]}else if(r.t==='r'){if(v)D.res[r.i]=v;else delete D.res[r.i]}
else{for(const k in D.days)if(r.i in(D.days[k].e||{})&&k!==r.k)D.days[k].e[r.i]=null;if(Carnet.jourOk(r.k))(D.days[r.k]??={d:r.k,e:{}}).e[r.i]=v}
if(v)titres[c]=Carnet.titre(r.t,v)};

const annonce=async L=>{const l=L.filter(x=>x.m[0]>1).map(({c,p,m})=>{const av=titres[c],n=p.v&&Carnet.titre(p.t,p.v);return{t:!p.v?'Supprimé : '+(av||'une saisie'):m[3]&&!/en cours$/.test(av||'en cours')?'Modifié : '+n:n,q:p.t==='e'&&p.v?Carnet.moment(p.v.t):''}});if(!l.length)return null;
const par=S.nom?'par '+S.nom:'',peu=[...new Set(L.filter(x=>x.m[0]>1&&x.p.t==='e'&&x.p.v).map(x=>Carnet.alerteR(x.p.v.k,x.p.v.milk)).filter(Boolean))].join(' ');return chiffrer(l.length===1?{t:l[0].t.slice(0,120),b:[l[0].q,par].filter(Boolean).join(', ')+(peu?'. '+peu:'')}:{t:l.length+' nouveautés'+(par?' '+par:''),b:l.slice(0,5).map(x=>x.t.slice(0,70)).join('\n')+(l.length>5?'\n…':'')+(peu?'\n'+peu:'')},'avis')};

const echanger=async vite=>{if(!S||!SERVEUR)return;if(occupe){encore=true;return}occupe=true;try{K??=await cles(S.code);
for(let tour=0;tour<400&&S;tour++){const P=plat();examiner(P);garder();
const L=Object.entries(S.meta).filter(([,m])=>m[2]).slice(0,LOT).map(([c,m])=>({c,m:[...m],p:P[c]||{t:c[0],i:c.slice(1),v:null}}));
const fiches=await Promise.all(L.map(async x=>{const i=await cacher(x.c);return{i,d:await chiffrer({...x.p,u:x.m[0]},i)}}));
/* rappel de repas : le serveur ne connaît que l'heure d'envoi, le texte est chiffré */
const R=Carnet.rappel(),rappel=R?{a:R.a,m:await chiffrer({t:R.t.slice(0,120),b:R.b},'avis')}:null;
const r=await appel('/echanger',{depuis:S.n,appareil:S.appareil,fiches,avis:await annonce(L),rappel},K,vite);if(!S)return;
if(r.ok){S.n=r.n;for(const x of L){const m=S.meta[x.c];if(m){m[3]=1;if(m[0]===x.m[0]&&m[1]===x.m[1])m[2]=0}if(x.p.v)titres[x.c]=Carnet.titre(x.p.t,x.p.v)}garder();etat='';quand=Date.now();if(!Object.values(S.meta).some(m=>m[2]))break}
else{const recu=[];for(const f of r.fiches)try{recu.push(await dechiffrer(f.d,f.i))}catch{}
const n0=S.n;examiner(plat());const D=structuredClone(Carnet.lire());D.change=false;for(const x of recu)recevoir(x,null,D);if(S.n===n0)S.n=r.n;if(D.change)Carnet.poser(D.days,D.mes,D.cfg,D.res);garder()}}
}catch(e){etat=e.code===401?'code':e.code===507?'plein':'attente'}finally{occupe=false;peindre();if(encore){encore=false;prevoir(300)}}};
const prevoir=ms=>{clearTimeout(minuteur);minuteur=setTimeout(()=>echanger(),ms)};

/* notifications */
const possible=()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
const abonner=async()=>{const g=await navigator.serviceWorker.ready,{vapid}=await appel('/abonner',{appareil:S.appareil,abo:null}),cle=un64(vapid);let a=await g.pushManager.getSubscription();
if(a&&b64(a.options.applicationServerKey)!==vapid){await a.unsubscribe();a=null}a??=await g.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:cle});
const j=a.toJSON();await appel('/abonner',{appareil:S.appareil,abo:{endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth}});S.avis=1;garder()};
const activerAvis=async()=>{if(!possible())return Carnet.dire("Ouvrez d'abord l'application par son icône, sur l'écran d'accueil.");
if(await Notification.requestPermission()!=='granted')return Carnet.dire('Notifications refusées. Vous pouvez les permettre dans les réglages du téléphone.');
try{await abonner();Carnet.dire('Notifications activées')}catch{Carnet.dire("Les notifications n'ont pas pu être activées. Réessayez.")}peindre()};
const couperAvis=async()=>{S.avis=0;garder();peindre();try{await appel('/abonner',{appareil:S.appareil,abo:null})}catch{}try{await(await(await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe()}catch{}};

/* essai demandé par le parent : même chemin que le vrai rappel, vers ce téléphone seulement */
const essai=async()=>{if(!S)return;try{const r=await appel('/essai',{appareil:S.appareil,avis:await chiffrer({t:'Essai du rappel de repas',b:'Cette notification arrive bien sur ce téléphone.'},'avis')});Carnet.dire(r.ok?"Verrouillez vite le téléphone : l'essai arrive dans 10 secondes":'Coupez puis réactivez les notifications dans « Carnet partagé »')}catch{Carnet.dire("Pas de connexion. L'essai n'est pas parti.")}};

/* rejoindre, inviter, quitter */
const entrer=async(texte,nom,nouveau)=>{const inv=invitation(texte),act=/\b[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}\b/.exec(texte.toUpperCase());if(!inv&&!act)throw Error("Ce code n'est pas complet. Copiez tout le message reçu, puis collez-le ici.");
if(!inv&&!nouveau)throw Object.assign(Error(),{nouveau:true});
const code=inv||b64(crypto.getRandomValues(new Uint8Array(32))),k=await cles(code),appareil=b64(crypto.getRandomValues(new Uint8Array(12)));
try{if(!inv)await appel('/ouvrir',{activation:act[0]},k);await appel('/echanger',{depuis:0,appareil,fiches:[]},k)}catch(e){throw Error(e.code===429?'Trop d\'essais. Réessayez dans une heure.':e.motif==='complet'?'Tous les carnets partagés sont déjà utilisés.':e.code===403?"Ce code ne peut pas être utilisé. Pour rejoindre l'autre parent, collez tout son message d'invitation.":e.code===401?"Ce code n'est pas reconnu.":'Pas de connexion. Réessayez dans un instant.')}
if(S){if(S.code===code)throw Error('Ce téléphone est déjà dans ce carnet partagé.');/* changement de carnet : l'ancien n'envoie plus rien ici */appel('/abonner',{appareil:S.appareil,abo:null}).catch(()=>{})}
K=k;titres={};S={fiche2:2,repere:repere(k),code,appareil,nom:nom.trim().slice(0,20),n:0,avis:0,meta:{}};await coffre(k.aes).catch(()=>{});const P=plat();examiner(P,true);
if(inv&&S.meta.c)S.meta.c=[0,S.meta.c[1],0,0];/* la fiche du bébé déjà partagée l'emporte */for(const[c,p]of Object.entries(P))if(p.v)titres[c]=Carnet.titre(p.t,p.v);garder();await echanger()};
const repere=k=>{const n=empreinte(k.jeton).toUpperCase().replace(/[^A-Z0-9]/g,'');return n.slice(-4)};
const inviter=async()=>{const t=`Rejoins le carnet de bébé sur Lolo Popo Dodo.\n1. Installe l'application : https://lolopopododo.github.io\n2. Copie tout ce message.\n3. Ouvre l'application par son icône, onglet Bébé, « J'ai reçu une invitation », puis « Coller l'invitation ».\n\nLOLO-${vers32(S.code)}`;
try{if(navigator.share)return await navigator.share({text:t})}catch(e){if(e.name==='AbortError')return}try{await navigator.clipboard.writeText(t);Carnet.dire('Invitation copiée : collez-la dans un message')}catch{fenetre('Inviter',`<p>Copiez ce message et envoyez-le à l'autre parent.</p><textarea rows="9" readonly>${esc(t)}</textarea>`)}};
const quitter=async()=>{const k=K,a=S?.appareil;if(S?.avis)await couperAvis().catch(()=>{});S=null;K=null;titres={};garder();coffre(null).catch(()=>{});if(k&&a)appel('/abonner',{appareil:a,abo:null},k).catch(()=>{});peindre()};

/* affichage */
let D;const fenetre=(titre,html)=>{if(!D){D=document.createElement('dialog');D.id='pd';D.setAttribute('aria-labelledby','pt');document.body.append(D);D.addEventListener('click',e=>{if(e.target===D||e.target.closest('[data-p=fermer]'))D.close()})}D.innerHTML=`<div class="top"><h2 id="pt" tabindex="-1" autofocus>${titre}</h2><button type="button" data-p="fermer">Fermer</button></div>${html}`;if(!D.open)D.showModal()};
const demander=()=>{fenetre('Carnet partagé',`<form id="pf"><p>Copiez d'abord tout le message reçu, puis touchez ce bouton.</p><button type="button" id="p-coller" style="width:100%;margin-bottom:12px">Coller l'invitation</button><label>Invitation ou code<textarea id="p-code" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea></label><label>Vous êtes<input id="p-nom" maxlength="20" placeholder="Maman, Papa…" autocomplete="off"><small>Affiché dans les notifications de l'autre parent.</small></label><p>Les saisies de ce téléphone rejoindront le carnet partagé. Elles sont chiffrées avant l'envoi.</p><p class="warn" id="p-err" role="alert" hidden></p><button class="go">Rejoindre</button></form>`);
let nouveau=false;$('p-code').addEventListener('input',()=>{nouveau=false;$('p-err').hidden=true;$('pf').querySelector('.go').textContent='Rejoindre'});
$('p-coller').onclick=async()=>{try{$('p-code').value=await navigator.clipboard.readText();$('p-code').dispatchEvent(new Event('input'));if(!invitation($('p-code').value))throw 0;$('p-nom').focus()}catch{$('p-err').textContent="L'invitation n'a pas été trouvée. Copiez tout le message reçu, puis appuyez longuement dans la case « Invitation ou code » pour le coller.";$('p-err').hidden=false}};
$('pf').addEventListener('submit',async e=>{e.preventDefault();const b=$('pf').querySelector('.go');if(b.disabled)return;b.disabled=true;b.textContent='Un instant…';$('p-err').hidden=true;try{await entrer($('p-code').value,$('p-nom').value,nouveau);D.close();Carnet.dire(Carnet.lire().cfg.name?'Vous êtes dans le carnet de '+Carnet.lire().cfg.name:'Carnet partagé')}catch(x){if(x.nouveau){nouveau=true;$('p-err').textContent="Ce code ouvre un nouveau carnet vide. Si l'autre parent vous a invité, collez plutôt son message : sinon, vous ne serez pas dans le même carnet.";$('p-err').hidden=false;b.disabled=false;b.textContent='Ouvrir un nouveau carnet';return}$('p-err').textContent=x.code||!x.message?'Une erreur est survenue. Réessayez.':x.message;$('p-err').hidden=false}b.disabled=false;b.textContent='Rejoindre';peindre()})};
const peindre=()=>{const z=$('partage'),l=$('pcode');if(!z)return;if(!S)Carnet.peindreRappel();l.hidden=!SERVEUR||!!S;/* premier lancement : l'invitation passe en haut */const{cfg}=Carnet.lire();if(!cfg.name&&!cfg.birth)$('cfg').before(l);else $('partage').before(l);if(S)$('p-rep').textContent='Repère du carnet : '+S.repere+'. Il doit être le même chez l\'autre parent.';z.hidden=!S;$('ou').textContent=S?'Gardez une copie de temps en temps, par précaution.':'Gardez une copie de temps en temps : tout est sur ce téléphone et nulle part ailleurs.';if(!S)return;
const n=Object.values(S.meta).filter(m=>m[2]).length;$('p-etat').textContent=etat==='code'?"Ce carnet partagé n'existe plus. Vos saisies restent sur ce téléphone.":etat==='plein'?'Le carnet partagé est plein. Vos saisies restent sur ce téléphone.':etat==='attente'?`Pas de connexion. ${n?n+(n>1?' changements partiront':' changement partira')+' dès':'Mise à jour dès'} le retour du réseau.`:quand?'À jour à '+Carnet.heure(quand)+'.':'Mise à jour…';$('p-etat').className=etat==='code'||etat==='plein'?'warn':'';
$('p-avis').textContent=S.avis?'Couper les notifications':'Activer les notifications';Carnet.peindreRappel()};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
if(b.id==='pcode'||b.id==='p-autre')demander();else if(b.id==='p-inv')inviter();else if(b.id==='p-avis')S.avis?couperAvis():activerAvis();
else if(b.id==='p-quit')fenetre('Quitter le partage ?','<p>Ce téléphone garde toutes ses saisies, mais ne recevra plus celles de l\'autre parent.</p><button class="go" id="p-oui">Quitter le partage</button>');else if(b.id==='p-oui'){D.close();quitter()}});

window.Partage={
change:()=>{if(!S)return;const f=lireS();if(f?.code===S.code&&f.n>S.n)S=f;examiner(plat());garder();prevoir(1200)},
supprimer:c=>{if(!S)return;const m=S.meta[c];if(m?.[3])S.meta[c]=[Math.max(Date.now(),m[0]+1),'x',1,1];else delete S.meta[c]},
peindre,essai,avis:()=>!S?'sans':S.avis?'oui':'non',
demarrer:async()=>{S=SERVEUR?lireS():null;peindre();if(!S)return;
/* les versions d'avant le rappel et les réserves les laissaient de côté : on relit tout une fois */if(S.fiche2!==2){S.fiche2=2;S.n=0;const m=S.meta.c;if(m&&!m[2])m[0]=0;garder()}for(const[c,p]of Object.entries(plat()))if(p.v)titres[c]=Carnet.titre(p.t,p.v);
try{K=await cles(S.code);S.repere=repere(K);peindre();await coffre(K.aes)}catch{}await echanger();if(S?.avis&&possible()&&Notification.permission==='granted')abonner().catch(()=>{})}};
document.addEventListener('visibilitychange',()=>{if(!S)return;clearTimeout(minuteur);echanger(document.hidden)});
addEventListener('online',()=>echanger());
/* batterie : avec les notifications, chaque nouveauté arrive d'elle-même et la relève n'est qu'un secours. Application cachée : aucune relève. */
let releve;const relever=()=>{clearTimeout(releve);if(document.hidden)return;const pousse=S?.avis&&possible()&&Notification.permission==='granted';releve=setTimeout(()=>{if(S)echanger();relever()},pousse?300000:60000)};
document.addEventListener('visibilitychange',relever);relever();
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data==='nouveau')echanger()});
}
