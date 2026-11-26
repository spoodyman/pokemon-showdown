import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { appRoot } from '../src/paths.mjs';
import { TrainerPortal } from '../src/accounts.mjs';
import { startAppRuntime } from '../tools/app-runtime.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'pokebros-reload-'));
  for (const name of ['package.json', 'server.mjs', 'src', 'data', 'vendor', 'public', 'tools']) cpSync(join(appRoot, name), join(root, name), { recursive: true });
  t.after(() => { assert.equal(dirname(root), resolve(tmpdir())); rmSync(root, { recursive: true, force: true }); });
  return root;
}
async function until(check) {
  const end = Date.now() + 12000;
  while (Date.now() < end) { try { if (await check()) return; } catch {} await delay(80); }
  assert.fail('Timed out waiting for reload');
}
async function portIsFree(port) {
  const server = createServer();
  await new Promise((resolveListen, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolveListen); });
  await new Promise(resolveClose => server.close(resolveClose));
}

test('live reload refreshes assets, restarts backend, recovers from errors and preserves sessions', { timeout: 30000 }, async t => {
  const root = fixture(t), database = join(root, 'var/test.db');
  const accounts = new TrainerPortal(database);
  await accounts.provisionAdmin('ReloadAdmin', 'test-only-password-123'); accounts.close();
  const workers = [];
  const runtime = startAppRuntime({ root, database, host: '127.0.0.1', port: 0, liveReload: true, onWorker: pid => workers.push(pid) });
  let port;
  try {
    ({ port } = await runtime.ready);
    const base = `http://127.0.0.1:${port}`;
    const version = async () => (await (await fetch(base + '/__dev/version')).json()).revision;
    const initial = await version();
    assert.match(await (await fetch(base)).text(), /live-reload\.js.*data-revision=/);
    const login = await fetch(base + '/api/trainer-portal/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Portal-Request': '1', Origin: base }, body: JSON.stringify({ gamertag: 'ReloadAdmin', password: 'test-only-password-123', admin: true }) });
    assert.equal(login.status, 200);const cookie = login.headers.get('set-cookie').split(';')[0];
    const filename = join(root, 'public/reload-test.css');
    writeFileSync(filename, 'body { --reload-test: 1; }');
    await until(async () => (await version()) !== initial);
    assert.match(await (await fetch(base + '/reload-test.css')).text(), /--reload-test: 1/);
    assert.equal(workers.length, 1, 'Asset changes do not restart the worker');
    const changed = await version();
    rmSync(filename);
    await until(async () => (await version()) !== changed);
    assert.equal((await fetch(base + '/reload-test.css')).status, 404);
    const serverFile = join(root, 'server.mjs'), original = readFileSync(serverFile, 'utf8');
    const updated = original.replace("res.setHeader('Cache-Control', 'no-store');", "res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Reload-Test', 'updated');");
    writeFileSync(serverFile, updated);
    await until(async () => (await fetch(base)).headers.get('x-reload-test') === 'updated');
    assert.equal(workers.length, 2);
    assert.equal((await fetch(base + '/api/trainer-portal/accounts', { headers: { cookie } })).status, 200);
    writeFileSync(serverFile, 'intentionally invalid syntax !!!');
    await until(async () => { try { await fetch(base); return false; } catch { return true; } });
    await delay(400);
    writeFileSync(serverFile, original);
    await until(async () => (await fetch(base)).status === 200);
    assert.equal((await fetch(base + '/api/trainer-portal/accounts', { headers: { cookie } })).status, 200);
    assert.ok(workers.length >= 3);
  } finally { await runtime.close(); }
  await portIsFree(port);
});

test('static mode keeps offline behavior and an occupied port does not stop the existing server', { timeout: 15000 }, async t => {
  const root = fixture(t), database = join(root, 'var/test.db');
  const runtime = startAppRuntime({ root, database, host: '127.0.0.1', port: 0, liveReload: false });
  let port;
  try {
    ({ port } = await runtime.ready);
    const base = `http://127.0.0.1:${port}`;
    assert.equal((await fetch(base + '/__dev/version')).status, 404);
    assert.doesNotMatch(await (await fetch(base)).text(), /live-reload\.js/);
    const blocked = startAppRuntime({ root, database, host: '127.0.0.1', port, liveReload: true });
    try { await assert.rejects(blocked.ready, error => ['EADDRINUSE', 'EACCES'].includes(error.code)); }
    finally { await blocked.close(); }
    assert.equal((await fetch(base)).status, 200);
  } finally { await runtime.close(); }
  await portIsFree(port);
});
