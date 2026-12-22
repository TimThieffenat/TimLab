"""Sends an AI's checkpoints to the website, with recorded games for its tests.

    python publish.py snake

The website replays the recorded games with its JavaScript version of the game (npm test):
if the rules of the two versions differ, the test fails.
"""

import json
import random
import shutil
import sys

from brain import ROOT, best_action, checkpoints, is_duel, load_checkpoint, load_game, observe_all, step_all

SITE = ROOT.parent / "site"


def record_game(Game, model, seed, **options):
    rng = random.Random(seed)
    draws = []

    def draw():
        draws.append(rng.random())
        return draws[-1]

    game = Game(draw, **options)
    turns = []
    while not game.done:
        actions = [
            best_action(model, view) if rng.random() > 0.02 else rng.randrange(game.actions)
            for view in observe_all(game)
        ]
        turn = [actions, step_all(game, actions), observe_all(game)]
        turns.append(turn if is_duel(game) else [values[0] for values in turn])  # two players: one value each
    return {"options": options, "draws": draws, "turns": turns, "score": game.score}


def publish_snake_variants(Game):
    """Writes the networks of the Snake page, one file each. Returns a recorded game for each board and vision."""
    folder = SITE / "src" / "data" / "timelines" / "snake"
    folder.mkdir(parents=True, exist_ok=True)
    games = {}
    for variant in sorted(path for path in (ROOT / "models" / "snake").iterdir() if path.is_dir()):
        files = sorted(variant.glob("*.json"))
        steps = [json.loads(path.read_text("utf-8")) for path in files]
        (folder / f"{variant.name}.json").write_text(json.dumps(steps), encoding="utf-8")
        size, vision, _ = variant.name.split("-")
        if (size, vision) not in games:
            games[size, vision] = record_game(Game, load_checkpoint(files[2]), 0, size=int(size), vision=int(vision))
    return list(games.values())


def main(name):
    Game = load_game(name).Game
    files = checkpoints(name)
    best = load_checkpoint(files[-1])
    # A few short games are enough, and keep the file small.
    games = sorted((record_game(Game, best, seed) for seed in range(20)), key=lambda game: len(game["turns"]))[:2]
    if name == "snake":
        games += publish_snake_variants(Game)

    data = SITE / "src" / "data" / name
    data.mkdir(parents=True, exist_ok=True)
    for old in data.glob("*.json"):
        old.unlink()
    for path in files:
        shutil.copy(path, data)
    (SITE / "tests" / f"{name}-games.json").write_text(json.dumps(games), encoding="utf-8")
    print(f"{len(files)} checkpoints copied to {data}. Check with npm test in the site folder.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python publish.py <game>")
    main(sys.argv[1])
