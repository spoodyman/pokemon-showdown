import { DatabaseSync, backup } from 'node:sqlite';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, constants } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { databasePath } from '../src/paths.mjs';

/** Import a consistent SQLite snapshot without changing the source or replacing existing app accounts. */
export async function importAccounts(source, destination = databasePath) {
  source = resolve(source);
  destination = resolve(destination);
  if (source === destination) throw new Error('Source and destination must be different.');
  if (!existsSync(source)) throw new Error('Source database does not exist.');
  if (existsSync(destination) || existsSync(`${destination}.key`)) throw new Error('Destination already exists. No accounts were overwritten.');
  const database = new DatabaseSync(source, { readOnly: true });
  let staging;
  try {
    const columns = database.prepare('PRAGMA table_info(accounts)').all().map(column => column.name);
    if (!['id', 'gamertag', 'password', 'role', 'active', 'created'].every(column => columns.includes(column))) {
      throw new Error('Source is not a compatible Pokébros account database.');
    }
    const hasEncryptedCodes = columns.includes('access_code') && database.prepare('SELECT 1 FROM accounts WHERE access_code IS NOT NULL LIMIT 1').get();
    if (hasEncryptedCodes && !existsSync(`${source}.key`)) throw new Error('The source encryption key is required to preserve trainer codes.');
    if (existsSync(`${source}.key`) && readFileSync(`${source}.key`).length !== 32) throw new Error('Source encryption key is invalid.');
    mkdirSync(dirname(destination), { recursive: true });
    staging = mkdtempSync(join(dirname(destination), '.account-import-'));
    const snapshot = join(staging, 'accounts.db');
    await backup(database, snapshot);
    // The server should be stopped during import. Exclusive copies also guard accidental replacement.
    if (existsSync(`${source}.key`)) copyFileSync(`${source}.key`, `${destination}.key`, constants.COPYFILE_EXCL);
    try { copyFileSync(snapshot, destination, constants.COPYFILE_EXCL); } catch (error) {
      // Retain the copied key for recovery if copying the database fails.
      throw new Error('Import could not finish. Source accounts are unchanged. Check the destination and its key.', { cause: error });
    }
    return { accounts: database.prepare('SELECT COUNT(*) AS count FROM accounts').get().count };
  } finally {
    database.close();
    if (staging && dirname(staging) === dirname(destination) && staging.startsWith(join(dirname(destination), '.account-import-'))) {
      rmSync(staging, { recursive: true, force: true });
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) {
    console.error('Usage: npm run import-accounts -- /absolute/path/to/trainer-portal.db');
    process.exitCode = 1;
  } else {
    importAccounts(process.argv[2]).then(result => console.log(`Imported ${result.accounts} accounts. Access codes, roles and sessions are preserved.`))
      .catch(error => { console.error(error.message); process.exitCode = 1; });
  }
}
