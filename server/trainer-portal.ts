/** Local trainer accounts. Deliberately separate from the public Showdown identity service. */
import {
	createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, scrypt, timingSafeEqual,
} from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const PREFIX = '/api/trainer-portal/';
const COOKIE = 'trainer_session';
const SESSION_MS = 8 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
type Account = {
	id: string, gamertag: string, password: string, role: string, active: number, created: number,
	access_code: string | null,
};

class PortalError extends Error {
	status: number;
	code: string;
	constructor(status: number, code: string) {
		super(code);
		this.status = status;
		this.code = code;
	}
}

function hashPassword(password: string, salt = randomBytes(16).toString('hex')): Promise<string> {
	return new Promise((resolveHash, reject) => {
		scrypt(password, salt, 64, (error, key) => {
			if (error) return reject(error);
			resolveHash(`${salt}:${key.toString('hex')}`);
		});
	});
}

function trainerName(body: Record<string, unknown>) {
	const gamertag = typeof body.gamertag === 'string' ? body.gamertag.trim() : '';
	if (!/^[a-zA-Z0-9][a-zA-Z0-9 _-]{2,19}$/.test(gamertag)) throw new PortalError(400, 'gamertag');
	return { gamertag, id: gamertag.toLowerCase().replace(/[^a-z0-9]/g, '') };
}

function credentials(body: Record<string, unknown>) {
	const name = trainerName(body);
	const password = typeof body.password === 'string' ? body.password : '';
	if (password.length < 12 || password.length > 128) throw new PortalError(400, 'password');
	return { ...name, password };
}

function generateCode(previous?: string) {
	let code;
	do {
		code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
	} while (code === previous);
	return code;
}

function publicAccount(account: Account) {
	return {
		id: account.id, gamertag: account.gamertag, role: account.role, active: !!account.active, created: account.created,
	};
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
	let length = 0;
	const chunks: Buffer[] = [];
	for await (const chunk of req) {
		length += chunk.length;
		if (length > 8192) throw new PortalError(413, 'request');
		chunks.push(Buffer.from(chunk));
	}
	try {
		const body = JSON.parse(Buffer.concat(chunks).toString());
		if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
		return body;
	} catch { throw new PortalError(400, 'request'); }
}

