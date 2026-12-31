"""Opens a game in a window, to play it yourself or watch an AI.

    python play.py snake           play with the arrow keys
    python play.py snake --ai      watch the last checkpoint
    python play.py snake --ai 200  watch the AI after 200 games

    python play.py pong                  two players: W/S (Z/S on AZERTY) and the up/down arrows
    python play.py pong --ai 100 600     left as it was after 100 games, right after 600

    python play.py racer                 up accelerates, down brakes, left and right steer
"""

import argparse
import random
import tkinter as tk

from brain import best_action, checkpoints, load_checkpoint, load_game

WINDOW = 640


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("game")
    parser.add_argument("--ai", nargs="*", metavar="GAMES")
    options = parser.parse_args()
    Game = load_game(options.game).Game
    players = getattr(Game, "players", 1)

    models = []
    if options.ai is not None:
        files = checkpoints(options.game)
        by_games = {str(int(path.stem)): path for path in files} | {"last": files[-1]}
        chosen = options.ai or ["last"]
        if len(chosen) > players:
            parser.error(f"{options.game} has {players} player(s)")
        if any(name not in by_games for name in chosen):
            parser.error(f"unknown checkpoint, choose from: {', '.join(list(by_games)[:-1])}")
        # A single checkpoint plays against itself.
        models = [load_checkpoint(by_games[chosen[i % len(chosen)]]) for i in range(players)]

    window = tk.Tk()
    window.resizable(False, False)
    cell = WINDOW / Game.size
    canvas = tk.Canvas(window, width=WINDOW, height=WINDOW, bg="#2c2670", highlightthickness=0)
    canvas.pack()
    # People get a short stay on the grass, where an AI would lose at once.
    extra = {"forgiving": True} if options.game == "racer" and not models else {}
    state = {"game": Game(random.random, **extra), "key": None}
    held = set()

    def press(event):
        state["key"] = event.keysym
        held.add(event.keysym.lower())

    window.bind("<KeyPress>", press)
    window.bind("<KeyRelease>", lambda event: held.discard(event.keysym.lower()))
    window.bind("<FocusOut>", lambda event: held.clear())

    def choose(game):
        if players == 1:
            if models:
                return best_action(models[0], game.observe(), game)
            if hasattr(game, "action_for_key"):
                return game.action_for_key(state["key"])
            return game.action_for_keys(held)
        if models:
            return [best_action(model, game.observe(player)) for player, model in enumerate(models)]
        return [game.action_for_keys(held, player) for player in range(players)]

    def tick():
        game = state["game"]
        action = choose(game)
        state["key"] = None
        game.step(action)
        canvas.delete("all")
        if hasattr(game, "lines"):
            for points, width, color in game.lines():
                flat = [value * cell for point in points for value in point]
                canvas.create_line(flat, width=width * cell, fill=color, capstyle="butt", joinstyle="round")
        else:
            for x, y, color in game.cells():
                canvas.create_rectangle(
                    x * cell + 2, y * cell + 2, (x + 1) * cell - 2, (y + 1) * cell - 2, fill=color, width=0
                )
        score = game.score if players == 1 else " - ".join(map(str, game.score))
        window.title(f"{options.game}: {score}")
        if game.done:
            state["game"] = Game(random.random, **extra)
        window.after(1000 if game.done else Game.step_ms, tick)

    window.after(500, tick)
    window.mainloop()


if __name__ == "__main__":
    main()
