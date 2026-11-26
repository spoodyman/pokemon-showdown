import { createApp } from '../server.mjs';

const { server, accounts, reloadPublic } = createApp({
  secureCookies: process.env.POKEBROS_RUNTIME_SECURE === '1',
  liveReload: process.env.POKEBROS_RUNTIME_RELOAD === '1',
});
let closing = false;
function stop() {
  if (closing) return;
  closing = true;
  accounts.chapters?.closeFeeds();
  server.close(() => { if (process.connected) process.disconnect(); });
  server.closeIdleConnections();
}
server.once('error', error => {
  if (process.connected) process.send({ type: 'failed', code: error.code, message: error.message });
  process.exitCode = 1;
  stop();
});
server.listen(Number(process.env.POKEBROS_RUNTIME_PORT), process.env.POKEBROS_RUNTIME_HOST, () => {
  if (process.connected) process.send({ type: 'ready', port: server.address().port });
});
process.on('message', message => {
  if (message?.type === 'stop') stop();
  if (message?.type === 'assets' && !closing) {
    try { reloadPublic(); }
    catch (error) { console.error(`Could not refresh assets: ${error.message}. Save again to retry.`); }
  }
});
process.once('disconnect', stop);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
