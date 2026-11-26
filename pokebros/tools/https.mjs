import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { startAppRuntime } from './app-runtime.mjs';
import { appRoot } from '../src/paths.mjs';
import { installCloudflared } from './install-cloudflared.mjs';

const port = Number(process.env.POKEBROS_PORT || process.env.PORT || 8000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('POKEBROS_PORT must be between 1 and 65535.');
const directory = join(appRoot, 'var');
const statePath = join(directory, 'https.json');
const logPath = join(directory, 'https-tunnel.log');
let runtime, workerPid, tunnel, closing = false, publicUrl = '', registered = false, startupTimer;

function stop(code = 0) {
  if (closing) return;
  closing = true;
  clearTimeout(startupTimer);
  process.exitCode = code;
  tunnel?.kill();
  void runtime?.close();
  try {
    if (JSON.parse(readFileSync(statePath, 'utf8')).pid === process.pid) rmSync(statePath);
  } catch {}
}
const startedAt = new Date().toISOString();
function saveState() {
  if (publicUrl && registered && !closing) writeFileSync(statePath, JSON.stringify({ url: publicUrl, pid: process.pid, workerPid, tunnelPid: tunnel.pid, port, hotReload: runtime.liveReload, startedAt }, null, 2) + '\n');
}
function announce() {
  if (!publicUrl || !registered || closing) return;
  clearTimeout(startupTimer);
  saveState();
  console.log(`Open Pokébros: ${publicUrl}`);
  console.log(`Admin portal: ${publicUrl}/admin`);
  console.log('Use this HTTPS link on your phone and allow camera access.');
  console.log(runtime.liveReload ? 'Live reload is on. Saved app changes refresh browsers without changing this HTTPS link.' : 'Live reload is off. Offline/PWA caching is enabled.');
  console.log('Keep this process running. Ctrl+C stops the app and its tunnel. A new start creates a new URL.');
}
let announced = false;
function tunnelLine(line) {
  appendFileSync(logPath, line + '\n');
  const match = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/);
  if (match) publicUrl = match[0];
  if (line.includes('Registered tunnel connection')) registered = true;
  if (publicUrl && registered && !announced) { announced = true; announce(); }
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop());
process.on('message', message => { if (message?.type === 'stop') { stop(); if (process.connected) process.disconnect(); } });
process.once('disconnect', () => stop());

try {
  const binary = process.env.POKEBROS_CLOUDFLARED ? resolve(process.env.POKEBROS_CLOUDFLARED) : await installCloudflared();
  if (!closing) {
    runtime = startAppRuntime({ host: '127.0.0.1', port, secureCookies: true, onWorker: pid => { workerPid = pid; saveState(); } });
    await runtime.ready;
    if (closing) throw new Error('HTTPS startup stopped.');
    mkdirSync(directory, { recursive: true });
    writeFileSync(logPath, '');
    console.log(`Pokébros is listening privately on 127.0.0.1:${port}. Connecting HTTPS…`);
    tunnel = spawn(binary, ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${port}`], {
      cwd: directory, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const stream of [tunnel.stdout, tunnel.stderr]) {
      let buffer = '';
      stream.setEncoding('utf8');
      stream.on('data', data => {
        buffer += data;
        let newline;
        while ((newline = buffer.indexOf('\n')) >= 0) { tunnelLine(buffer.slice(0, newline)); buffer = buffer.slice(newline + 1); }
      });
      stream.on('end', () => { if (buffer) tunnelLine(buffer); });
    }
    tunnel.once('error', error => { console.error(`HTTPS connector could not start: ${error.message}`); stop(1); });
    tunnel.once('exit', () => {
      if (!closing) { console.error('HTTPS connector stopped. Check pokebros/var/https-tunnel.log and run start:https again.'); stop(1); }
    });
    startupTimer = setTimeout(() => {
      console.error('HTTPS connection timed out. Check the internet connection and pokebros/var/https-tunnel.log.'); stop(1);
    }, 90000);
  }
} catch (error) {
  console.error(['EADDRINUSE', 'EACCES'].includes(error.code) ? `Port ${port} is unavailable. Stop the existing app before running start:https, or choose another POKEBROS_PORT.` : error.message);
  stop(1);
}
