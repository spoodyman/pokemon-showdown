import { lstatSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { appRoot } from './paths.mjs';

export const MUSIC_TYPES = { '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac' };
export const musicRoot = join(appRoot, 'public/portal/assets/battle');
export const MUSIC_TRACKS = [
  { id: 'dpp-rival', name: 'Diamond / Pearl · Rival battle' },
  { id: 'dpp-trainer', name: 'Diamond / Pearl · Trainer battle' },
  { id: 'hgss-johto-trainer', name: 'HeartGold / SoulSilver · Johto trainer' },
  { id: 'hgss-kanto-trainer', name: 'HeartGold / SoulSilver · Kanto trainer' },
];
const prefix = '/portal/assets/battle/';

// Scan only the two music folders. Images, hidden files, subdirectories and
// symlinks never become tracks or downloadable audio through this route.
export function musicFile(pathname, root = musicRoot) {
  if (!pathname.startsWith(prefix)) return null;
  const relative = pathname.slice(prefix.length);
  if (!/^(?:fx\/)?[^./\\][^/\\]*$/.test(relative)) return null;
  const type = MUSIC_TYPES[extname(relative).toLowerCase()];
  if (!type) return null;
  try {
    if (relative.startsWith('fx/') && !lstatSync(join(root, 'fx')).isDirectory()) return null;
    const filename = join(root, relative), stat = lstatSync(filename);
    return stat.isFile() ? { filename, size: stat.size, type } : null;
  } catch { return null; }
}

export function musicCatalog(root = musicRoot) {
  const tracks = [];
  for (const folder of ['', 'fx']) {
    const directory = join(root, folder);
    let entries;
    try { if (!lstatSync(directory).isDirectory()) continue; entries = readdirSync(directory, { withFileTypes: true }); }
    catch (error) { if (['ENOENT', 'ENOTDIR'].includes(error.code)) continue; throw error; }
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith('.') || !MUSIC_TYPES[extname(entry.name).toLowerCase()]) continue;
      const relative = folder ? `${folder}/${entry.name}` : entry.name;
      const builtIn = !folder && MUSIC_TRACKS.find(track => `${track.id}.mp3` === entry.name);
      const stem = entry.name.slice(0, -extname(entry.name).length);
      tracks.push({ id: builtIn?.id || `file:${relative}`, name: builtIn?.name || stem.replace(/[_-]+/g, ' '),
        url: prefix + relative.split('/').map(encodeURIComponent).join('/'), folder: folder ? 'FX folder' : 'Battle folder' });
    }
  }
  return tracks.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || a.id.localeCompare(b.id, 'en'));
}
