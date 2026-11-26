import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const appRoot = fileURLToPath(new URL('../', import.meta.url));
// Relative overrides are resolved against this app, never the caller's working directory.
export const databasePath = resolve(appRoot, process.env.POKEBROS_DB || 'var/accounts.db');
