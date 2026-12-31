"""Sends the AIs of a game to the website, with recorded games for its tests and the curves of their training.

    python publish.py snake

In site/src/data/: <game>/ gets the checkpoints, or the RIVALS of the game if it has some; timelines/<game>/ gets one
file for each network trained with options; history/ gets the loss and the scores of each training.

The website replays the recorded games with its JavaScript version of the game (npm test):
if the rules of the two versions differ, the test fails.
"""

import json
import random
import shutil
import sys

from brain import ROOT, best_action, checkpoints, is_duel, load_checkpoint, load_game, observe_all, step_all

SITE = ROOT.parent / "site"


def record_game(Game, model, seed, options):
    rng = random.Random(seed)
    draws = []

    def draw():
        draws.append(rng.random())
        return draws[-1]

    game = Game(draw, **options)
    turns = []
    while not game.done:
        actions = [
            best_action(model, view, game) if rng.random() > 0.02 else rng.randrange(game.actions)
            for view in observe_all(game)
        ]
        turn = [actions, step_all(game, actions), observe_all(game)]
        turns.append(turn if is_duel(game) else [values[0] for values in turn])  # two players: one value each
    return {"options": options, "draws": draws, "turns": turns, "score": game.score}


def shortest(Game, path, options, count):
    """The shortest of 20 games: they are enough for the tests, and keep the file small."""
    model = load_checkpoint(path)
    games = [record_game(Game, model, seed, options) for seed in range(20)]
    return sorted(games, key=lambda game: len(game["turns"]))[:count]


def refill(folder, files):
    """Puts these texts in a folder, by file name, and nothing else."""
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("*.json"):
        old.unlink()
    for name, text in files.items():
        (folder / name).write_text(text, encoding="utf-8")


def main(name):
    module = load_game(name)
    models, data = ROOT / "models" / name, SITE / "src" / "data"
    variants = {}
    for neurons, options in getattr(module, "NETWORKS", []):
        folder = models / "-".join(map(str, [*options.values(), neurons]))
        if folder.is_dir():
            variants[folder] = options

    recorded = []
    if rivals := getattr(module, "RIVALS", None):
        files = {f"{i:02d}.json": models / variant / f"{games:05d}.json" for i, (variant, games) in enumerate(rivals)}
    else:
        files = {path.name: path for path in checkpoints(name)}
        recorded += shortest(module.Game, files[max(files)], {}, 2)
        for options in getattr(module, "RECORDED", []):
            recorded += shortest(module.Game, files[max(files)], options, 1)
        timelines = data / "timelines" / name
        for folder in variants:  # the networks not trained on this computer stay on the website
            steps = [json.loads(path.read_text("utf-8")) for path in sorted(folder.glob("*.json"))]
            timelines.mkdir(parents=True, exist_ok=True)
            (timelines / f"{folder.name}.json").write_text(json.dumps(steps), encoding="utf-8")
    seen = []
    for folder, options in variants.items():
        if options not in seen:  # one game is enough for each way to set the rules
            seen.append(options)
            recorded += shortest(module.Game, max(folder.glob("*.json")), options, 1)

    refill(data / name, {file: path.read_text("utf-8") for file, path in files.items()})
    (SITE / "tests" / f"{name}-games.json").write_text(json.dumps(recorded), encoding="utf-8")
    history = ROOT / "history"
    # The page reads a folder or a single file, never both.
    for path in sorted((history / name).glob("*.json")) or history.glob(f"{name}.json"):
        target = data / "history" / path.relative_to(history)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(path, target)
    print(f"{len(files)} checkpoints and {len(variants)} networks sent to {data}. Check with npm test in the site folder.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python publish.py <game>")
    main(sys.argv[1])
