import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { getTrainerPokedex, getPokedexMoves } from './pokedex.mjs';
import { databasePath } from './paths.mjs';
import { PortalError } from './errors.mjs';
import { PokemonCollection, STARTERS } from './collection.mjs';
import { TrainerArtwork, readArtwork } from './trainer-artwork.mjs';
import { Npcs } from './npcs.mjs';
import { Chapters } from './chapters.mjs';
import { Missions } from './missions.mjs';
import { Battles } from './battles.mjs';
import { MusicSettings } from './music.mjs';
import { AdventureReset } from './adventure-reset.mjs';
import { TrainerGifts } from './trainer-gifts.mjs';
import { Shop } from './shop.mjs';
import { PokemonCenter } from './pokemon-center.mjs';
const PREFIX = '/api/trainer-portal/';
const COOKIE = 'trainer_session';
const SESSION_MS = 8 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function hashPassword(password, salt = randomBytes(16).toString('hex')) {
    return new Promise((resolveHash, reject)=>{
        scrypt(password, salt, 64, (error, key)=>{
            if (error) return reject(error);
            resolveHash(`${salt}:${key.toString('hex')}`);
        });
    });
}
function trainerName(body) {
    const gamertag = typeof body.gamertag === 'string' ? body.gamertag.trim() : '';
    if (!/^[a-zA-Z0-9][a-zA-Z0-9 _-]{2,19}$/.test(gamertag)) throw new PortalError(400, 'gamertag');
    return {
        gamertag,
        id: gamertag.toLowerCase().replace(/[^a-z0-9]/g, '')
    };
}
function credentials(body) {
    const name = trainerName(body);
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 12 || password.length > 128) throw new PortalError(400, 'password');
    return {
        ...name,
        password
    };
}
function generateCode(previous) {
    let code;
    do {
        code = Array.from({
            length: 6
        }, ()=>CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    }while (code === previous)
    return code;
}
function publicAccount(account) {
    return {
        id: account.id,
        gamertag: account.gamertag,
        role: account.role,
        active: !!account.active,
        created: account.created
    };
}
async function readBody(req) {
    let length = 0;
    const chunks = [];
    for await (const chunk of req){
        length += chunk.length;
        if (length > 8192) throw new PortalError(413, 'request');
        chunks.push(Buffer.from(chunk));
    }
    try {
        const body = JSON.parse(Buffer.concat(chunks).toString());
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
        return body;
    } catch  {
        throw new PortalError(400, 'request');
    }
}
export class TrainerPortal {
    database;
    pendingHashes = 0;
    codeKey;
    migration;
    pokedex;
    pokemonCollection;
    filename;
    constructor(filename = databasePath){
        this.filename = filename;
    }
    get db() {
        if (!this.database) {
            mkdirSync(dirname(this.filename), {
                recursive: true
            });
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
            this.transaction(()=>{
                if (!this.db.prepare('PRAGMA table_info(accounts)').all().some((column)=>column.name === 'access_code')) {
                    this.db.exec('ALTER TABLE accounts ADD COLUMN access_code TEXT');
                }
            });
            this.pokemonCollection = new PokemonCollection(this.database);
            this.artwork = new TrainerArtwork(this.database);
            this.npcs = new Npcs(this.database);
            this.chapters = new Chapters(this.database, this.pokemonCollection, this.npcs, this.artwork);
            this.missions = new Missions(this.database, this.pokemonCollection, this.chapters, this.npcs);
            this.pokemonCollection.services = () => this.chapters.services();
            this.music = new MusicSettings(this.database, this.pokemonCollection);
            this.missions.music = this.music;
            this.missions.inventory.music = this.music;
            this.chapters.music = this.music;
            this.battles = new Battles(this.database, this.pokemonCollection, this.missions, this.npcs, this.artwork, this.music);
            this.missions.inventory.isBattling = owner => this.missions.active(owner) || this.battles.active(owner);
            this.pokemonCollection.assertNotBattling = owner => {
                if (this.missions.inventory.isBattling(owner)) throw new PortalError(409, 'battle-active');
            };
            this.shop = new Shop(this.database, this.missions.inventory, this.npcs, this.chapters);
            this.pokemonCenter = new PokemonCenter(this.database, this.missions.inventory, this.chapters, this.npcs);
            this.trainerGifts = new TrainerGifts(this.database, this.pokemonCollection, this.missions);
            this.adventureReset = new AdventureReset(this.database, this.pokemonCollection);
        }
        return this.database;
    }
    close() {
        this.chapters?.closeFeeds();
        this.database?.close();
        this.database = undefined;
        this.migration = undefined;
        this.codeKey = undefined;
        this.pokemonCollection = undefined;
        this.artwork = undefined;
        this.npcs = undefined;
        this.chapters = undefined;
        this.missions = undefined;
        this.battles = undefined;
        this.music = undefined;
        this.shop = undefined;
        this.pokemonCenter = undefined;
        this.trainerGifts = undefined;
        this.adventureReset = undefined;
    }
    getCodeKey() {
        if (this.codeKey) return this.codeKey;
        const filename = `${this.filename}.key`;
        try {
            this.codeKey = readFileSync(filename);
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            if (this.db.prepare('SELECT id FROM accounts WHERE access_code IS NOT NULL LIMIT 1').get()) {
                throw new Error('Trainer code encryption key is missing. Restore the database key from backup.');
            }
            try {
                writeFileSync(filename, randomBytes(32), {
                    flag: 'wx',
                    mode: 0o600
                });
            } catch (writeError) {
                if (writeError.code !== 'EEXIST') throw writeError;
            }
            this.codeKey = readFileSync(filename);
        }
        if (this.codeKey.length !== 32) {
            this.codeKey = undefined;
            throw new Error('Invalid trainer code encryption key.');
        }
        return this.codeKey;
    }
    encryptCode(id, code) {
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', this.getCodeKey(), iv);
        cipher.setAAD(Buffer.from(id));
        const encrypted = Buffer.concat([
            cipher.update(code, 'utf8'),
            cipher.final()
        ]);
        return Buffer.concat([
            iv,
            cipher.getAuthTag(),
            encrypted
        ]).toString('base64');
    }
    decryptCode(account) {
        if (!account.access_code) return null;
        const encrypted = Buffer.from(account.access_code, 'base64');
        const decipher = createDecipheriv('aes-256-gcm', this.getCodeKey(), encrypted.subarray(0, 12));
        decipher.setAAD(Buffer.from(account.id));
        decipher.setAuthTag(encrypted.subarray(12, 28));
        return Buffer.concat([
            decipher.update(encrypted.subarray(28)),
            decipher.final()
        ]).toString('utf8');
    }
    async migrateTrainerCodes() {
        const accounts = this.db.prepare("SELECT * FROM accounts WHERE role='trainer' AND access_code IS NULL").all();
        for (const account of accounts){
            const code = generateCode();
            const hashed = await hashPassword(code);
            this.transaction(()=>{
                const changed = this.db.prepare(`UPDATE accounts SET password=?, access_code=?
					WHERE id=? AND role='trainer' AND access_code IS NULL`).run(hashed, this.encryptCode(account.id, code), account.id);
                if (changed.changes) this.db.prepare('DELETE FROM sessions WHERE account=?').run(account.id);
            });
        }
    }
    transaction(callback) {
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
    async provisionAdmin(gamertag, password) {
        const values = credentials({
            gamertag,
            password
        });
        const hashed = await hashPassword(values.password);
        this.transaction(()=>{
            this.db.prepare(`INSERT INTO accounts (id, gamertag, password, role, active, created) VALUES (?, ?, ?, 'admin', 1, ?)
				ON CONFLICT(id) DO UPDATE SET gamertag=excluded.gamertag, password=excluded.password,
				role='admin', active=1, access_code=NULL`).run(values.id, values.gamertag, hashed, Date.now());
            this.db.prepare('DELETE FROM sessions WHERE account=?').run(values.id);
        });
    }
    session(req) {
        const token = req.headers.cookie?.split(';').map((cookie)=>cookie.trim()).find((cookie)=>cookie.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
        if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
        return this.db.prepare(`SELECT accounts.* FROM sessions JOIN accounts ON accounts.id=sessions.account
			WHERE token=? AND expires>? AND active=1`).get(createHash('sha256').update(token).digest('hex'), Date.now());
    }
    throttle(key, limit) {
        const now = Date.now();
        this.db.prepare('DELETE FROM attempts WHERE expires<=?').run(now);
        const entry = this.db.prepare(`INSERT INTO attempts VALUES (?, 1, ?)
			ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count`).get(key, now + 15 * 60 * 1000);
        if (entry.count > limit) throw new PortalError(429, 'rate');
    }
    cookie(res, token, secure) {
        res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/api/trainer-portal; Max-Age=${token ? SESSION_MS / 1000 : 0}${secure ? '; Secure' : ''}`);
    }
    publicAccount(account) {
        return { ...publicAccount(account), artwork: this.artwork.metadata(account.id) };
    }
    trainerOverview(actor, owner) {
        if (this.pokemonCollection.requireOwner(actor).role !== 'admin') throw new PortalError(403, 'forbidden');
        const account = this.db.prepare('SELECT * FROM accounts WHERE id=?').get(owner);
        if (!account) throw new PortalError(404, 'trainer-missing');
        return { account: this.publicAccount(account), collection: this.pokemonCollection.snapshot(owner),
            bag: this.missions.inventory.snapshot(owner), battling: !!this.missions.inventory.isBattling(owner) };
    }
    handle(req, res, secure = false, ip = req.socket.remoteAddress || '') {
        if (!req.url?.startsWith(PREFIX)) return false;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        void this.respond(req, res, secure, ip).then((result)=>{
            // Send confirmed starter choices to the chapter screen in the same
            // request as the trainer's reveal. Failed writes never publish.
            if (!['GET', 'HEAD'].includes(req.method)) this.chapters?.notify();
            if (!res.writableEnded) res.end(JSON.stringify(result));
        }).catch((error)=>{
            req.resume();
            if (res.destroyed || res.writableEnded) return;
            res.statusCode = error instanceof PortalError ? error.status : 500;
            if (res.statusCode === 429) res.setHeader('Retry-After', '900');
            res.end(JSON.stringify({
                error: error instanceof PortalError ? error.code : 'server'
            }));
        });
        return true;
    }
    async respond(req, res, secure, ip) {
        const url = new URL(req.url, 'http://localhost');
        const route = url.pathname.slice(PREFIX.length);
        await (this.migration ||= this.migrateTrainerCodes().catch((error)=>{
            this.migration = undefined;
            throw error;
        }));
        res.setHeader('X-Pokebros-Adventure-Version', String(this.adventureReset.version()));
        const battleArtworkRoute = /^battles\/artwork\/(bro|npc)\/([a-z0-9-]{1,40})\/(front|avatar)$/.exec(route);
        if (battleArtworkRoute && ['GET','HEAD'].includes(req.method)) {
            if (!this.session(req)) throw new PortalError(403,'forbidden');
            const [,kind,id,slot] = battleArtworkRoute;
            if (kind === 'bro' && !this.db.prepare('SELECT 1 FROM accounts WHERE id=? AND active=1').get(id)) throw new PortalError(404,'artwork-missing');
            const artwork = kind === 'bro' ? this.artwork.get(id,slot) : this.npcs.artwork(id,slot);
            if (!artwork) throw new PortalError(404,'artwork-missing');
            res.setHeader('Content-Type','image/png');
            res.setHeader('Content-Length',artwork.image.length);
            res.end(req.method === 'HEAD' ? undefined : artwork.image);
            return;
        }
        const npcArtworkRoute = route.match(/^npcs\/([a-z0-9-]{1,40})\/artwork\/(front|back|avatar)$/);
        if (npcArtworkRoute) {
            const [, id, slot] = npcArtworkRoute;
            const viewer = this.session(req);
            const readable = ['rival', 'shopkeeper'].includes(id) || id === 'nurse' && this.chapters.services().center;
            if (!viewer || viewer.role !== 'admin' && !(readable && ['GET', 'HEAD'].includes(req.method))) throw new PortalError(403, 'forbidden');
            if (['GET', 'HEAD'].includes(req.method)) {
                const artwork = this.npcs.artwork(id, slot);
                if (!artwork) throw new PortalError(404, 'artwork-missing');
                res.setHeader('Content-Type', 'image/png');
                res.setHeader('Content-Length', artwork.image.length);
                res.setHeader('Content-Disposition', `inline; filename="${id}-${slot}.png"`);
                res.end(req.method === 'HEAD' ? undefined : artwork.image);
                return;
            }
            if (req.headers['x-portal-request'] !== '1' ||
                req.headers.origin && req.headers.origin !== `${secure ? 'https' : 'http'}://${req.headers.host || ''}`) throw new PortalError(403, 'forbidden');
            if (req.method === 'DELETE') {
                req.resume();
                return { artwork: this.npcs.removeArtwork(id, slot) };
            }
            if (req.method !== 'PUT') throw new PortalError(405, 'request');
            this.npcs.get(id);
            if (req.headers['content-type'] !== 'image/png') throw new PortalError(415, 'artwork-invalid');
            const image = await readArtwork(req);
            if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
            return { artwork: this.npcs.putArtwork(id, slot, image) };
        }
        const artworkRoute = route.match(/^accounts\/([a-z0-9]{1,20})\/artwork\/(front|back|avatar)$/);
        if (artworkRoute) {
            const [, id, slot] = artworkRoute;
            const viewer = this.session(req);
            if (!viewer || viewer.role !== 'admin' && viewer.id !== id) throw new PortalError(403, 'forbidden');
            if (['GET', 'HEAD'].includes(req.method)) {
                const artwork = this.artwork.get(id, slot);
                if (!artwork) throw new PortalError(404, 'artwork-missing');
                res.setHeader('Content-Type', 'image/png');
                res.setHeader('Content-Length', artwork.image.length);
                res.setHeader('Content-Disposition', `inline; filename="${id}-${slot}.png"`);
                res.end(req.method === 'HEAD' ? undefined : artwork.image);
                return;
            }
            if (viewer.role !== 'admin' || req.headers['x-portal-request'] !== '1' ||
                req.headers.origin && req.headers.origin !== `${secure ? 'https' : 'http'}://${req.headers.host || ''}`) throw new PortalError(403, 'forbidden');
            if (!['PUT', 'DELETE'].includes(req.method)) throw new PortalError(405, 'request');
            if (!this.db.prepare('SELECT id FROM accounts WHERE id=?').get(id)) throw new PortalError(404, 'artwork-missing');
            if (req.method === 'DELETE') {
                req.resume();
                return { artwork: this.artwork.remove(id, slot) };
            }
            if (req.headers['content-type'] !== 'image/png') throw new PortalError(415, 'artwork-invalid');
            const image = await readArtwork(req);
            if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
            return { artwork: this.artwork.put(id, slot, image) };
        }
        if (req.method === 'GET' && route === 'session') {
            const account = this.session(req);
            return {
                account: account ? this.publicAccount(account) : null
            };
        }
        if (req.method === 'GET' && route === 'accounts') {
            if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
            return {
                accounts: this.db.prepare('SELECT * FROM accounts ORDER BY created DESC, id').all().map((account)=>({
                        ...this.publicAccount(account),
                        accessCode: this.decryptCode(account)
                    }))
            };
        }
        const overview = /^accounts\/([a-z0-9]{1,20})\/overview$/.exec(route);
        if (req.method === 'GET' && overview) {
            const account = this.session(req);
            if (account?.role !== 'admin') throw new PortalError(403, 'forbidden');
            return { ...this.trainerOverview(account.id, overview[1]), version: this.adventureReset.version() };
        }
        const gifts = /^accounts\/([a-z0-9]{1,20})\/gifts$/.exec(route);
        if (req.method === 'GET' && gifts) {
            const account = this.session(req);
            if (account?.role !== 'admin') throw new PortalError(403, 'forbidden');
            return { ...this.trainerGifts.overview(account.id, gifts[1]), version: this.adventureReset.version() };
        }
        if (req.method === 'GET' && route === 'npcs') {
            if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
            return { npcs: this.npcs.list() };
        }
        if (req.method === 'GET' && ['chapters', 'chapters/cast', 'chapters/progress'].includes(route)) {
            const account = this.session(req);
            if (account?.role !== 'admin') throw new PortalError(403, 'forbidden');
            const data = route === 'chapters' ? this.chapters.overview(account.id) : route === 'chapters/progress' ? this.chapters.status(account.id) : {
                cast: this.chapters.cast(), remainingStarters: this.chapters.remainingStarters().length,
            };
            return { ...data, version: this.adventureReset.version() };
        }
        if (req.method === 'GET' && route === 'chapters/events') {
            if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
            res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store, no-transform');
            res.setHeader('X-Accel-Buffering', 'no');
            res.flushHeaders();
            return new Promise(resolve => {
                let previous = '';
                const send = () => {
                    try {
                        if (res.destroyed || res.writableEnded) return;
                        // Recheck on every event and heartbeat: sign-out, disabled
                        // accounts and revoked admin access close the live feed.
                        if (this.session(req)?.role !== 'admin') { res.write('event: denied\ndata: {}\n\n'); res.end(); return; }
                        const payload = JSON.stringify({ cast: this.chapters.cast(), remainingStarters: this.chapters.remainingStarters().length, version: this.adventureReset.version() });
                        if (payload !== previous) { res.write(`event: cast\ndata: ${payload}\n\n`); previous = payload; }
                        else res.write(': connected\n\n');
                    } catch { res.end(); }
                };
                const listeners = this.chapters.listeners;
                send.close = () => res.end();
                const heartbeat = setInterval(send, 10000);
                heartbeat.unref(); listeners.add(send);
                res.once('close', () => { clearInterval(heartbeat); listeners.delete(send); resolve(); });
                send();
            });
        }
        if (req.method === 'GET' && ['adventure', 'adventure/version'].includes(route)) {
            const account = this.session(req);
            if (!account) throw new PortalError(403, 'forbidden');
            return route === 'adventure' ? this.adventureReset.overview(account.id) : { version: this.adventureReset.version(), services: this.chapters.services() };
        }
        if (req.method === 'GET' && route === 'music') {
            const account = this.session(req);
            if (account?.role !== 'admin') throw new PortalError(403, 'forbidden');
            return this.music.overview(account.id);
        }
        if (req.method === 'GET' && route === 'battles') {
            const account = this.session(req);
            if (!account) throw new PortalError(403, 'forbidden');
            return this.battles.overview(account.id);
        }
        if (req.method === 'GET' && ['bag', 'missions'].includes(route)) {
            const account = this.session(req);
            if (!account) throw new PortalError(403, 'forbidden');
            return route === 'bag' ? this.missions.bag(account.id) : this.missions.overview(account.id);
        }
        if (req.method === 'GET' && route === 'shop') {
            const account = this.session(req);
            if (!account) throw new PortalError(403, 'forbidden');
            return this.shop.overview(account.id);
        }
        if (req.method === 'GET' && route === 'center') {
            const account = this.session(req);
            if (!account) throw new PortalError(403, 'forbidden');
            return this.pokemonCenter.overview(account.id);
        }
        if (req.method === 'GET' && route === 'pokemon') {
            if (!this.session(req)) throw new PortalError(403, 'forbidden');
            return {
                pokemon: this.pokedex ||= getTrainerPokedex(), moves: getPokedexMoves(), starters: STARTERS
            };
        }
        if (req.method === 'GET' && route === 'collection') {
            const account = this.session(req);
            if (!account) throw new PortalError(403, 'forbidden');
            return this.pokemonCollection.get(account.id);
        }
        const training = /^collection\/([a-z0-9-]+)\/training$/.exec(route);
        const care = /^collection\/([a-z0-9-]+)\/items$/.exec(route);
        if (req.method === 'GET' && care) {
            const account = this.session(req);
            if (!account) throw new PortalError(403, 'forbidden');
            return this.missions.inventory.care(account.id, care[1]);
        }
        if (req.method === 'GET' && training) {
            const account = this.session(req);
            if (!account) throw new PortalError(403, 'forbidden');
            return this.pokemonCollection.trainingOptions(account.id, training[1]);
        }
        if (![
            'POST',
            'PATCH'
        ].includes(req.method || '')) throw new PortalError(405, 'request');
        if (req.headers['x-portal-request'] !== '1' || req.headers['content-type'] !== 'application/json') {
            throw new PortalError(403, 'forbidden');
        }
        if (req.headers.origin && req.headers.origin !== `${secure ? 'https' : 'http'}://${req.headers.host || ''}`) {
            throw new PortalError(403, 'forbidden');
        }
        if (route === 'logout' && req.method === 'POST') {
            const token = req.headers.cookie?.split(';').map((cookie)=>cookie.trim()).find((cookie)=>cookie.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
            this.db.prepare('DELETE FROM sessions WHERE token=?').run(createHash('sha256').update(token).digest('hex'));
            this.cookie(res, '', secure);
            return {
                ok: true
            };
        }
        const trainerRoute = route === 'starter' || route === 'gift' || route === 'shop' || route === 'center' || route.startsWith('collection/') || route.startsWith('missions/') || route.startsWith('battles/');
        if (trainerRoute ? !this.session(req) : route !== 'login' && this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
        if (route === 'login') this.throttle(`ip:${ip}`, 40);
        const body = await readBody(req);
        res.setHeader('X-Pokebros-Adventure-Version', String(this.adventureReset.version()));
        if (trainerRoute || gifts || route === 'chapters/rival-starter' || route === 'chapters/complete') {
            // Reject pre-reset tabs and delayed offline scans, even if still signed in.
            const version = this.adventureReset.version();
            const supplied = req.headers['x-pokebros-adventure-version'];
            if ((version !== 0 || supplied !== undefined) && supplied !== String(version)) {
                res.setHeader('X-Pokebros-Adventure-Version', String(version));
                throw new PortalError(409, 'adventure-reset');
            }
        }
        if (gifts && req.method === 'POST') {
            const account = this.session(req);
            if (account?.role !== 'admin' || body.expectedAccount !== account.id) throw new PortalError(403, 'forbidden');
            if (body.version !== this.adventureReset.version()) throw new PortalError(409, 'adventure-reset');
            return { ...this.trainerGifts.give(account.id, gifts[1], body), version: this.adventureReset.version() };
        }
        if (route === 'adventure/reset' && req.method === 'POST') {
            const account = this.session(req);
            if (account?.role !== 'admin' || body.expectedAccount !== account.id) throw new PortalError(403, 'forbidden');
            const result = this.adventureReset.reset(account.id, body);
            res.setHeader('X-Pokebros-Adventure-Version', String(result.version));
            return result;
        }
        if (req.method === 'PATCH' && route === 'music') {
            const account = this.session(req);
            if (account?.role !== 'admin' || body.expectedAccount !== account.id) throw new PortalError(403, 'forbidden');
            return this.music.update(account.id, body);
        }
        if (req.method === 'POST' && ['battles/start','battles/turn','battles/challenge'].includes(route)) {
            const account = this.session(req);
            if (!account || body.expectedAccount !== account.id) throw new PortalError(403, 'forbidden');
            return this.battles[route.slice(8)](account.id, body);
        }
        if (req.method === 'POST' && ['missions/rival/start', 'missions/rival/turn'].includes(route)) {
            const account = this.session(req);
            if (!account || body.expectedAccount !== account.id) throw new PortalError(403, 'forbidden');
            return route.endsWith('/start') ? this.missions.start(account.id, body) : this.missions.turn(account.id, body);
        }
        if (care && req.method === 'POST') {
            const account = this.session(req);
            if (!account || body.expectedAccount !== account.id) throw new PortalError(403, 'forbidden');
            return this.missions.inventory.use(account.id, care[1], body);
        }
        if (route === 'shop' && req.method === 'POST') {
            const account = this.session(req);
            if (!account || body.expectedAccount !== account.id) throw new PortalError(403, 'forbidden');
            return this.shop.trade(account.id, body);
        }
        if (route === 'center' && req.method === 'POST') {
            const account = this.session(req);
            if (!account || body.expectedAccount !== account.id) throw new PortalError(403, 'forbidden');
            return this.pokemonCenter.heal(account.id, body);
        }
        if (route === 'chapters/complete' && req.method === 'POST') {
            const account = this.session(req);
            if (account?.role !== 'admin') throw new PortalError(403, 'forbidden');
            if (!body || Object.keys(body).some(key => !['chapter', 'version'].includes(key))) throw new PortalError(400, 'request');
            if (body.version !== this.adventureReset.version()) throw new PortalError(409, 'adventure-reset');
            return { ...this.chapters.complete(account.id, { chapter: body.chapter }), version: this.adventureReset.version() };
        }
        if (route === 'chapters/rival-starter' && req.method === 'POST') {
            const account = this.session(req);
            if (account?.role !== 'admin') throw new PortalError(403, 'forbidden');
            this.chapters.requireUnlocked(account.id, 2);
            return this.chapters.chooseRivalStarter(account.id, body);
        }
        if (/^npcs\/[a-z0-9-]{1,40}$/.test(route) && req.method === 'PATCH') {
            if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
            return { npc: this.npcs.rename(route.slice('npcs/'.length), body) };
        }
        if ((['starter', 'gift'].includes(route) && req.method === 'POST') || (route.startsWith('collection/') && req.method === 'PATCH')) {
            const account = this.session(req);
            if (!account) throw new PortalError(403, 'forbidden');
            if (body.expectedAccount !== undefined && body.expectedAccount !== account.id) throw new PortalError(403, 'forbidden');
            if (training && req.method === 'PATCH') return this.pokemonCollection.updateDetails(account.id, training[1], body);
            return route === 'starter' ? this.pokemonCollection.claim(account.id, body.code) :
                route === 'gift' ? this.pokemonCollection.claimGift(account.id, body.code) :
                this.pokemonCollection.move(account.id, route.slice('collection/'.length), body.location);
        }
        if (['starter-codes', 'gift-codes', 'gift-previews'].includes(route) && req.method === 'POST') {
            const account = this.session(req);
            if (account?.role !== 'admin') throw new PortalError(403, 'forbidden');
            res.statusCode = 201;
            return { codes: route === 'gift-previews' ? this.pokemonCollection.prepareGiftCodes(account.id, body) : route === 'gift-codes' ? this.pokemonCollection.createGiftCodes(account.id, body) : this.pokemonCollection.createCodes(account.id, body) };
        }
        if (route === 'login' && req.method === 'POST') {
            const gamertag = typeof body.gamertag === 'string' ? body.gamertag.slice(0, 128) : '';
            const password = typeof body.password === 'string' ? body.password : '';
            if (password.length > 128) throw new PortalError(401, 'login');
            const id = gamertag.toLowerCase().replace(/[^a-z0-9]/g, '');
            this.throttle(`account:${id}`, 15);
            if (this.pendingHashes >= 4) throw new PortalError(429, 'rate');
            const account = this.db.prepare('SELECT * FROM accounts WHERE id=?').get(id);
            const stored = account?.password || `${'0'.repeat(32)}:${'0'.repeat(128)}`;
            this.pendingHashes++;
            let hashed;
            try {
                hashed = await hashPassword(account?.access_code ? password.trim().toUpperCase() : password, stored.split(':')[0]);
            } finally{
                this.pendingHashes--;
            }
            if (!timingSafeEqual(Buffer.from(hashed), Buffer.from(stored)) || !account?.active || body.admin && account.role !== 'admin') {
                throw new PortalError(401, 'login');
            }
            const token = randomBytes(32).toString('hex');
            this.transaction(()=>{
                this.db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
                const inserted = this.db.prepare(`INSERT INTO sessions SELECT ?, id, ? FROM accounts
					WHERE id=? AND password=? AND role=? AND active=1`).run(createHash('sha256').update(token).digest('hex'), Date.now() + SESSION_MS, id, stored, account.role);
                if (!inserted.changes) throw new PortalError(401, 'login');
                this.db.prepare('DELETE FROM attempts WHERE key=?').run(`account:${id}`);
            });
            this.cookie(res, token, secure);
            return {
                account: this.publicAccount(account)
            };
        }
        if (route === 'accounts' && req.method === 'POST') {
            const values = trainerName(body);
            const accessCode = generateCode();
            const hashed = await hashPassword(accessCode);
            this.transaction(()=>{
                if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
                if (this.db.prepare('SELECT id FROM accounts WHERE id=?').get(values.id)) throw new PortalError(409, 'duplicate');
                this.db.prepare("INSERT INTO accounts (id, gamertag, password, role, active, created, access_code) VALUES (?, ?, ?, 'trainer', 1, ?, ?)").run(values.id, values.gamertag, hashed, Date.now(), this.encryptCode(values.id, accessCode));
            });
            res.statusCode = 201;
            return {
                ok: true,
                accessCode
            };
        }
        if (route.startsWith('accounts/') && req.method === 'PATCH') {
            const id = route.slice('accounts/'.length);
            const promote = body.role === 'admin';
            if (body.password !== undefined || body.role !== undefined && !promote || promote && (body.active !== undefined || body.regenerateCode !== undefined) || !promote && body.regenerateCode !== true && typeof body.active !== 'boolean') {
                throw new PortalError(400, 'request');
            }
            const account = this.db.prepare("SELECT * FROM accounts WHERE id=? AND role='trainer'").get(id);
            if (!account) throw new PortalError(404, 'missing');
            const accessCode = body.regenerateCode === true ? generateCode(this.decryptCode(account) || undefined) : null;
            const hashed = accessCode ? await hashPassword(accessCode) : null;
            this.transaction(()=>{
                if (this.session(req)?.role !== 'admin') throw new PortalError(403, 'forbidden');
                const currentAccount = this.db.prepare("SELECT * FROM accounts WHERE id=? AND role='trainer'").get(id);
                if (!currentAccount) throw new PortalError(404, 'missing');
                if (promote) {
                    if (!currentAccount.active) throw new PortalError(409, 'inactive');
                    this.db.prepare("UPDATE accounts SET role='admin' WHERE id=?").run(id);
                }
                if (hashed && accessCode) this.db.prepare('UPDATE accounts SET password=?, access_code=? WHERE id=?').run(hashed, this.encryptCode(id, accessCode), id);
                if (typeof body.active === 'boolean') {
                    this.db.prepare('UPDATE accounts SET active=? WHERE id=?').run(body.active ? 1 : 0, id);
                }
                this.db.prepare('DELETE FROM sessions WHERE account=?').run(id);
            });
            return {
                ok: true,
                accessCode
            };
        }
        throw new PortalError(404, 'request');
    }
}
