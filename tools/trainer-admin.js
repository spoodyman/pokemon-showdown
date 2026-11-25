'use strict';

// Local operator bootstrap/recovery. No public registration endpoint or default password.
const {createInterface} = require('node:readline/promises');
const {Writable} = require('node:stream');
const {TrainerPortal} = require('../dist/server/trainer-portal');

async function main() {
	let hidden = false;
	const output = new Writable({write(chunk, encoding, callback) {
		if (!hidden) process.stdout.write(chunk, encoding);
		callback();
	}});
	const prompt = createInterface({input: process.stdin, output, terminal: !!process.stdin.isTTY});
	const portal = new TrainerPortal();
	try {
		const gamertag = await prompt.question('Administrator gamertag (3-20 characters): ');
		process.stdout.write('Password (12-128 characters; hidden): ');
		hidden = true;
		const password = await prompt.question('');
		hidden = false;
		process.stdout.write('\nConfirm password (hidden): ');
		hidden = true;
		const confirmation = await prompt.question('');
		hidden = false;
		process.stdout.write('\n');
		if (password !== confirmation) throw new Error('Passwords do not match. No changes were made.');
		await portal.provisionAdmin(gamertag, password);
		console.log('Administrator saved. Open /admin on your server to sign in.');
	} finally {
		prompt.close();
		portal.close();
	}
}
main().catch(error => {
	console.error(error.code === 'gamertag' ? 'Use 3-20 letters, numbers, spaces, underscores or hyphens, starting with a letter or number.' :
		error.code === 'password' ? 'Use a password between 12 and 128 characters.' : error.message);
	process.exitCode = 1;
});
