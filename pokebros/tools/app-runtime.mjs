import { fork } from 'node:child_process';
import { watch } from 'node:fs';
import { extname, join } from 'node:path';
import { appRoot } from '../src/paths.mjs';

export function startAppRuntime({ host, port, database, secureCookies = false, liveReload = process.env.POKEBROS_HOT_RELOAD !== '0', root = appRoot, onWorker = () => {} } = {}) {
  const watchers = [];
  let worker, closing = false, closePromise, timer, flushing = false, restart = false, assets = false;
  function boot() {
    const child = fork(join(root, 'tools/app-worker.mjs'), [], {
      cwd: root, windowsHide: true, execArgv: [], stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
      env: { ...process.env, ...(database ? { POKEBROS_DB: database } : {}), POKEBROS_RUNTIME_HOST: host, POKEBROS_RUNTIME_PORT: String(port), POKEBROS_RUNTIME_SECURE: secureCookies ? '1' : '0', POKEBROS_RUNTIME_RELOAD: liveReload ? '1' : '0' },
    });
    const current = { child, stopping: false };
    worker = current;
    current.exited = new Promise(resolveExit => child.once('close', resolveExit));
    current.ready = new Promise((resolveReady, reject) => {
      const timeout = setTimeout(() => { reject(new Error('The app did not start within 15 seconds.')); child.kill(); }, 15000);
      child.on('message', message => {
        if (message?.type === 'ready') {
          clearTimeout(timeout);
          port = message.port;
          onWorker(child.pid);
          resolveReady({ port, pid: child.pid });
        }
        if (message?.type === 'failed') { clearTimeout(timeout); reject(Object.assign(new Error(message.message), { code: message.code })); }
      });
      child.once('error', error => { clearTimeout(timeout); reject(error); });
      child.once('exit', () => {
        clearTimeout(timeout);
        reject(new Error('The app stopped before it was ready.'));
        if (!current.stopping && !closing) console.error('The app stopped. Fix the error and save a watched file to restart it.');
      });
    });
    return current.ready;
  }
  async function stopWorker() {
    const current = worker;
    if (!current) return;
    current.stopping = true;
    if (current.child.exitCode === null && current.child.signalCode === null) {
      const kill = setTimeout(() => current.child.kill(), 5000);
      if (current.child.connected) current.child.send({ type: 'stop' }, error => { if (error) current.child.kill(); });
      else current.child.kill();
      await current.exited;
      clearTimeout(kill);
    }
    if (worker === current) worker = null;
  }
  async function flush() {
    if (closing || flushing) return;
    flushing = true;
    try {
      while (!closing && (restart || assets)) {
        const replace = restart || !worker || worker.child.exitCode !== null || worker.child.signalCode !== null;
        restart = assets = false;
        if (replace) {
          console.log('Code changed. Restarting Pokébros; the HTTPS tunnel stays connected.');
          await stopWorker();
          if (!closing) await boot();
        } else if (worker.child.connected) {
          worker.child.send({ type: 'assets' }, error => { if (error && !closing) console.error('Asset refresh interrupted; save again to retry.'); });
          console.log('Assets updated. Open browsers will refresh.');
        }
      }
    } catch (error) { if (!closing) console.error(`Reload failed: ${error.message}`); }
    finally {
      flushing = false;
      if (!closing && (restart || assets)) { clearTimeout(timer); timer = setTimeout(flush, 250); }
    }
  }
  function changed(backend, name) {
    if (closing) return;
    if (name && !['.js', '.cjs', '.mjs', '.json', '.html', '.css', '.svg', '.png', '.gif', '.mp3', '.ogg', '.wav', '.m4a', '.aac', '.flac', '.ttf', '.txt', '.webmanifest'].includes(extname(String(name)).toLowerCase())) return;
    if (backend) restart = true; else assets = true;
    clearTimeout(timer); timer = setTimeout(flush, 250);
  }
  const close = () => closePromise ||= (async () => {
    closing = true; clearTimeout(timer);
    watchers.forEach(watcher => watcher.close());
    await stopWorker();
  })();
  try {
    if (liveReload) {
      for (const directory of ['public', 'src', 'data', 'vendor']) watchers.push(watch(join(root, directory), { recursive: true }, (_event, name) => changed(directory !== 'public', name)));
      watchers.push(watch(root, (_event, name) => { if (String(name) === 'server.mjs') changed(true, name); }));
      watchers.push(watch(join(root, 'tools'), (_event, name) => { if (String(name) === 'app-worker.mjs') changed(true, name); }));
      for (const watcher of watchers) watcher.on('error', error => console.error(`File watcher: ${error.message}`));
    }
    const ready = boot();
    ready.catch(() => { void close(); });
    return { ready, close, liveReload };
  } catch (error) { void close(); throw error; }
}
