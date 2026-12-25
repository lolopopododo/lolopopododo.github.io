// Petit serveur local pour essayer l'application : node tests/serveur.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const racine = process.env.APP_DIR || fileURLToPath(new URL('../app', import.meta.url));
const port = +process.env.PORT || 4173;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
createServer(async (q, r) => {
  try {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(racine, p));
    if (!f.startsWith(normalize(racine) + sep)) throw 0;
    const corps = await readFile(f);
    r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(corps);
  } catch { r.writeHead(404).end('Introuvable'); }
}).listen(port, '127.0.0.1', () => console.log('http://localhost:' + port));
