/* Choix jour, nuit ou automatique (réglage du téléphone). Chargé en premier pour éviter un éclair blanc la nuit. */
{const C='carnet-bebe-theme',m=matchMedia('(prefers-color-scheme: dark)');
const lire=()=>{try{return localStorage.getItem(C)||'auto'}catch{return choix}};let choix='auto';
const poser=()=>{const c=lire(),n=c==='nuit'||(c==='auto'&&m.matches);document.documentElement.dataset.theme=n?'nuit':'jour';document.querySelector('meta[name=theme-color]')?.setAttribute('content',n?'#271d2c':'#fff7ef')};
window.theme={lire,choisir:c=>{choix=c;try{localStorage.setItem(C,c)}catch{}poser()}};
m.addEventListener('change',poser);poser()}
