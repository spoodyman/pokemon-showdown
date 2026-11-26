# Pokébros

The application lives in [`pokebros/`](pokebros/README.md) and runs independently of the Pokémon Showdown reference source in this repository. It includes the trainer welcome screen, admin home, Your bros and a Pokémon finder limited to Generations 1–4 (493 species).

Trainers choose a mystery starter by scanning a printed QR card, then manage their
party and Pokébox. Admins can print single-use or reusable starter cards and gift
QR cards for every supported Pokémon. The mobile PWA supports saved collections
and pending starter or gift scans offline.

```sh
npm start                 # HTTP app with live reload at localhost:8000
npm run start:https       # HTTPS phone link with camera access and live reload
npm run trainer-admin     # Create or recover a Pokébros administrator
npm run test:pokebros     # Test the standalone application
```

Node.js 22.18 or newer is required. Pokébros needs no dependency installation or build. Its folder can be copied out and run on its own. See the [app guide](pokebros/README.md) for account migration, configuration and development.

The app accepts network connections on port 8000 and prints its LAN URLs at
startup. For phone or public WAN access, see the [network setup guide](pokebros/README.md#connect-from-a-phone-or-public-wan-ip).
For the phone camera, use [HTTPS setup](pokebros/README.md#https-for-the-phone-camera).
Both start commands reload saved app changes automatically. Set
`POKEBROS_HOT_RELOAD=0` for normal offline/PWA caching. Ctrl+C stops the app and
frees its port.

## Pokémon Showdown reference

The documentation below describes the original reference project. Showdown is not part of the Pokébros runtime. Reference-only commands such as `npm run build` and `npm test` still target Showdown; `npm run start:showdown` starts its original server explicitly.

---

Pokémon Showdown
========================================================================

Navigation: [Website][1] | **Server repository** | [Client repository][2] | [Dex repository][3]

  [1]: http://pokemonshowdown.com/
  [2]: https://github.com/smogon/pokemon-showdown-client
  [3]: https://github.com/Zarel/Pokemon-Showdown-Dex

[![Build Status](https://github.com/smogon/pokemon-showdown/workflows/Node.js%20CI/badge.svg)](https://github.com/smogon/pokemon-showdown/actions?query=workflow%3A%22Node.js+CI%22)
[![Dependency Status](https://img.shields.io/librariesio/github/smogon/pokemon-showdown)](https://libraries.io/github/smogon/pokemon-showdown)


Introduction
------------------------------------------------------------------------

Pokémon Showdown is many things:

- A **website** you can use for Pokémon battling

  - http://pokemonshowdown.com/

- A **JavaScript library** for simulating Pokémon battles and getting Pokédex data

  - [sim/README.md](./sim/README.md)

- Some **command-line tools** for simulating Pokémon battles (which can be used in non-JavaScript programs)

  - [COMMANDLINE.md](./COMMANDLINE.md)

- A **web API** for the web site for Pokémon battling

  - [pokemon-showdown-client: WEB-API.md](https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md)

- A **game server** for hosting your own Pokémon Showdown community and game modes

  - [server/README.md](./server/README.md)

Pokémon Showdown simulates singles, doubles and triples battles in all the games out so far (Generations 1 through 9).


Documentation quick links
------------------------------------------------------------------------

* [PROTOCOL.md][4] - How the client and server communicate with each other.
* [sim/SIM-PROTOCOL.md][5] - The part of the protocol used for battles and battle messages.
* [CONTRIBUTING.md][6] - Useful code standards to understand if you want to send pull requests to PS (not necessary if you're just using the code and not planning to contribute back).
* [ARCHITECTURE.md][7] - A high-level overview of how the code works.
* [Bot FAQ][8] - An FAQ compiled by Kaiepi regarding making Pokemon Showdown bots - mainly chatbots and battle bots.

  [4]: ./PROTOCOL.md
  [5]: ./sim/SIM-PROTOCOL.md
  [6]: ./CONTRIBUTING.md
  [7]: ./ARCHITECTURE.md
  [8]: https://gist.github.com/Kaiepi/becc5d0ecd576f5e7733b57b4e3fa97e


Community
------------------------------------------------------------------------

PS has a built-in chat service. Join our main server to talk to us!

You can also visit the [Pokémon Showdown forums][9] for discussion and help.

  [9]: https://www.smogon.com/forums/forums/pok%C3%A9mon-showdown.209/

If you'd like to contribute to programming and don't know where to start, feel free to check out [Ideas for New Developers][10].

  [10]: https://github.com/smogon/pokemon-showdown/issues/2444


License
------------------------------------------------------------------------

Pokémon Showdown's server is distributed under the terms of the [MIT License][11].

  [11]: ./LICENSE


Credits
------------------------------------------------------------------------

Owner

- Guangcong Luo [Zarel] - Development, Design, Sysadmin

Staff

- Andrew Werner [HoeenHero] - Development
- Annika L. [Annika] - Development
- Chris Monsanto [chaos] - Development, Sysadmin
- Kris Johnson [dhelmise] - Development
- Leonard Craft III [DaWoblefet] - Research (game mechanics)
- Mathieu Dias-Martins [Marty-D] - Research (game mechanics), Development
- Mia A [Cassiopeia] - Development

Contributors

- See http://pokemonshowdown.com/credits
