# Scalpel

Path of Exile's first ever fourth-party tool. An overlay to edit your filter, price check items, generate regex and tons more.

> **This is a personal fork** of [scalpelpoe/scalpel](https://github.com/scalpelpoe/scalpel). It is trimmed to **Path of Exile 2 only** and adds a **crafting view** ported from [LazyPoe2](https://github.com/andyanthoine/LazyPoe2). See [How this fork differs](#how-this-fork-differs) below. It is not an official Scalpel build: report problems with it here, not to the Scalpel author.

## Download

**[Download Scalpel-Setup.exe](https://github.com/hh13g22/scalpel_lite/releases/latest)** from this fork's latest release and run it. Nothing else has to be installed: see [Requirements](#requirements).

- The installer isn't signed, so Windows may say "unknown publisher". Each release lists the file's SHA-256 so you can check your download.
- It takes the place of the official Scalpel if you have it, and uses the same settings.

## How this fork differs

### Added

- **Craft view**: hover an item and see what each currency can add, with the chance of every modifier.
  - Bind its own **Craft check hotkey** in Settings → Macros, or open the **Craft** tab after a price check.
  - Pick up to two currencies to compare them side by side. Grades (Greater/Perfect), omens, essences, Desecration bones the *Conquerors of Wraeclast* reforging materials (Forgemarks and Bloodvials), and the Expedition alloys and resistance fluxes are supported. Desecration shows how often each modifier is one of the three options offered, per bone and omen; Abyssal-only modifiers have no published weights, so theirs are estimates (≈).
  - Chances come from poe2db spawn weights. Chaos Orb odds are exact: the removed mod's family can come back, which LazyPoe2's own calculation leaves out.
  - Shows which current mods a currency may remove, tier ranges, the odds of each tier on hover, and a short tip per currency, which can be hidden.
  - Needs the **advanced item copy** (Ctrl+Alt+C), which includes mod tiers and prefix/suffix headers.
- **Temple Solver**: plan Atziri's Temple in a window over the game. One button, **Read from game**, follows the whole run: it reads your board and cards and numbers what to place where, reads the Architect's console and shows where his rewards go, then finds what the temple lost and plans the next turn. The picture is never saved. Switch between rushing Atziri, building the snake and clearing the temple out; it warns you before you break the snake.
  - Open it from the radial menu, a hotkey or the Extra Features tab. The window can be moved and resized, and remembers both.
  - The (!) button in its title bar explains the snake strategy.
- **Security hardening**:
  - App windows can no longer navigate to, or open, websites inside the app; links open in your normal browser.
  - Only `https` links can be opened.
  - Vulnerable dependency versions (zod, semver, fast-uri) were patched.

### Removed

- **PoE1 support and game switching**: the app starts on a PoE2 profile. The Div Card and Dust explorers, Socket Recolor, PoE1 regex generators, PoE1 cheat-sheet prefabs and the bundled PoE1 tier data are gone.
- **Art Mode** (the drawing board), **wheel click**, **stash tab scrolling** and **Scalpel Stream** (Twitch).

### Changed

- **No automatic updates.** The app still tells you when a new official Scalpel release exists, but never downloads or installs it, because that would overwrite this fork. Update by pulling the official changes into the fork and rebuilding.

### Still the same

Price checking, the filter editor, regex, economy audit, online filter sync, macros, cheat sheets, plugins and the Wiki/PoEDB/Ninja links all work as in the official app (PoE2 side).

## Features

- **Crafting (this fork)** - Hover an item to see what each currency can add and the chance of every modifier. See [How this fork differs](#how-this-fork-differs).
- **Filter Editor** - Edit your loot filter in-game quickly and precisely (like a Scalpel, get it)
- **Price Checker** - A price checker that works like you'd expect, when it works. But better. Sometimes.
- **Regex** - Generate, save and hotkey regex strings. Maps/Waystones, Flask & Custom for now. More coming. Powered by [poe.re](https://poe.re)
- **Economy Audit** - Bulk retier items based on current market prices from poe.ninja
- **Online Filter Sync** - Use and update your FilterBlade filter like you always do, with the speed of local edits.
- **Macros** - Create chat macros for hideout etc.
- **Cheat Sheets** - Use prefabs (PoE1 Leagues, PoE2 Leveling Guide) or add your own. Or just add pictures of Greg.
- **View in Wiki/PoEDB/Ninja** - Don't like what Scalpel has to say about an item? Try the other sites.
- **Plugins (beta)** - Browse and install from Settings → Plugins, or build your own.
- **And more** - Filter checkpoints, cool themes etc.

## Plugins

See [PLUGINS.md](PLUGINS.md) for information on how to build a plugin. Please join Discord if you do - I need input on how to help you make better plugins.

## Requirements

**To run it** (no other software needed: everything the app uses is in the installer)

- **Windows 10 or 11**, 64-bit. The official app also supports Linux, but this fork has only been tested on Windows.
- **Path of Exile 2**: this fork does not support PoE1.
- **An internet connection** for prices (poe.ninja), item and currency icons, and trade searches. Crafting odds are bundled and work offline.
- For the craft view, copy items with the **advanced copy (Ctrl+Alt+C)**.
- **Only one Scalpel at a time:** this fork uses the same app id as the official Scalpel. Close the official app before starting this one: they share the single-instance lock and the settings folder.

**To build it yourself** (not needed if you use the [installer](#download))

- **This fork's source**: `git clone https://github.com/hh13g22/scalpel_lite.git`, or the [ZIP](https://github.com/hh13g22/scalpel_lite/archive/refs/heads/main.zip).
- **[Node.js](https://nodejs.org/en/download) 22.12 or newer** (22.x). The test runner needs at least 22.12.
- **[Git](https://git-scm.com/download/win)**: one native dependency, `electron-overlay-window`, is installed from a Git repository.
- **[Python 3](https://www.python.org/downloads/windows/)** and **[Visual Studio](https://visualstudio.microsoft.com/downloads/) 2022 or newer (the free Community edition is enough) with the "Desktop development with C++" workload**, to compile the native add-ons.

## Official Releases

These are the **official Scalpel** builds, without this fork's changes. Pre-built releases are available on the [Releases](https://github.com/scalpelpoe/scalpel/releases) page.

### Arch Linux (AUR)

Scalpel is also available on the AUR:

- [`scalpel-poe-bin`](https://aur.archlinux.org/packages/scalpel-poe-bin) - pre-built stable release; recommended
- [`scalpel-poe`](https://aur.archlinux.org/packages/scalpel-poe) - stable release built from source
- [`scalpel-poe-git`](https://aur.archlinux.org/packages/scalpel-poe-git) - latest development version built from Git

For example, using [`paru`](https://github.com/morganamilo/paru):

```sh
paru -S scalpel-poe-bin
```

## FAQ

[FAQ](https://scalpel.fourth.party/faq)

## Notes from Fred

The PoE2 era has begun for Scalpel. Enjoy 0.5 and all the new content and please feel free to bug me about what works and what doesn't. I have tried to smoke test PoE2 as best I can, but that is short of actually using it during gameplay.

- Adding more regex support via [poe.re gh](https://github.com/veiset/poe-vendor-string/issues)
- Smart price checking that "remembers" how you price check and adapts over time
- Better onboarding
- Make online filter sync replay better including integrating tests to make sure it never breaks blocks
- Price checker improvements: Fix lines that don't work, add settings to handle specific use cases, etc.
- Fixing all the bugs. There is an end to bugs right? Eventually you run out.
- Windows 10 might have a ram leak? Reported but it's not doing it in my VM. Works on my machine (tm).

## Discord

[Hopefully this link works](https://discord.gg/nUNcrmEAP5)

## Screenshots

| | |
| --- | --- |
| ![Filter Editor](.github/screenshots/filter-editor.png) | ![Price Check](.github/screenshots/price-check.png) |
| ![Economy Audit](.github/screenshots/audit-currency.png) | |

## Contributing

There are two ways to contribute to Scalpel - fork this repo and make a PR (duh), or you can make a plugin (instructions above.) Plugins are a great way for you to integrate your tool into Scalpel and manage it as your own project, and it reduces bloat in the main project. Scalpel users will be able to easily add plugins in settings.

**If you want to help in the main repo:**

- Localization (All the Spanish I know is from watching Narcos)
- If you find item affixes that break in price checker (This is 50% of what is wrong with Scalpel)
- You tell me!

## Building from Source

Install the [build requirements](#requirements) first, then:

```
npm install
npm run dev
```

Other useful commands:

- `npm test` runs the tests.
- `npm run build` makes a production build; `npx electron-builder --win --x64 --publish never` then makes the installer in `dist`.
- `node scripts/sync-craft-data.mjs` refreshes the crafting data from a LazyPoe2 checkout next to this one after a PoE2 patch; add `--remote` to fetch it from LazyPoe2's GitHub instead.
- `node scripts/sync-alloys.mjs` refreshes the Expedition alloys (from poe2db and the RePoE export).

## License

This project is licensed under the [GNU Affero General Public License v3.0](LICENSE).

## Credits

### LazyPoe2

The craft view's engine and data come from [**LazyPoe2**](https://github.com/andyanthoine/LazyPoe2) by andyanthoine, licensed under the [GNU General Public License v3.0](https://github.com/andyanthoine/LazyPoe2/blob/main/LICENSE). That includes the item parser, the modifier pools and currency rules, the probability maths, and the modifier data with poe2db spawn weights.

- The ported code lives in `src/shared/crafting/`. Files changed for Scalpel say so in their headers, for example the exact Chaos Orb odds in `chances.ts`.
- The interface is Scalpel's own, rebuilt in its style.
- GPL-3.0 code may be combined with this AGPL-3.0 project (GPL-3.0 section 13).

Thank you to LazyPoe2 for doing the hard part.

### Temple Solver

The Temple Solver is [**a-temple-solver**](https://github.com/HonorCodes/a-temple-solver) by HonorCodes, licensed under the [Mozilla Public License 2.0](src/renderer/public/temple-solver/LICENSE). Its files are bundled unmodified in `src/renderer/public/temple-solver/`; Scalpel's look, goals, warnings and drag and drop come from the separate `temple-solver-*` files beside that folder. To update it, copy the newer files over the old ones and check that the look still fits.

### Scalpel

[Scalpel](https://github.com/scalpelpoe/scalpel) itself is by Fred and its contributors. Everything outside the craft view and the Temple Solver is theirs.

## Third-Party Software

Check out [Third Party Notices](THIRD-PARTY-NOTICES.md) for the homies that make the libaries that make apps like Scalpel possible.

Special thanks to VZ and the contributors that make [poe.re](https://github.com/veiset/poe-vendor-string/issues). I genuinely could not have a functioning regex tool without their dedication to finding tens of thousands of unique regex tokens.
