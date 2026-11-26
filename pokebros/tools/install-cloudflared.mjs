import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appRoot } from '../src/paths.mjs';

export const tunnelBinary = join(appRoot, 'var', 'bin', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
const metadataPath = tunnelBinary + '.json';
const digest = data => createHash('sha256').update(data).digest('hex');

export async function installCloudflared() {
  if (existsSync(tunnelBinary) && existsSync(metadataPath)) {
    const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
    if (digest(readFileSync(tunnelBinary)) !== metadata.sha256) throw new Error('cloudflared checksum changed. Remove the files in var/bin and run setup:https again.');
    return tunnelBinary;
  }
  const arch = { x64: 'amd64', ia32: '386', arm64: 'arm64', arm: 'arm' }[process.arch];
  const assetName = process.platform === 'win32' && ['amd64', '386'].includes(arch) ? `cloudflared-windows-${arch}.exe` :
    process.platform === 'linux' && arch ? `cloudflared-linux-${arch}` : null;
  if (!assetName) throw new Error('Automatic tunnel installation supports Windows and Linux. Install cloudflared and set POKEBROS_CLOUDFLARED to its full path on other systems.');
  console.log('Downloading the official Cloudflare HTTPS connector…');
  const headers = { 'User-Agent': 'Pokebros-HTTPS-setup', Accept: 'application/vnd.github+json' };
  const releaseResponse = await fetch('https://api.github.com/repos/cloudflare/cloudflared/releases/latest', { headers, signal: AbortSignal.timeout(30000) });
  if (!releaseResponse.ok) throw new Error(`Cloudflare release lookup failed (${releaseResponse.status}). Try setup:https again.`);
  const release = await releaseResponse.json();
  const asset = release.assets?.find(asset => asset.name === assetName);
  if (!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest || '') || !asset.browser_download_url.startsWith('https://github.com/cloudflare/cloudflared/releases/download/')) {
    throw new Error('The official release did not provide a verified download for this platform.');
  }
  const response = await fetch(asset.browser_download_url, { signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error(`Cloudflare download failed (${response.status}).`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length !== asset.size || digest(bytes) !== asset.digest.slice(7)) throw new Error('Cloudflare download checksum mismatch; nothing was installed.');
  mkdirSync(join(appRoot, 'var', 'bin'), { recursive: true });
  const pending = tunnelBinary + '.download';
  try {
    writeFileSync(pending, bytes);
    chmodSync(pending, 0o755);
    renameSync(pending, tunnelBinary);
    writeFileSync(metadataPath, JSON.stringify({ version: release.tag_name, sha256: asset.digest.slice(7), source: asset.browser_download_url }, null, 2) + '\n');
  } finally { rmSync(pending, { force: true }); }
  console.log(`Verified cloudflared ${release.tag_name}; saved in pokebros/var/bin.`);
  return tunnelBinary;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  installCloudflared().catch(error => { console.error(error.message); process.exitCode = 1; });
}
