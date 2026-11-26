import { createServer } from 'node:http';
import { createReadStream, readFileSync, readdirSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import { randomUUID } from 'node:crypto';
import { TrainerPortal } from './src/accounts.mjs';
import { appRoot } from './src/paths.mjs';
import { MUSIC_TYPES, musicFile } from './src/music-catalog.mjs';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.mp3': 'audio/mpeg',
};
const pages = new Set(['/', '/party', '/box', '/pokedex', '/bag', '/shop', '/missions', '/battle', '/starter', '/admin', '/admin/bros', '/admin/pokemon', '/admin/npcs', '/admin/chapters', '/admin/music']);

function publicFiles() {
  const files = new Map();
  function visit(directory, prefix = '') {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const pathname = `${prefix}/${entry.name}`;
      const filename = join(directory, entry.name);
      if (entry.isDirectory()) visit(filename, pathname);
      else if (entry.isFile() && types[extname(entry.name)]) {
        if (MUSIC_TYPES[extname(entry.name).toLowerCase()] && ['/portal/assets/battle', '/portal/assets/battle/fx'].includes(prefix)) continue;
        files.set(pathname, { body: readFileSync(filename), type: types[extname(entry.name)] });
      }
    }
  }
  visit(join(appRoot, 'public'));
  return files;
}

export function createApp({ database, secureCookies = process.env.POKEBROS_SECURE_COOKIES === '1', liveReload = false } = {}) {
  const accounts = new TrainerPortal(database);
  let files = publicFiles();
  let revision = randomUUID();
  const reloadPublic = () => { const next = publicFiles(); files = next; revision = randomUUID(); };
  const server = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'self'; object-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self' blob:; form-action 'self'");
    if (accounts.handle(req, res, secureCookies || !!req.socket.encrypted)) return;
    req.resume();
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('Method not allowed');
      return;
    }
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch {
      res.writeHead(400); res.end('Invalid request'); return;
    }
    const route = pathname.replace(/\/$/, '') || '/';
    // Read music from disk on demand so newly added tracks work immediately,
    // including without hot reload, and large songs do not live in RAM.
    const music = musicFile(pathname);
    if (music) {
      let start = 0, end = music.size - 1, status = 200;
      res.setHeader('Accept-Ranges', 'bytes');
      if (req.method === 'GET' && req.headers.range) {
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        start = Number(range?.[1]); end = range?.[2] ? Number(range[2]) : music.size - 1;
        if (range && !range[1] && range[2]) { start = Math.max(0, music.size - Number(range[2])); end = music.size - 1; }
        if (!range || !range[1] && !range[2] || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= music.size) {
          res.writeHead(416, { 'Content-Range': `bytes */${music.size}`, 'Content-Length': 0 }); res.end(); return;
        }
        end = Math.min(end, music.size - 1); status = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${music.size}`);
      }
      res.writeHead(status, { 'Content-Type': music.type, 'Content-Length': Math.max(0, end - start + 1) });
      if (req.method === 'HEAD' || !music.size) { res.end(); return; }
      const stream = createReadStream(music.filename, { start, end });
      stream.on('error', () => res.destroy()); res.once('close', () => stream.destroy()); stream.pipe(res);
      return;
    }
    if (liveReload && route === '/__dev/version') {
      const body = JSON.stringify({ revision });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    const file = files.get(pages.has(route) ? '/index.html' : pathname);
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(req.method === 'HEAD' ? undefined : 'Page not found');
      return;
    }
    const body = liveReload && pages.has(route) ? Buffer.from(file.body.toString().replace('<head>', `<head>\n<script src="/portal/live-reload.js" data-revision="${revision}" defer></script>`)) : file.body;
    if (file.type === 'audio/mpeg') {
      // Safari requests byte ranges for media, including the initial play request.
      res.setHeader('Accept-Ranges', 'bytes');
      if (req.method === 'GET' && req.headers.range) {
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        let start = Number(range?.[1]), end = range?.[2] ? Number(range[2]) : body.length - 1;
        if (range && !range[1] && range[2]) { start = Math.max(0, body.length - Number(range[2])); end = body.length - 1; }
        if (!range || !range[1] && !range[2] || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= body.length) {
          res.writeHead(416, { 'Content-Range': `bytes */${body.length}`, 'Content-Length': 0 }); res.end(); return;
        }
        end = Math.min(end, body.length - 1);
        res.writeHead(206, { 'Content-Type': file.type, 'Content-Range': `bytes ${start}-${end}/${body.length}`, 'Content-Length': end - start + 1 });
        res.end(body.subarray(start, end + 1)); return;
      }
    }
    res.writeHead(200, { 'Content-Type': file.type, 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  server.on('close', () => accounts.close());
  return { server, accounts, reloadPublic };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.POKEBROS_PORT || process.env.PORT || 8000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('POKEBROS_PORT must be between 1 and 65535.');
  const host = process.env.POKEBROS_HOST || '0.0.0.0';
  const { server, accounts } = createApp();
  server.on('error', error => { console.error(`Pokébros could not start: ${error.message}`); process.exitCode = 1; });
  server.listen(port, host, () => {
    const displayHost = ['127.0.0.1', '0.0.0.0'].includes(host) ? 'localhost' : host.includes(':') ? `[${host}]` : host;
    console.log(`Pokébros is ready at http://${displayHost}:${port}`);
    if (host === '0.0.0.0') {
      const addresses = new Set(Object.values(networkInterfaces()).flat().filter(address => address?.family === 'IPv4' && !address.internal).map(address => address.address));
      for (const address of addresses) console.log(`Network access: http://${address}:${port}`);
      console.log(`WAN access requires a router TCP port forward to this PC on port ${port}.`);
    }
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { accounts.chapters?.closeFeeds(); server.close(); });
}
