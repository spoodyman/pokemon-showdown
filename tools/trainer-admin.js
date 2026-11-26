'use strict';

// Compatibility entry point. Pokébros owns its accounts and operator tools.
void import('../pokebros/tools/admin.mjs').catch(error => {
	console.error(error.message);
	process.exitCode = 1;
});