export class TrainerPortal {
	private database?: DatabaseSync;
	private pendingHashes = 0;
	private codeKey?: Buffer;
	private migration?: Promise<void>;
	private filename: string;
	constructor(filename = resolve(process.env.PS_TRAINER_PORTAL_DB || 'config/trainer-portal.db')) {
		this.filename = filename;
	}
	private get db() {
		if (!this.database) {
			mkdirSync(dirname(this.filename), { recursive: true });
			this.database = new DatabaseSync(this.filename);
			this.database.exec(`
				PRAGMA busy_timeout = 5000;
				PRAGMA journal_mode = WAL;
				CREATE TABLE IF NOT EXISTS accounts (
					id TEXT PRIMARY KEY, gamertag TEXT NOT NULL, password TEXT NOT NULL,
					role TEXT NOT NULL CHECK(role IN ('trainer','admin')), active INTEGER NOT NULL DEFAULT 1,
					created INTEGER NOT NULL
				);
				CREATE TABLE IF NOT EXISTS sessions (
					token TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL
				);
				CREATE INDEX IF NOT EXISTS session_account ON sessions(account);
				CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
			`);
			this.transaction(() => {
				if (!this.db.prepare('PRAGMA table_info(accounts)').all().some(column => column.name === 'access_code')) {
					this.db.exec('ALTER TABLE accounts ADD COLUMN access_code TEXT');
				}
			});
		}
		return this.database;
	}
	close() {
		this.database?.close();
		this.database = undefined;
		this.migration = undefined;
		this.codeKey = undefined;
	}
	private getCodeKey() {
		if (this.codeKey) return this.codeKey;
		const filename = `${this.filename}.key`;
		try {
			this.codeKey = readFileSync(filename);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
			if (this.db.prepare('SELECT id FROM accounts WHERE access_code IS NOT NULL LIMIT 1').get()) {
				throw new Error('Trainer code encryption key is missing. Restore the database key from backup.');
			}
			try {
				writeFileSync(filename, randomBytes(32), { flag: 'wx', mode: 0o600 });
			} catch (writeError) {
				if ((writeError as NodeJS.ErrnoException).code !== 'EEXIST') throw writeError;
			}
			this.codeKey = readFileSync(filename);
		}
		if (this.codeKey.length !== 32) { this.codeKey = undefined; throw new Error('Invalid trainer code encryption key.'); }
		return this.codeKey;
	}
	private encryptCode(id: string, code: string) {
		const iv = randomBytes(12);
		const cipher = createCipheriv('aes-256-gcm', this.getCodeKey(), iv);
		cipher.setAAD(Buffer.from(id));
		const encrypted = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
		return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
	}
	private decryptCode(account: Account): string | null {
		if (!account.access_code) return null;
		const encrypted = Buffer.from(account.access_code, 'base64');
		const decipher = createDecipheriv('aes-256-gcm', this.getCodeKey(), encrypted.subarray(0, 12));
		decipher.setAAD(Buffer.from(account.id));
		decipher.setAuthTag(encrypted.subarray(12, 28));
		return Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString('utf8');
	}
	/** Convert legacy trainer passwords once, preserving administrator passwords and accounts. */
	private async migrateTrainerCodes() {
		const accounts = this.db.prepare("SELECT * FROM accounts WHERE role='trainer' AND access_code IS NULL")
			.all() as Account[];
		for (const account of accounts) {
			const code = generateCode();
			const hashed = await hashPassword(code);
			this.transaction(() => {
				const changed = this.db.prepare(`UPDATE accounts SET password=?, access_code=?
					WHERE id=? AND role='trainer' AND access_code IS NULL`)
					.run(hashed, this.encryptCode(account.id, code), account.id);
				if (changed.changes) this.db.prepare('DELETE FROM sessions WHERE account=?').run(account.id);
			});
		}
	}
	private transaction<T>(callback: () => T): T {
		this.db.exec('BEGIN IMMEDIATE');
		try {
			const result = callback();
			this.db.exec('COMMIT');
			return result;
		} catch (error) {
			this.db.exec('ROLLBACK');
			throw error;
		}
	}
	/** Only callable by the local operator CLI, never exposed as an HTTP route. */
	async provisionAdmin(gamertag: string, password: string) {
		const values = credentials({ gamertag, password });
		const hashed = await hashPassword(values.password);
		this.transaction(() => {
			this.db.prepare(`INSERT INTO accounts (id, gamertag, password, role, active, created) VALUES (?, ?, ?, 'admin', 1, ?)
				ON CONFLICT(id) DO UPDATE SET gamertag=excluded.gamertag, password=excluded.password,
				role='admin', active=1, access_code=NULL`)
				.run(values.id, values.gamertag, hashed, Date.now());
			this.db.prepare('DELETE FROM sessions WHERE account=?').run(values.id);
		});
	}
	private session(req: IncomingMessage): Account | undefined {
		const token = req.headers.cookie?.split(';').map(cookie => cookie.trim())
			.find(cookie => cookie.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
		if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
		return this.db.prepare(`SELECT accounts.* FROM sessions JOIN accounts ON accounts.id=sessions.account
			WHERE token=? AND expires>? AND active=1`)
			.get(createHash('sha256').update(token).digest('hex'), Date.now()) as Account | undefined;
	}
	private throttle(key: string, limit: number) {
		const now = Date.now();
		this.db.prepare('DELETE FROM attempts WHERE expires<=?').run(now);
		const entry = this.db.prepare(`INSERT INTO attempts VALUES (?, 1, ?)
			ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count`).get(key, now + 15 * 60 * 1000) as { count: number };
		if (entry.count > limit) throw new PortalError(429, 'rate');
	}
	private cookie(res: ServerResponse, token: string, secure: boolean) {
		res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/api/trainer-portal; Max-Age=${token ? SESSION_MS / 1000 : 0}${secure ? '; Secure' : ''}`);
	}
	handle(req: IncomingMessage, res: ServerResponse, secure = false, ip = req.socket.remoteAddress || ''): boolean {
		if (!req.url?.startsWith(PREFIX)) return false;
		res.setHeader('Content-Type', 'application/json; charset=utf-8');
		res.setHeader('Cache-Control', 'no-store');
		res.setHeader('X-Content-Type-Options', 'nosniff');
		void this.respond(req, res, secure, ip).then(result => {
			res.end(JSON.stringify(result));
		}).catch(error => {
			res.statusCode = error instanceof PortalError ? error.status : 500;
			if (res.statusCode === 429) res.setHeader('Retry-After', '900');
			res.end(JSON.stringify({ error: error instanceof PortalError ? error.code : 'server' }));
		});
		return true;
	}
	private async respond(req: IncomingMessage, res: ServerResponse, secure: boolean, ip: string) {
		const url = new URL(req.url!, 'http://localhost');
		const route = url.pathname.slice(PREFIX.length);
		await (this.migration ||= this.migrateTrainerCodes().catch(error => {
			this.migration = undefined;
			throw error;
		}));
		if (req.method === 'GET' && route === 'session') {
			const account = this.session(req);
			return { account: account ? publicAccount(account) : null };
		}
		if (req.method === 'GET' && route === 'accounts') {
			if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
			return { accounts: (this.db.prepare('SELECT * FROM accounts ORDER BY created DESC, id').all() as Account[])
				.map(account => ({ ...publicAccount(account), accessCode: this.decryptCode(account) })) };
		}
		if (!['POST', 'PATCH'].includes(req.method || '')) throw new PortalError(405, 'request');
		// A custom header plus JSON rejects cross-origin HTML form submissions. Origin is checked when supplied.
		if (req.headers['x-portal-request'] !== '1' || req.headers['content-type'] !== 'application/json') {
			throw new PortalError(403, 'forbidden');
		}
		if (req.headers.origin && req.headers.origin !== `${secure ? 'https' : 'http'}://${req.headers.host || ''}`) {
			throw new PortalError(403, 'forbidden');
		}
		if (route === 'logout' && req.method === 'POST') {
			const token = req.headers.cookie?.split(';').map(cookie => cookie.trim())
				.find(cookie => cookie.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
			this.db.prepare('DELETE FROM sessions WHERE token=?').run(createHash('sha256').update(token).digest('hex'));
			this.cookie(res, '', secure);
			return { ok: true };
		}
		if (route !== 'login' && this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
		if (route === 'login') this.throttle(`ip:${ip}`, 40);
		const body = await readBody(req);
		if (route === 'login' && req.method === 'POST') {
			const gamertag = typeof body.gamertag === 'string' ? body.gamertag.slice(0, 128) : '';
			const password = typeof body.password === 'string' ? body.password : '';
			if (password.length > 128) throw new PortalError(401, 'login');
			const id = gamertag.toLowerCase().replace(/[^a-z0-9]/g, '');
			this.throttle(`account:${id}`, 15);
			if (this.pendingHashes >= 4) throw new PortalError(429, 'rate');
			const account = this.db.prepare('SELECT * FROM accounts WHERE id=?').get(id) as Account | undefined;
			const stored = account?.password || `${'0'.repeat(32)}:${'0'.repeat(128)}`;
			this.pendingHashes++;
			let hashed;
			try {
				hashed = await hashPassword(account?.access_code ? password.trim().toUpperCase() : password, stored.split(':')[0]);
			} finally { this.pendingHashes--; }
			if (!timingSafeEqual(Buffer.from(hashed), Buffer.from(stored)) ||
				!account?.active || (body.admin && account.role !== 'admin')) {
				throw new PortalError(401, 'login');
			}
			const token = randomBytes(32).toString('hex');
			this.transaction(() => {
				this.db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
				const inserted = this.db.prepare(`INSERT INTO sessions SELECT ?, id, ? FROM accounts
					WHERE id=? AND password=? AND role=? AND active=1`)
					.run(createHash('sha256').update(token).digest('hex'), Date.now() + SESSION_MS, id, stored, account.role);
				if (!inserted.changes) throw new PortalError(401, 'login');
				this.db.prepare('DELETE FROM attempts WHERE key=?').run(`account:${id}`);
			});
			this.cookie(res, token, secure);
			return { account: publicAccount(account) };
		}
		if (route === 'accounts' && req.method === 'POST') {
			const values = trainerName(body);
			const accessCode = generateCode();
			const hashed = await hashPassword(accessCode);
			// Recheck authorization after hashing, in the same transaction as the write.
			this.transaction(() => {
				if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
				if (this.db.prepare('SELECT id FROM accounts WHERE id=?').get(values.id)) throw new PortalError(409, 'duplicate');
				this.db.prepare("INSERT INTO accounts (id, gamertag, password, role, active, created, access_code) VALUES (?, ?, ?, 'trainer', 1, ?, ?)")
					.run(values.id, values.gamertag, hashed, Date.now(), this.encryptCode(values.id, accessCode));
			});
			res.statusCode = 201;
			return { ok: true, accessCode };
		}
		if (route.startsWith('accounts/') && req.method === 'PATCH') {
			const id = route.slice('accounts/'.length);
			const promote = body.role === 'admin';
			if (body.password !== undefined || (body.role !== undefined && !promote) ||
				(promote && (body.active !== undefined || body.regenerateCode !== undefined)) ||
				(!promote && body.regenerateCode !== true && typeof body.active !== 'boolean')) {
				throw new PortalError(400, 'request');
			}
			const account = this.db.prepare("SELECT * FROM accounts WHERE id=? AND role='trainer'").get(id) as Account | undefined;
			if (!account) throw new PortalError(404, 'missing');
			const accessCode = body.regenerateCode === true ? generateCode(this.decryptCode(account) || undefined) : null;
			const hashed = accessCode ? await hashPassword(accessCode) : null;
			this.transaction(() => {
				if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
				const currentAccount = this.db.prepare("SELECT * FROM accounts WHERE id=? AND role='trainer'").get(id);
				if (!currentAccount) throw new PortalError(404, 'missing');
				if (promote) {
					if (!currentAccount.active) throw new PortalError(409, 'inactive');
					this.db.prepare("UPDATE accounts SET role='admin' WHERE id=?").run(id);
				}
				if (hashed && accessCode) this.db.prepare('UPDATE accounts SET password=?, access_code=? WHERE id=?')
					.run(hashed, this.encryptCode(id, accessCode), id);
				if (typeof body.active === 'boolean') {
					this.db.prepare('UPDATE accounts SET active=? WHERE id=?').run(body.active ? 1 : 0, id);
				}
				this.db.prepare('DELETE FROM sessions WHERE account=?').run(id);
			});
			return { ok: true, accessCode };
		}
		throw new PortalError(404, 'request');
	}
}

export const trainerPortal = new TrainerPortal();
