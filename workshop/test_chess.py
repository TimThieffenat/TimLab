"""Checks the rules of chess and the copies of the networks, then writes games for site/tests/chess.test.js: the page must
play and think the same way.

    python test_chess.py
"""

from trainings import SITE, write  # before numpy: one core per process

import base64

import numpy as np

from chess_networks import KINDS, build, evaluate, flat, inputs, think
from games.chess import MOST_MOVES, SIZE, count_games, from_fen, in_check, legal_moves, play, start

# How many games of this length exist from a position, known by everyone who writes a chess program.
COUNTS = [
    ("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", 4, 197281),
    ("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 3, 97862),
    ("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 4, 43238),
    ("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 4, 422333),
    ("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 3, 62379),
]


def game(seed):
    """Random moves, and what the position looks like at the end."""
    rng = np.random.default_rng(seed)
    history, moves, found = [start()], [], np.empty(MOST_MOVES, np.int64)
    while len(moves) < 120 and (count := legal_moves(history[-1], found)):
        moves.append(int(found[rng.integers(count)]))
        history.append(np.empty(SIZE, np.int8))
        play(history[-2], moves[-1], history[-1])
    count = legal_moves(history[-1], found)
    return history, {"moves": moves, "state": history[-1].tolist(), "legal": sorted(found[:count].tolist()), "check": bool(in_check(history[-1]))}


if __name__ == "__main__":
    for fen, depth, expected in COUNTS:
        assert count_games(from_fen(fen), depth) == expected, fen
    games = [game(seed) for seed in range(12)]
    boards = np.array([history[n][:64] for history, _ in games for n in (0, 7, 40, -1)], np.int64)
    states = [history[n] for history, _ in games for n in (0, 7, 40, -1)]
    brains, moves, values = [], np.empty(MOST_MOVES, np.int64), np.empty(MOST_MOVES)
    for kind, name in enumerate(KINDS):
        np.random.seed(kind)
        model = build(kind)
        exact = model(inputs(kind, boards)).numpy()[:, 0]
        mine = [evaluate(kind, flat(model), state) for state in states]
        assert np.abs(exact - mine).max() < 1e-5, name
        weights = flat(model).astype("<f2")  # what the website receives
        history = np.array(games[0][0][:21])
        count = think(kind, weights.astype(np.float32), history[20], history, 20, 2, 3, moves, values, True)
        brains.append({
            "kind": name, "weights": base64.b64encode(weights.tobytes()).decode(),
            "values": [round(evaluate(kind, weights.astype(np.float32), history[-1]), 6) for history, _ in games],
            "thought": [[int(move), round(float(value), 6)] for move, value in zip(moves[:count], values[:count])],
        })
    write(SITE / "tests" / "chess-games.json", {"games": [told for _, told in games], "brains": brains})
    print("Rules and networks: all good.")
