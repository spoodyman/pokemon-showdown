import { networkInterfaces } from 'node:os';
import { startAppRuntime } from './app-runtime.mjs';

const port = Number(process.env.POKEBROS_PORT || process.env.PORT || 8000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('POKEBROS_PORT must be between 1 and 65535.');
const host = process.env.POKEBROS_HOST || '0.0.0.0';
const runtime = startAppRuntime({ host, port, secureCookies: process.env.POKEBROS_SECURE_COOKIES === '1' });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void runtime.close(); });
process.on('message', message => { if (message?.type === 'stop') { void runtime.close(); if (process.connected) process.disconnect(); } });
process.once('disconnect', () => { void runtime.close(); });
try {
  await runtime.ready;
  const displayHost = ['127.0.0.1', '0.0.0.0'].includes(host) ? 'localhost' : host.includes(':') ? `[${host}]` : host;
  console.log(`Pokébros is ready at http://${displayHost}:${port}`);
  if (host === '0.0.0.0') {
    const addresses = new Set(Object.values(networkInterfaces()).flat().filter(address => address?.family === 'IPv4' && !address.internal).map(address => address.address));
    for (const address of addresses) console.log(`Network access: http://${address}:${port}`);
  }
  console.log(runtime.liveReload ? 'Live reload is on. Save frontend or server changes to refresh open browsers.' : 'Live reload is off. Offline/PWA caching is enabled.');
  console.log('Ctrl+C stops the app and frees its port.');
} catch (error) { console.error(error.message); process.exitCode = 1; await runtime.close(); }
