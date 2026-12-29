<p align="center"><img src="assets/logo.svg" width="140" alt="Overstack logo"></p>

<h1 align="center">Overstack</h1>

<p align="center">A modern falling-block stacker for macOS, with a built-in opener trainer and an offline manual.</p>

![Main menu](docs/menu.png)

![A game in progress, with combo and back-to-back counters](docs/gameplay.png)

## Features

**Modern stacking**
- SRS with wall kicks, 180° rotation, hold, up to a full queue of previews, ghost piece
- Adjustable handling: DAS, ARR, DCD, soft drop factor and more
- Every key can be rebound
- T-spin detection, combos, back-to-back, attack and finesse tracking

**Fourteen modes**

| Group | Modes |
|---|---|
| Play | Zen, Marathon, Blitz / Ultra, Master (20G) |
| Practice | Opener trainer, 4-wide trainer, T-spin practice, Perfect clear training, Downstack map |
| Race | Sprint (20 / 40 / 100 / 1000), Cheese race, Survival, 20 TSD, MPH (no hold, no next) |

**Zen your way:** gravity, lock delay, garbage (backfire, cheese layer height, timer, messiness, cap, delay), board size, and a board editor.

**Training tools**
- Opener trainer with 5,209 drills taken from 277 wiki articles, with guide outlines, hints and continuations
- 4-wide trainer that ranks every placement by how long the combo can continue
- Generated T-spin double puzzles
- An offline manual in its own window, with a Practice button on diagrams that can be drilled

**Looks**
- Animated menu, hard drop trails, lock flashes, line clear particles, a back-to-back fire that grows with your chain, and a danger warning
- Twenty color palettes, a palette editor, and a choice of fonts
- Low detail mode for a plain board with no effects

| Practice menu | Opener trainer |
|---|---|
| ![Practice menu](docs/menu-practice.png) | ![Opener trainer](docs/opener-trainer.png) |

| Offline manual | Palettes |
|---|---|
| ![Manual](docs/manual.png) | ![Palettes](docs/palettes.png) |

## Installation

You need macOS 13 or later and the Xcode command line tools. There is no prebuilt download; you build the app yourself, which takes one command.

```sh
xcode-select --install          # skip if you already have the tools
git clone https://github.com/kelpyha/overstack.git
cd overstack
./build.sh
open build/Overstack.app
```

To keep it, drag `build/Overstack.app` into Applications. To update, run `git pull` and `./build.sh` again.

The app is signed ad hoc. It runs on the Mac that built it; a copy sent to another Mac will be flagged as coming from an unidentified developer.

## Controls

| Action | Keys |
|---|---|
| Move / soft drop | Arrow keys |
| Hard drop | Space |
| Rotate CW / CCW / 180 | Up or X / Z or Left Control / A |
| Hold | C or Left Shift |
| Restart | R |
| Settings (pauses) | Escape |
| Undo / redo (Zen, PC, Map) | Backspace / Backslash |
| Add garbage / clear board (Zen) | G / K |
| Board editor (Zen) | E |
| New puzzle or queue / hint (practice modes) | N / H |
| Open manual | M (or ⇧⌘M) |

All of them can be changed in Settings > Controls.

## Using it

- **Menu:** hover or click a tile to see its modes, or use the arrow keys, Return and Esc. **Q** returns to the menu, and picking the mode you just left resumes it.
- **Opener trainer:** pick a setup and build it. A piece placed outside the setup is taken back. Guide levels are whole outline, next piece only, and from memory.
- **4-wide trainer:** placements that shorten the combo are flagged, or taken back if you turn that on. **H** shows the best move.
- **Custom downstack map:** in Zen, open the board editor, paint garbage and press "Save as downstack map". Board codes are one row per line, top first, using `. G I O T S Z J L`.
- **Manual:** **M** opens it. **Manual > Keep Manual on Top** (Shift-Command-T) floats it over the game.

## Development

The game is plain JavaScript on a canvas inside a small Swift app. There are no dependencies.

| Path | Contents |
|---|---|
| `src/engine.js` | Game rules, with no DOM, testable in Node |
| `src/ui.js`, `src/effects.js` | Rendering, menus, effects |
| `src/manual/` | Offline manual |
| `mac/` | Swift window, menu bar and icon |
| `tools/` | Scripts that rebuild the manual and drills from the wiki |

```sh
node --test test/*.test.js
```

To refresh the manual and drills from the wiki:

```sh
python3 -I tools/fetch_harddrop.py /tmp/hd.json src/manual/img
node tools/build_data.js /tmp/hd.json
./build.sh
```

The animated examples in some wiki articles are not included in this repository, so those articles show text only. Running the fetch script downloads them for your own use.

## License and credits

Copyright (c) 2026 kelpyha. The code and spritesheet are free software under the [GNU General Public License v3.0](LICENSE): you may use, change and share them, and anything you distribute that is built on them must be released under the same license, with its source. There is no warranty. The **Overstack name and logo are not**: all rights are reserved, so a redistributed or modified version needs its own name and logo. See [BRAND.md](BRAND.md).

The manual's articles and diagrams (`src/manual/pages.js`, `src/manual/img/`) and the drill data (`src/drills.js`) come from [Hard Drop Tetris Wiki](https://harddrop.com/wiki/) contributors and are licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), not the GPL. See [src/manual/LICENSE](src/manual/LICENSE). Some articles link to [four.lol](https://four.lol/); none of its content is included.

Overstack is an independent fan project. It is not affiliated with or endorsed by The Tetris Company, TETR.IO, Jstris or osu!. Tetris is a trademark of its owner.

## Accuracy notes

- SRS kick tables, Jstris attack / combo / scoring tables: tetris.wiki/SRS and
  harddrop.com/wiki/Jstris.
- "Multiplier" attack: tetris.wiki/TETR.IO gives the combo formula and B2B
  charging / surge. The per-clear base values are from memory.
- SRS+ I kicks and 180 kicks: from memory (the wiki only has them as images).
  A test checks they are left/right symmetric, not that they match TETR.IO.
- DCD, safe lock, soft drop speed, all-clear bonus and opener phase are close
  approximations, not exact copies of any one game.

## Not included yet

Online multiplayer, CPU opponent, replays, music, custom sound packs, Puyo,
item/swap/fusion modes, Big mode, pentominoes, ARS and other rotation systems,
fumen import.
