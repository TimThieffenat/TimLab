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

## The French version

English is written in the pages, and the same pages exist in French under `/fr/`: each file of `site/src/pages/fr/` shows the English page. The French is in two places:

- **Short texts** go through `t()`, which finds their translation in `site/src/french.js` and the files of `site/src/french/`. In a page it comes from `site/src/language.js`, in a script that runs in the browser from `site/src/translate.js`. A value goes between braces: `t('{n} neurons', { n: 12 })`. `number()`, from the same files, writes numbers the way each language does (1.76 and 1,76).
- **Long texts** are files with the same name: `site/src/content/french/projects/` for the project pages, `site/src/content/french/making/` for "How it was made". Keep the same `##` titles in the same order, because each one has its drawing.

After changing an English text, change the French one too. A short text without its translation stays in English on the French page, and `npm run build` names it: "Not in french.js yet". A long text that changed is not noticed, only a missing or extra title is, by `npm test`.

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

For an app, `site/src/apps/` holds pieces of it that visitors can try, with sound, ported from its code: the neck, the patterns, the ear game. To show some on a page, add the project to `AppPieces.astro` and to `apps` in `site/src/pages/projects/[id].astro`. An app that runs in the browser, such as MineMaster, has a `link` instead, which becomes its Play button. The guitar and bass recordings (FluidR3 GM by Frank Wen, CC BY 3.0) are in `site/src/apps/samples/`: keep the credit on every page that plays them.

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
python train_walker.py faster endless           # second training, from the networks of the first one, to go faster: also with 100m
python train_walker.py careful endless ball-human-4  # the same, for a shape that falls when it goes fast
python train_walker.py 500m                     # no training: measures the networks of the 100 meters over 500
```

It writes the rewards and distances of the whole training to `history/walker/` (and `100m/`), the networks straight to the website, in `site/src/data/timelines/walker/<body>-<legs>-<count>.json` (in `100m/` for the races), the results of the 100-meter networks over 500 meters in `site/src/data/walker/500m.json`, and the walks replayed by `site/tests/walker.test.js`. Walker has no window in `play.py`: watch it on the website.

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

### Digits

`train_digits.py` trains a convolutional network of NeuroTrain (`Core/convolution.py`) on MNIST, 70,000 handwritten digits that it downloads into `workshop/data/` the first time. It adds 2,000 digits 1 with a long flag, drawn by `flagged_ones()`, because MNIST has very few.

```
python train_digits.py 8      # trained 8 times, to keep the best: about fifteen minutes on 4 cores
```

It writes the network at six points of its training to `site/src/data/digits/`, the curves to `site/src/data/history/digits.json`, a few digits it reads wrong to `site/src/data/misread.json`, and the digits checked by `site/tests/digits.test.js`. `site/src/demos/digits/cnn.js` runs the network in the browser. After a new training, check the numbers quoted in `site/src/content/projects/digits.md`, `site/src/content/making/digits/` and `site/src/training/measures.js`.

### Parkour

`games/blocks.py` holds the physics of the sliding blocks: slide, jump, carry a loose block. It is meant for several games, so a change there means training all of them again. `games/parkour.py` holds the courses, and `train_parkour.py` the training, with the evolution strategy of NeuroTrain. It needs Numba.

```
python train_parkour.py 0      # one training; another number gives another one, to keep the best
```

`train_parkour_far.py` goes on from there, for checkpoints every 2, 3 or 5 platforms, or only the finish: a bigger network copies the first one, then evolution takes over. `average` takes the mean of the networks that evolution kept, and `relearn` teaches the spirals again, since evolution forgets them.

```
python train_parkour_far.py teach block-24-00640      # block-seed-generation: a network kept by train_parkour.py
python train_parkour_far.py evolve all-taught
python train_parkour_far.py average all
python train_parkour_far.py relearn mean-all
python train_parkour_far.py evolve relearned climb
SIZES=32x32 python train_parkour_far.py resize climb-00480 copy-32x32      # the same network in another size: 64, 128, 32x32 or 64x64
SIZES=32x32 python train_parkour_far.py publish_size copy-32x32 size-32x32-00240 240   # to site/src/data/timelines/parkour/32x32.json
```

Every 20 generations, the network goes to `workshop/history/parkour/`. `publish()` in `train_parkour.py` writes the curve to `site/src/data/history/parkour.json`, then `publish()` in `train_parkour_far.py` writes the chosen stages to `site/src/data/timelines/parkour.json`. The page checks its rules against Python with `site/tests/blocks.test.js` and `site/tests/parkour.test.js`.

After any change to the physics, change `site/src/demos/blocks/physics.js` in the same way.

### Mover

`games/mover.py` holds the seven rooms (`games/mover_rooms.json`) and their rules, with the same physics as Parkour, and `games/mover_random.py` draws new rooms of each kind. Two networks work together: the legs run an errand (take, climb, put down, go), the head chooses it. The legs start from weights learned on the Parkour courses. `legs.py` reads them in four sizes, all in one row: 64 neurons, 128, 32x32 or 64x64.

```
python train_mover.py parkour.npy 0                                      # the first legs, one jump at a time
python train_mover_far.py teach first.npz 64 parkour.npz parkour.npz     # new legs from Parkour, toward targets several jumps away
python train_mover_far.py evolve taught.npz 64                           # they go on alone, by evolution: 40 minutes to an hour
python train_solver.py legs.npz 20 "" parkour-64                         # the head, by trial and error: about 10 minutes
```

The networks go to `workshop/history/mover/`. `publish()` in `train_solver.py` writes one version of the game to `site/src/data/timelines/mover/`; for the one that plays first, `mover.json`, it also writes the rooms, the curve and the games checked by `site/tests/mover.test.js`. `python test_legs.py` checks the four sizes. After a change to the rooms, `python test_mover_rooms.py` checks that each one can still be solved. `python test_blocks.py` checks the hands of the blocks.

### Cat and Mouse

`games/chase.py` holds the rules and the four rooms (`games/chase_rooms.json`), with the same physics as Parkour. `site/src/demos/chase/game.js` is an exact copy: a change in one must go into the other. The networks start from the legs of Mover, in one row of a `.npy` file:

```
python train_chase.py train legs-64.npy 0 64.npy      # one training, with its seed: about an hour and a half on 4 cores
python train_chase.py train legs-128.npy 0 128.npy    # the size of the networks is that of the legs
python train_chase.py publish 64.npy 128.npy          # makes them play each other, and writes them for the website, the best one first
```

A training is saved every 25 generations, and the same command goes on from there. `publish` looks for the turning points: the networks are kept whenever the share of rounds won by the cats has moved by 15 points since the last one. It prints how much of each change comes from the cats and how much from the mice, and writes `site/src/data/timelines/chase.json`, the other sizes in `chase-sizes/` next to it, and `site/src/data/history/chase.json`. The older versions of the game (`demos/chase/versions.js`) have their networks in `timelines/chase-before/`, which no script writes anymore. `python test_chase.py` checks the rules, and writes the rounds checked by `site/tests/chase.test.js`. After a new training, check the numbers quoted in `site/src/content/projects/chase.md`, `site/src/content/making/chase/` and `site/src/training/measures.js`.

### Rocket

`train_rocket.py` trains a GRU of NeuroTrain, a network with a memory, to hear go, left and right in [Speech Commands](https://arxiv.org/abs/1804.03209) (Google, CC BY 4.0), 2.3 GB of recordings that it downloads into `workshop/data/` the first time.

```
python train_rocket.py 3      # trained 3 times, to keep the best: about 30 minutes on 4 cores
```

It writes the network at five points of its training to `site/src/data/rocket/`, the curves to `site/src/data/history/rocket.json`, a few words for the drawings to `site/src/data/rocket-voice.json`, and the sounds checked by `site/tests/rocket.test.js`. `site/src/demos/rocket/ear.js` is an exact copy of `listen()` and `hear()`: a change in one must go into the other. The rules of the game are only in `site/src/demos/rocket/game.js`, since no AI plays it. Browsers only give the microphone to `localhost` and to `https` addresses. After a new training, check the numbers quoted in `site/src/content/projects/rocket.md`, `site/src/content/making/rocket/` and `site/src/training/measures.js`.

### Hoot

`train_hoot.py` trains the random forest that guesses animals, and `train_hoot_boost.py` the XGBoost, both with NeuroTrain.

```
python train_hoot.py      # 8 forests of 16 trees, to keep the best: about a minute
python train_hoot_boost.py  # about five minutes, after train_hoot.py
python results.py hoot
python test_hoot.py
```

The animals, the questions and their answers are in `workshop/games/animals.py`. It writes the animals and the trees to `site/src/data/hoot/`, the curves to `site/src/data/history/hoot.json`, and the games checked by `site/tests/hoot.test.js`. The site plays with the same rules as the workshop, in `site/src/demos/hoot/forest.js` and `boost.js`: a change in one must go into the other. After a new training, check the numbers quoted in `site/src/content/projects/hoot.md`, `site/src/content/making/hoot/`, their French versions, and `site/src/demos/hoot/HootDemo.astro`.

### Highway

Two networks, trained one after the other. `train_highway_eye.py` trains the CNN on pictures that the game draws, with their answers. `train_highway.py` trains the GRU with the evolution strategy. Drawing a picture at each step would be far too slow, so the GRU learns with the best a camera could tell, then with the mistakes that the CNN really makes.

```
python train_highway_eye.py 0 320000                              # the CNN: about 35 minutes on 4 cores
python train_highway.py 0 600                                     # the GRU: about 30 minutes
python highway_together.py eye.json driver.npz mistakes.npy       # both together: the real score, and the mistakes of the CNN
python train_highway.py 1 220 driver.npz mistakes.npy             # it learns to live with them
python publish_highway.py 1980 eye.json driver.npz                 # one stage for the website, with its score
python test_highway.py
```

The GRU has 7 decisions: steer, gas, jump, and the thrusters below, behind, on the sides and in front. The distances are measured by `highway_together.py`, on 64 runs. When a rule changes, the old stages have to be measured and published again. The curve of the page comes from `site/src/data/history/highway.json`.

The networks go to `workshop/history/highway/`, and the stages to `site/src/data/highway/`, listed in `site/src/demos/highway/stages.js`. `game.js`, `camera.js` and `driver.js` of the site are copies of `games/highway.py`, `games/highway_camera.py`, `think()` in `train_highway.py` and `lanes()` in `train_highway_eye.py`: a change in one must go into the other. `test_highway.py` writes the games checked by `site/tests/highway.test.js`. After a new training, check the numbers quoted in `site/src/content/making/highway/`, `site/src/content/projects/highway.md` and their French versions.

### Results

The part "Results" of each page comes from `site/src/training/results.js` (what is in the tables) and `Results.astro` (how they look). Every number and every sentence is computed from the data when the site is built, so a new training needs no change there. Most games already have their scores in the files that their training writes.

`results.py` measures what is missing: every answer of Digits, Rocket and Hoot, the duels of Pong, and the times of Racer on 100 new tracks. Run it after a new training of one of them.

```
python results.py             # or: python results.py digits
```

It writes `site/src/data/results/`. `site/tests/results.test.js` fails if these files do not match the AIs on the website.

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

The 3D engine of the website is `site/src/demos/scene.js`, shared by the games and the home page: the comment at the top shows how to use it. Each game has its own drawing in `view.js`. The screen of a win is the same for all of them: `Victory.astro` next to the canvas, and `victory.js`, whose first comment shows how to use it. `page.js` holds what the pages share, such as the Pause button, and `ink.js` the colors for flat drawings, such as the networks. For a new training, `workshop/trainings.py` runs several of them at once and writes the files of the website.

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
