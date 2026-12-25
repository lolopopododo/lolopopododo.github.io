// Crée les secrets du serveur. node cles.mjs > .dev.vars (essais) ; ce fichier n'est jamais publié.
import { webcrypto as c, randomInt } from 'node:crypto';
const k = await c.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
const j = await c.subtle.exportKey('jwk', k.privateKey), p = Buffer.from(await c.subtle.exportKey('raw', k.publicKey)).toString('base64url');
const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', mot = () => Array.from({ length: 4 }, () => A[randomInt(A.length)]).join('');
console.log(`ACTIVATION=${[mot(), mot(), mot()].join('-')}\nVAPID_PUBLIC=${p}\nVAPID_PRIVATE=${j.d}${process.argv[2] === 'essai' ? '\nESSAI=1' : ''}`);
