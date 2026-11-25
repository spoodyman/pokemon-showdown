Pokémon Showdown Server
========================================================================

This repository contains the files needed to set up your own Pokémon Showdown server. Note that to set up a server, you'll also need a server computer.

You can use your own computer as a server, but for other people to connect to your computer, you'll need to expose a port (default is 8000 but you can choose a different one) to connect to, which sometimes requires [port forwarding][5]. Note that some internet providers don't let you host a server at all, in which case you'll have to rent a VPS to use as a server.


Installing
------------------------------------------------------------------------

    ./pokemon-showdown

(Requires Node.js v22+)

If your distro package manager has an old Node.js version, the simplest way to upgrade is `n` – usually no root necessary:

    npm install --global n
    n latest


Detailed installation instructions
------------------------------------------------------------------------

Pokémon Showdown requires you to have [Node.js][6] installed, v22.x or later.

Next, obtain a copy of Pokémon Showdown. If you're reading this outside of GitHub, you've probably already done this. If you're reading this in GitHub, there's a "Clone or download" button near the top right (it's green). I recommend the "Open in Desktop" method - you need to install GitHub Desktop which is more work than "Download ZIP", but it makes it much easier to update in the long run (it lets you use the `/updateserver` command).

Pokémon Showdown is installed and run using a command line. In Mac OS X, open `Terminal` (it's in Utilities). In Windows, open `Command Prompt` (type `cmd` into the Start menu and it should be the first result). Type this into the command line:

    cd LOCATION

Replace `LOCATION` with the location Pokémon Showdown is in (ending up with, for instance, `cd "~/Downloads/Pokemon-Showdown"` or `cd "C:\Users\Bob\Downloads\Pokemon-Showdown\"`).

This will set your command line's location to Pokémon Showdown's folder. You'll have to do this each time you open a command line to run commands for Pokémon Showdown.

Copy `config/config-example.js` into `config/config.js`, and edit as you please.

If you're on Windows, you may need to link Git's UNIX commands to your `PATH` in order to build Pokémon Showdown. Git provides directions to do so [here](https://github.com/git-for-windows/git/wiki/FAQ#running-without-git-bash).

Congratulations, you're done setting up Pokémon Showdown.

Now, to start Pokémon Showdown, run the command:

    node pokemon-showdown

(If you're not on Windows, we recommend doing `./pokemon-showdown` instead.)

You can also specify a port:

    node pokemon-showdown 8000

Visit your server at `http://SERVER:8000`

Replace `SERVER` with your server domain or IP. Replace `8000` with your port if it's not `8000` (the default port).

Yes, you can test even if you are behind a NAT without port forwarding: `http://localhost:8000` will connect to your local machine. Some browser setups might prevent this sort of connection, however (NoScript, for instance). If you can't get connecting locally to work in Firefox, try Chrome.

The server opens the trainer welcome screen. Trainers sign in with a gamertag and six-character access code supplied by your portal administrator. After signing in, **Open battle client** opens `http://SERVER.insecure.psim.us`, with `SERVER` converted to a format that can be put in a URL (replacing `.` with `-`, `:` with `--`, and `-` with `---`).

The `psim.us` domain is used for shared account logins with PS Main. The `insecure.psim.us` subdomain is for servers missing a HTTPS certificate (which you won't have unless you have a domain and manually set that up).

If the URL is a big deal for you, our `psim.us` site may be embedded in an `iframe` in your website. Alternatively, if you truly want to host the client yourself, there is [a repository for the Pokémon Showdown Client][7]. It's not recommended for beginners, though.

  [6]: https://nodejs.org/
  [7]: https://github.com/smogon/pokemon-showdown-client


Trainer welcome screen and admin portal
------------------------------------------------------------------------

The welcome screen is available at `/`; the account management portal is at `/admin`.
After updating the server, restart the running `npm start` process to load the new
HTTP routes. If your browser still opens the old `psim.us` redirect, visit
`http://localhost:8000/?portal=1` once or hard-refresh the localhost page with
Ctrl+Shift+R. The welcome page and portal assets now use `Cache-Control: no-store`
to avoid keeping outdated entry screens after an update.

Create your first portal administrator from the server's terminal:

    npm run trainer-admin

Enter a gamertag and a password when prompted. Password entry is hidden. Gamertags
use 3–20 ASCII letters, digits, spaces, underscores or hyphens, starting with a
letter or digit. Passwords must contain 12–128 characters. There are no default
credentials and no public registration endpoint. Run the same command with the
same gamertag to recover administrator access; this resets that administrator's
password and ends their existing sessions.

Sign in at `/admin` to create trainer accounts, search the roster, generate new
access codes, and disable or restore access. Enter only a gamertag when adding a
trainer: the server generates a random six-character code using uppercase letters
and digits, excluding easily confused characters. Codes remain visible in the
admin roster after a reload. Share each code privately with its trainer. Use the
key button to generate a replacement; the previous code and all existing trainer
sessions stop working immediately. Codes are case-insensitive. Administrator
passwords remain unchanged, case-sensitive, and cannot be retrieved from the portal.
Existing trainer passwords are automatically replaced with generated codes on
first use after this update. Find those codes in the admin roster.

Use the shield button (**Make admin**) beside an active trainer to promote them.
The confirmation explains that admins can manage the roster, view all access
codes, and promote other trainers. Enable a disabled trainer before promoting
them. Promotion ends their existing sessions and preserves their six-character
code, which stays visible in the roster. On `/admin`, choose **Use an access code**
to sign in with that code. They can also sign in on the trainer screen and follow
**Admin portal**. Administrator rows cannot be disabled or demoted from the roster;
the local `trainer-admin` command remains available to recover their access with
a new password.

Sign-in credentials are hashed with salted scrypt. To let admins view trainer
codes again, the server also stores an encrypted copy using AES-256-GCM, with a
separate local key at `config/trainer-portal.db.key` (or the configured database
path plus `.key`). Codes are returned only by authenticated admin endpoints, never
by the trainer session or login response.
Gamertags are unique after ignoring case, spaces and punctuation. Trainer accounts
cannot access the admin API or promote themselves. The first administrator is
provisioned through the local terminal; existing administrators can promote
trainers in the roster. Portal roles do not grant Showdown moderation permissions.

Accounts, hashed session tokens, and login throttles persist in
`config/trainer-portal.db` (SQLite, with WAL enabled), shared by networking workers.
The database is ignored by Git. Keep it on local storage writable by the server
and restrict filesystem access to the server operator. For backups, stop the
server before copying the database and any accompanying WAL files, or use a
SQLite-aware backup. Back up the accompanying `.key` file too; it is needed to
read the trainer codes. `PS_TRAINER_PORTAL_DB` can select an alternate database path;
use the same value for the server and the administrator command.

Sessions last eight hours and use HttpOnly, SameSite cookies. Code replacements and
disabled accounts invalidate all of that trainer's sessions. Sign out on shared
devices. Serve production logins over HTTPS; if TLS terminates at a proxy, configure
`proxyip` to trust only that proxy and have it set `X-Forwarded-Proto: https` so
cookies receive the Secure attribute. Login throttling uses the direct connection
address, so users behind a proxy share the IP allowance.

The portal controls access to its own screens and account API. The separately
hosted Showdown battle client and battle server retain their existing public
account and connection system. Portal credentials are never forwarded to that
client, and the portal does not restrict direct battle-client or WebSocket access.
Trainers still use their separate Pokémon Showdown account for battle identity.

The trainer and admin portals are English-only. There is no language menu, and
previous browser language preferences are ignored. Portal text, validation errors,
and the in-product **Trainer guide** live in `server/static/portal/portal.js`.
The server's separate chat translation catalogs remain available to the battle
client. Layouts adapt to phones, dialogs remain scrollable, and animations follow
the device's reduced-motion preference.

Pokémon artwork is stored locally from the official Pokédex:
`https://www.pokemon.com/static-assets/content-assets/cms2/img/pokedex/full/006.png` and
`https://www.pokemon.com/static-assets/content-assets/cms2/img/pokedex/full/025.png`.
Pokémon characters belong to their respective owners. Rajdhani is bundled with
its OFL license in `server/static/portal/assets/`. The portal makes no font or image
requests to third-party hosts during sign-in.

Setting up a Showdown Administrator account
------------------------------------------------------------------------

Once your server is up, you probably want to make yourself an Administrator (~) on it.

### config/usergroups.csv

To become an Administrator, create a file named `config/usergroups.csv` containing

    USER,~

Replace `USER` with the username that you would like to become an Administrator. Do not put a space between the comma and the tilde.

This username must be registered. If you do not have a registered account, you can create one using the Register button in the settings menu (it looks like a gear) in the upper-right of Pokémon Showdown.

Once you're an administrator, you can promote/demote others easily with the `/globaladmin`, `/globalmod`, `/globaldriver`, etc commands.
