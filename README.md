# TimLab

The portfolio of Tim Thieffenat: games, apps, tools, and AIs trained on simple games that visitors watch playing at several points in their training.

![The TimLab home page: a big title with a small game of Snake played by an AI](site/public/share.png)

## What is on the website

| Project | What it is | On its page |
| --- | --- | --- |
| Snake | An AI that learns Snake from scratch | The AI playing live at five points in its training, and its network lighting up as it learns |
| Pong | The two-paddle classic | Playable against a simple computer opponent, not an AI yet |
| Racer | A racing game with random tracks | Playable, no AI yet |
| NeuroTrain | A deep learning library written in Python | Description and link to the code |
| RiffFinder | A guitar companion for Android | Short description |
| PerfectPitch | An Android game to train your ear | Short description |

The website is not online yet. The next steps are in [TODO.md](TODO.md).

## How it is organized

- `site/`: the website, static, built with [Astro](https://astro.build).
- `workshop/`: the Python workspace for making games and training AIs on them with [NeuroTrain](https://github.com/TimThieffenat/NeuroTrain).

AIs are trained in the workshop, on your own computer. Each checkpoint is saved as a JSON file, and the visitor's browser runs it: there is no server and no video.

## Run the website

Requires Node 22.23.4 or newer.

On Windows, double-click `start.bat`: it installs what is missing the first time, then opens the website in your browser. Otherwise:

```bash
cd site
npm install
npm run dev      # http://localhost:4321
npm test         # game rules and neural network
npm run build    # website ready to publish in dist/
```

## Change the home page

The work, studies and contact details are in `site/src/pages/index.astro`. The small animations inside the titles are in `site/src/home/insets.js`.

## Add a project

Create a file in `site/src/content/projects/`, for example `my-game.md`. It shows up on the home page and gets its own page at `/projects/my-game/`.

```md
---
title: My game
summary: One sentence for the home page.
kind: Game            # AI, Game, Simulation, App or Tool
order: 5              # position in the list
link: https://...     # optional, link to the code on GitHub
---

The text of the page.
```

To add a screenshot, put the image next to the file and write `![What it shows](./my-game.png)` in the text.

For an interactive project, create a component in `site/src/demos/<name>/`, add `<name>` to `demo` in `site/src/content.config.ts` and to `demos` in `site/src/pages/projects/[id].astro`, then write `demo: <name>` in the project file. On the home page, projects with a demo go under TimLab and the rest under Other projects.

## Workshop: make a game and train an AI

Requires Python 3.10 or newer. NeuroTrain is expected in `D:/NeuroT/NeuroTrain`; if it is elsewhere, set the `NEUROTRAIN_PATH` environment variable to its folder.

```bash
cd workshop
pip install -r requirements.txt

python play.py snake           # play it yourself with the arrow keys
python train.py snake          # train the AI, a few seconds for Snake
python play.py snake --ai      # watch it play
python play.py snake --ai 70   # watch it as it was after 70 games
python publish.py snake        # send it to the website

python play.py pong            # two players: W/S (Z/S on AZERTY) and the up/down arrows
python play.py racer           # up accelerates, letting go brakes, left and right steer
python -m unittest             # check the Pong and Racer rules
```

Training writes to `workshop/models/`. The website only changes when you run `publish.py`. If the scores change, check the numbers quoted in `site/src/content/projects/snake.md`.

### Show a training run

`site/src/demos/training/` replays a run: learning curve, network and game side by side. It reads `site/src/data/timelines/<game>.json`, a list of `{games, score, model}` with the same content as the checkpoints but more of them (every 5 games for Snake). `publish.py` does not write this file yet. To add a game, describe it in `training/games.js`.

`site/src/demos/network.js` draws any network on its own, next to a game for example: the comment at the top of the file shows how.

### Add a game

Create `workshop/games/<game>.py`, modelled on `snake.py`, with:

- `CHECKPOINTS`: the checkpoints to keep, in games played, starting at 0;
- a `Game(rng)` class, where all randomness goes through `rng()`, with:
  - `size`, the side of the grid, and `actions`, the number of possible moves;
  - `step_ms`, the time between two moves in the window;
  - `score` and `done`;
  - `observe()`, the list of numbers the AI sees;
  - `step(action)`, which plays a move and returns the reward;
  - `action_for_key(key)` and `cells()`, to play in the window. Positions in `cells()` can be fractions.

For a game that is not made of squares, `racer.py` shows two other options: `action_for_keys(held)`, which receives the set of keys held down, instead of `action_for_key`, and `lines()`, thick lines given as `(points, width, color)`, instead of `cells()`.

For two players, start from `pong.py` instead. Player 0 is on the left, player 1 on the right:

- `players = 2`;
- `score` is a list, one number per player;
- `observe(player)` shows the game from that player's side, mirrored for the right one, so the same AI can play both;
- `step([left, right])` plays both moves at once and returns both rewards;
- `action_for_keys(held, player)` replaces `action_for_key` and receives the set of keys held down.

`play.py` works with both kinds of game. `train.py` and `publish.py` only support one-player games for now. A game must always end, otherwise training never stops.

To show it on the website, its rules must also be rewritten in JavaScript in `site/src/demos/<game>/`, with a test like `site/tests/snake.test.js`: the same games are replayed there and must match exactly.

`site/src/demos/neurotrain.js` runs the networks in the browser. It supports `Linear` layers and the `relu`, `tanh` and `sigmoid` activations, and rejects anything else with a clear message.
