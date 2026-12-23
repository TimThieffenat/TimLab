# Notes

What I need to remember to run the site, publish it, add a project or train an AI. Paths start from the root of the repo.

## How it is organized

- `site/`: the website, static, built with [Astro](https://astro.build).
- `workshop/`: the Python workspace for making games and training AIs on them with [NeuroTrain](https://github.com/TimThieffenat/NeuroTrain).

Training happens in the workshop, never on the site. Each checkpoint is a JSON file that the browser runs: no server, no video.

## Run the website

Node 22.23.4 or newer. On Windows, `start.bat` installs what is missing and opens the site. Otherwise:

```bash
cd site
npm install
npm run dev      # http://localhost:4321
npm test         # game rules, neural networks, algorithms, music theory and style guide
npm run build    # website ready to publish in dist/
```

## Publish the website

Every push to `main` runs the tests, builds the website and publishes it on GitHub Pages, with `.github/workflows/deploy.yml`. If a test fails, the version online stays as it was. The only setting on GitHub is Settings, Pages, Source: GitHub Actions.

The site is served from `/TimLab/`, so every internal address goes through `url()` from `site/src/url.js`, for example `href={url('/about/')}`. Without it, the link works locally and breaks online.

## Change the home page

The work, studies and contact details are in `site/src/pages/index.astro`. The games that play by themselves are in `site/src/home/games.js`, and the large 3D scenes in `site/src/home/scenes/`, one file each. All of them use the 3D engine of the games, `site/src/demos/scene.js`. The texts of the NeuroTrain page are in `site/src/home/Algorithms.astro`, and its algorithms in `site/src/home/scenes/algorithms.js`.

## Change the look

Colors, text sizes and spacing are variables in `site/src/styles/global.css`: change one there and the whole website follows. The page `/style/` shows them all. `npm test` fails if a page sets its own colors or fluid text sizes, except for the pieces of the Android apps in `site/src/apps/`.

## Add a project

Create a file in `site/src/content/projects/`, for example `my-game.md`. It shows up on the home page and gets its own page at `/projects/my-game/`.

```md
---
title: My game
summary: One sentence for the home page.
kind: Game            # AI, Game, Simulation, App or Tool
order: 8              # the highest is the most recent, and comes first
link: https://...     # optional, link to the code on GitHub
---

The text of the page.
```

For an app, `site/src/apps/` holds pieces of it that visitors can try, with sound, ported from its code: the neck, the patterns, the ear game. To show some on a page, add the project to `AppPieces.astro` and to `apps` in `site/src/pages/projects/[id].astro`. The guitar and bass recordings (FluidR3 GM by Frank Wen, CC BY 3.0) are in `site/src/apps/samples/`: keep the credit on every page that plays them.

For an interactive project, create a component in `site/src/demos/<name>/`, add `<name>` to `demo` in `site/src/content.config.ts` and to `demos` in `site/src/pages/projects/[id].astro`, then write `demo: <name>` in the project file. On the home page, projects with a demo go under TimLab and the rest under Other projects.

### How it was made

Each file in `site/src/content/making/<project>/` adds a step to the "How it was made" section of that project. Files are sorted by name: number them by tens to leave room, for example `20-first-training.md`.

The "How it learned" section draws the curves of `site/src/data/history/<project>.json` (or of a folder of that name, with one file per network), recorded by `workshop/train.py`. The curves shown, their texts and the numbered moments are in `site/src/training/measures.js`: after a new training, check that these texts still match the curves. A project without a history has no such section.

```md
---
title: The first training
kind: Training        # Step, Choice or Training
---

Two or three sentences: what was done, why, and the result.
```

## Workshop

Python 3.10 or newer. NeuroTrain is read from `D:/NeuroT/NeuroTrain`, or from the folder in the `NEUROTRAIN_PATH` environment variable.

```bash
cd workshop
pip install -r requirements.txt

python play.py snake           # play with the arrow keys
python train.py snake          # train the AI three times and keep the best, about 40 minutes for Snake
python play.py snake --ai      # watch it play
python play.py snake --ai 40   # watch it as it was after 40 generations
python publish.py snake        # send it to the website
python train.py snake --all    # train every network of the Snake page, about eight hours on 4 cores

python play.py pong            # two players: W/S (Z/S on AZERTY) and the up/down arrows
python train.py pong           # train the AI, about two minutes
python play.py pong --ai 100 600   # the AI after 100 games against the AI after 600
python train.py racer --all    # train every rival of the Racer page, one to three minutes each
python train.py racer rays=8 --neurons 16   # or a single one, with its own number of lines and neurons
python play.py racer           # up accelerates, down brakes, left and right steer
python -m unittest             # check the rules and what training relies on
```

Training writes the networks to `workshop/models/`, and the scores and, except for Snake, the loss along the way to `workshop/history/`. The website only changes when you run `publish.py`. If the scores change, check the numbers quoted in `site/src/content/projects/snake.md`.

### Networks of the Snake page

The page reads its choices from the file names in `site/src/data/timelines/snake/`: `<vision>-<neurons>.json`. For example `1-32x32.json` sees 1 cell around its head (0 means the whole board) and has two hidden layers of 32 neurons. The networks are listed in `NETWORKS` in `workshop/games/snake.py`, and all of them train on boards of 8 by 8 and 12 by 12. The board size is only a setting of the page: the same network plays on every board. A choice only shows on the page once there are networks for at least two of its values. Each file is a list of five `{games, score, full, model}` (games are generations here, and full is the percentage of boards filled), one per training step, with the same `games` in every file. `publish.py` writes these files.

`site/src/demos/network.js` draws any network next to a game: the comment at the top of the file shows how.

### Walker

`games/walker.py` holds the physics and `train_walker.py` the training, which is not the same as for the other games: there are no moves to choose from, but an angle for each joint, and the networks evolve without any gradient, with the evolution strategy of NeuroTrain (`Evolution/strategy.py`). `games/walkers.py` moves 32 walkers forward together, for speed; `test_walker.py` checks that it gives the same numbers as `games/walker.py`.

```bash
python train_walker.py endless                  # to never fall: all 52 shapes, about half an hour on 4 cores
python train_walker.py 100m                     # to be the first at 100 meters
python train_walker.py 100m person-human-2      # only one shape, a few minutes
python train_walker.py 100m 5 person-human-2    # trained 5 times, to keep the best
```

It writes the rewards and distances of the whole training to `history/walker/` (and `100m/`), the networks straight to the website, in `site/src/data/timelines/walker/<body>-<legs>-<count>.json` (in `100m/` for the races), and the walks replayed by `site/tests/walker.test.js`. Walker has no window in `play.py`: watch it on the website.

After any change to the physics, change `games/walkers.py` and `site/src/demos/walker/game.js` in the same way, then train every shape again.

### Flappy

`games/flappy.py` holds the rules, for a whole flock at once, and `train_flappy.py` the training, with the genetic algorithm of NeuroTrain (`Evolution/genetic.py`).

```
python train_flappy.py 24     # trained 24 times, to keep the best: about ten minutes
```

It writes the flocks shown on the website to `site/src/data/timelines/flappy.json`, the scores of every generation to `site/src/data/history/flappy.json`, and the flight replayed by `site/tests/flappy.test.js`. Flappy has no window in `play.py`: watch it on the website.

After any change to the rules, change `site/src/demos/flappy/game.js` in the same way, then train again.

### Maze

`games/maze.py` holds the rules and draws the mazes, and `train_maze.py` the training, with the Q-learning of NeuroTrain (`Reinforcement/q_learning.py`).

```
python train_maze.py        # nine mazes, 8 trainings each, to keep the best: a few seconds
```

It writes the mazes and every move of their trainings to `site/src/data/mazes/`, the curves to `site/src/data/history/maze/`, and the tables checked by `site/tests/maze.test.js`. Maze has no window in `play.py`: watch it on the website.

After any change to the rules, change `site/src/demos/maze/game.js` in the same way, then train again.

### Add a game

Create `workshop/games/<game>.py`, modeled on `snake.py`. `train.py` is the same for every game. The file needs:

- `CHECKPOINTS`: the checkpoints to keep, in games played, starting at 0;
- `TRAINING`, optional: the training settings to change for this game, among `DEFAULTS` in `train.py`;
- `EVOLUTION`, optional: trains by evolution (`evolve.py`) instead of deep Q-learning. It also needs `games/<game>_fast.py`, the same rules compiled with Numba, like `snake_fast.py`;
- `NETWORKS`, optional: the networks the website offers, each with its neurons and the options of `Game`, for `train.py <game> --all`;
- `RIVALS`, optional: the checkpoints of these networks to publish as opponents;
- a `Game(rng)` class, where all randomness goes through `rng()`, with:
  - `size`, the side of the grid, and `actions`, the number of possible moves;
  - `step_ms`, the time between two moves in the window;
  - `score` and `done`;
  - `observe()`, the list of numbers the AI sees;
  - `step(action)`, which plays a move and returns the reward;
  - `action_for_key(key)` and `cells()`, to play in the window. Positions in `cells()` can be fractions.

The 3D engine of the website is `site/src/demos/scene.js`, shared by the games and the home page: the comment at the top shows how to use it. Each game has its own drawing in `view.js`.

Checkpoints published in `site/src/data/pong/` and `site/src/data/racer/` (10 at most) become opponents in these games by themselves.

For a game that is not made of squares, `racer.py` shows two other options: `action_for_keys(held)`, which receives the set of keys held down, instead of `action_for_key`, and `lines()`, thick lines given as `(points, width, color)`, instead of `cells()`.

For two players, start from `pong.py` instead. Player 0 is on the left, player 1 on the right:

- `players = 2`;
- `score` is a list, one number per player;
- `observe(player)` shows the game from that player's side, mirrored for the right one, so the same AI can play both;
- `step([left, right])` plays both moves at once and returns both rewards;
- `action_for_keys(held, player)` replaces `action_for_key` and receives the set of keys held down.

`play.py`, `train.py` and `publish.py` work with both kinds of game. With two players, one network learns from both sides, and the score of a checkpoint is the percentage of games it wins against the others. A game must always end, otherwise training never stops.

To show it on the website, its rules must also be rewritten in JavaScript in `site/src/demos/<game>/`, with a test like `site/tests/snake.test.js`: the same games are replayed there and must match exactly.

`site/src/demos/neurotrain.js` runs the networks in the browser. It supports `Linear` layers and the `relu`, `tanh` and `sigmoid` activations. Anything else is rejected with an error.
