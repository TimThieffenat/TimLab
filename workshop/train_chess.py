"""Networks that learn chess alone: they only know the rules, and play against themselves.

    python train_chess.py train [kind...]     trains the networks, all of them by default, TRIES times each, and keeps STAGES of each
    python train_chess.py choose              makes all these trainings play each other, and keeps the best one of each kind
    python train_chess.py tournament          makes every network of every stage play the others, and writes the website files

After each game, every position gets a target: what the network thinks one move later, mixed with how the game really ended
(temporal differences, like TD-Gammon). NeuroTrain moves the weights toward these targets, and the next games are better.
"""

import base64
import gc
import json
import multiprocessing
import shutil
import sys
import time

from trainings import SITE, write  # before numpy: one core per process

import numpy as np
from numba import njit

from brain import ROOT
from chess_networks import KINDS, build, evaluate, flat, inputs, think
from Core.optimizer import Adam, clip_grad_norm
from games.chess import MOST_MOVES, QUIET, SIZE, in_check, play, seen, start, too_few

STAGES = [0, 500, 2000, 8000, 24000]  # games played, kept for the website
LONGEST = 240  # moves in a training game
TRUST = 0.8  # how much of a target comes from the rest of the game, rather than from the next move
EXCHANGES = 3  # captures followed after the last move, so as not to stop in the middle of an exchange
DUEL = 20  # games between two players of the tournament
OPENING = 6  # random moves at the start of each of them
TRIES = 3  # trainings of each network, which only differ by their random numbers
SORTING = 400  # games between two of these trainings, to keep the best one: enough to be right within about 10 points of Elo
MARGIN = 20  # what another training needs, in points of Elo, to replace the first one: less could be luck
MODELS, HISTORY = ROOT / "models" / "chess", ROOT / "history" / "chess"
TRIED = ROOT / "data" / "chess"  # every training, before the choice


@njit
def games(kind, w, count, seed, exchanges, curiosity, opening, trust, first):
    """Plays count games against itself. Returns the positions, their targets, and wins, draws and moves played."""
    np.random.seed(seed)
    boards = np.empty((count * LONGEST, 64), np.int8)
    targets = np.empty(count * LONGEST, np.float32)
    history = np.empty((LONGEST + 1, SIZE), np.int8)
    moves, values = np.empty(MOST_MOVES, np.int64), np.empty(MOST_MOVES)
    best = np.empty(LONGEST + 1)
    greedy = np.empty(LONGEST, np.bool_)
    total = wins = draws = 0
    for _ in range(count):
        history[0] = first
        played, result = 0, np.nan
        randoms = np.random.randint(0, opening + 1)
        while True:
            state = history[played]
            if state[QUIET] >= 100 or too_few(state) or seen(history, played, state) >= 2:
                result = 0.0
                break
            found = think(kind, w, state, history, played, 1, exchanges, moves, values)
            if found == 0:
                result = -1.0 if in_check(state) else 0.0
                break
            choice = np.argmax(values[:found])
            best[played] = values[choice]
            if played == LONGEST:
                break
            greedy[played] = played >= randoms and np.random.random() > curiosity
            if not greedy[played]:
                choice = np.random.randint(found)
            play(state, moves[choice], history[played + 1])
            played += 1
        if result == 0:
            draws += 1
        elif result == -1:
            wins += 1
        target = best[played] if np.isnan(result) else result
        for i in range(played - 1, -1, -1):
            target = (1 - trust) * best[i] - trust * target if greedy[i] else best[i]
            boards[total], targets[total] = history[i, :64], target
            total += 1
    return boards[:total], targets[:total], wins, draws


@njit
def duel(kind_a, a, kind_b, b, count, seed, depth, exchanges, opening, first):
    """Points of a out of count games, half with each color, each pair of games from the same random opening."""
    points = np.zeros(3)  # won, drawn, lost
    history = np.empty((401, SIZE), np.int8)
    moves, values = np.empty(MOST_MOVES, np.int64), np.empty(MOST_MOVES)
    for game in range(count):
        np.random.seed(seed + game // 2)
        history[0] = first
        played = 0
        while True:
            state = history[played]
            mine = (played + game) % 2 == 0
            if played == 400 or state[QUIET] >= 100 or too_few(state) or seen(history, played, state) >= 2:
                points[1] += 1
                break
            if mine:
                found = think(kind_a, a, state, history, played, depth, exchanges, moves, values)
            else:
                found = think(kind_b, b, state, history, played, depth, exchanges, moves, values)
            if found == 0:
                points[(2 if mine else 0) if in_check(state) else 1] += 1
                break
            choice = np.random.randint(found) if played < opening else np.argmax(values[:found])
            play(state, moves[choice], history[played + 1])
            played += 1
    return points


def counter():
    """A fixed opponent to measure progress: it only counts the pieces (1, 3, 3, 5, 9), with a touch of chance to break ties."""
    model = build(1)
    for parameter in model.parameters():
        parameter.data[...] = 0
    first, _, second, _, last, _ = (parameter.data for parameter in model.parameters())
    worth = np.repeat([1, 3, 3, 5, 9, 0, -1, -3, -3, -5, -9, 0], 64) / 20 + np.random.default_rng(0).normal(0, 0.0005, 768)
    first[:, 0], first[:, 1] = worth, -worth
    second[0, 0] = second[1, 1] = 1
    last[0], last[1] = 1, -1
    return flat(model)


def learn(kind, seed, total, kept, report, exchanges=EXCHANGES, curiosity=0.05, opening=8, trust=TRUST, batch=512, rate=3e-3, memory=60000, steps=6, mirror=True):
    """One training, on one core. report(games, weights, loss, draws) is called at each number of games in kept."""
    np.random.seed(seed)
    model = build(kind)
    optimizer = Adam(model.parameters(), lr=rate)
    boards, targets = np.empty((memory, 64), np.int8), np.empty(memory, np.float32)
    filled = at = played = drawn = 0
    left = sorted(kept)
    losses = [0.0]
    while True:
        while left and played >= left[0]:
            report(left.pop(0), flat(model), float(np.mean(losses[-300:])), drawn / max(played, 1))
        if played >= total:
            return
        optimizer.lr = rate * (1 - 0.9 * played / total)
        fresh, goals, wins, draws = games(kind, flat(model), 32, np.random.randint(2**31 - 1), exchanges, curiosity, opening, trust, start())
        played, drawn = played + 32, drawn + draws
        places = (at + np.arange(len(fresh))) % memory
        boards[places], targets[places] = fresh, goals
        at, filled = (at + len(fresh)) % memory, min(memory, filled + len(fresh))
        for step in range(steps * len(fresh) // batch):
            chosen = np.random.randint(0, filled, batch)
            batch_boards = boards[chosen].astype(np.int64)
            if mirror:  # the same position seen in a mirror is worth the same: twice the lessons for each game
                half = np.random.random(batch) < 0.5
                batch_boards[half] = batch_boards[half].reshape(-1, 8, 8)[:, :, ::-1].reshape(-1, 64)
            answer = model(inputs(kind, batch_boards))
            error = answer.data - targets[chosen][:, None]
            optimizer.zero_grad()
            answer.backward(2 * error / batch)  # the gradient of the mean squared error, kept in 32 bits
            clip_grad_norm(optimizer.parameters, 1.0)
            optimizer.step()
            losses.append(float((error**2).mean()))
            if step % 10 == 0:  # Python is slow to free the finished graphs: attention filled 10 GB of memory
                gc.collect()


def train(job):
    kind, seed = job
    name = f"{KINDS[kind]}-{seed}"
    curve, began, judge = [], time.time(), counter()

    def report(played, weights, loss, draws):
        won, drawn, _ = duel(kind, weights, 1, judge, 100, 5, 2, EXCHANGES, OPENING, start())
        curve.append({"games": played, "loss": round(loss, 5), "draws": round(draws, 3), "score": round((won + drawn / 2) / 100, 3), "minutes": round((time.time() - began) / 60, 1)})
        print(name, curve[-1], flush=True)
        write(HISTORY / "tries" / f"{name}.json", curve)
        if played in STAGES:
            TRIED.mkdir(parents=True, exist_ok=True)
            np.save(TRIED / f"{name}-{played}.npy", weights)

    learn(kind, seed, STAGES[-1], sorted({*STAGES, *range(1000, STAGES[-1], 1000)}), report)


def meet(pair):
    (kind_a, a), (kind_b, b), count, seed = pair
    return duel(kind_a, a, kind_b, b, count, seed, 2, EXCHANGES, OPENING, start())


def ratings(points):
    """Elo: 400 more points means ten times the chances. points[a, b]: what a took from b, 1 for a win and half for a draw.

    One more draw is counted between every two players, or one that never wins would fall forever.
    """
    points = points + 0.5 * (1 - np.eye(len(points)))
    met, strength = points + points.T, np.ones(len(points))
    for _ in range(5000):
        strength = points.sum(1) / (met / (strength[:, None] + strength)).sum(1)
        strength /= strength[-1]
    return 400 * np.log10(strength)


@njit
def alone(kind, w, seed, first):
    """A game of a network against itself, with a few random moves at the start: its moves, its positions, and if it ends with a mate."""
    np.random.seed(seed)
    history, played = np.empty((LONGEST + 1, SIZE), np.int8), 0
    chosen, moves, values = np.empty(LONGEST, np.int64), np.empty(MOST_MOVES, np.int64), np.empty(MOST_MOVES)
    history[0] = first
    while played < LONGEST:
        found = think(kind, w, history[played], history, played, 2, EXCHANGES, moves, values)
        if found == 0:
            break
        chosen[played] = moves[np.random.randint(found) if played < 4 else np.argmax(values[:found])]
        play(history[played], chosen[played], history[played + 1])
        played += 1
        if history[played][QUIET] >= 100 or too_few(history[played]) or seen(history, played, history[played]) >= 2:
            break
    return chosen[:played], history[: played + 1], found == 0 and in_check(history[played])


def look(kind, w, state):
    """What each piece brings: how much the value moves when it is taken off the board, from 0 to 1, seen by white."""
    whole, shares = evaluate(kind, w, state), np.zeros(64)
    for square in np.nonzero(state[:64])[0]:
        without = state.copy()
        without[square] = 0
        shares[square] = abs(whole - evaluate(kind, w, without))
    return (shares / shares.max()).round(3).tolist()


def show(brains):
    """A real game for the home page and the drawings: the best network against itself. brains: the five networks, the best one first."""
    kind, weights = brains[0]
    games_played = [alone(kind, weights, seed, start()) for seed in range(200)]
    moves, history, _ = min((game for game in games_played if game[2] and len(game[0]) > 40), key=lambda game: len(game[0]))
    signs = 1 - 2 * (np.arange(len(history)) % 2)
    middle = 24  # white to move, with pieces out
    values = [float(sign * evaluate(kind, weights, state)) for sign, state in zip(signs, history)]
    values[-1] = float(-signs[-1])  # mate
    return {"moves": moves.tolist(), "values": np.round(values, 3).tolist(), "middle": middle, "looks": [look(*brain, history[middle]) for brain in sorted(brains, key=lambda one: one[0])]}


def everyone(brains, count, seed):
    """Every player against all the others. points[a, b]: what a took from b, half a point for a draw."""
    pairs = [(a, b) for a in range(len(brains)) for b in range(a)]
    points = np.zeros((len(brains), len(brains)))
    with multiprocessing.Pool() as pool:
        for (a, b), (won, drawn, lost) in zip(pairs, pool.imap(meet, [(brains[a], brains[b], count, seed + 1000 * a + b) for a, b in pairs])):
            points[a, b], points[b, a] = won + drawn / 2, lost + drawn / 2
    return points


def choose():
    """Other games than those of the tournament, so that the chosen ones do not owe their rating to luck."""
    tries = [(kind, seed) for kind in range(len(KINDS)) for seed in range(TRIES)]
    points = everyone([(kind, np.load(TRIED / f"{KINDS[kind]}-{seed}-{STAGES[-1]}.npy")) for kind, seed in tries] + [(1, counter())], SORTING, 10**6)
    elo = {one: round(1000 + value) for one, value in zip(tries, ratings(points))}
    write(HISTORY / "tries.json", {KINDS[kind]: [elo[kind, seed] for seed in range(TRIES)] for kind in range(len(KINDS))})
    MODELS.mkdir(parents=True, exist_ok=True)
    for kind, name in enumerate(KINDS):
        best = max(range(TRIES), key=lambda seed: elo[kind, seed] + MARGIN * (seed == 0))
        print(name, [elo[kind, seed] for seed in range(TRIES)], "keeps", best)
        for played in STAGES:
            shutil.copy(TRIED / f"{name}-{best}-{played}.npy", MODELS / f"{name}-{played}.npy")
        shutil.copy(HISTORY / "tries" / f"{name}-{best}.json", HISTORY / f"{name}.json")


def tournament():
    players = [(kind, played) for kind in range(len(KINDS)) for played in STAGES]
    brains = [(kind, np.load(MODELS / f"{KINDS[kind]}-{played}.npy")) for kind, played in players] + [(1, counter())]
    points = everyone(brains, DUEL, 0)
    elo = 1000 + ratings(points)  # the last player only counts the pieces: it is worth 1,000
    data = SITE / "src" / "data" / "chess"
    for (kind, played), (_, weights) in zip(players, brains):
        write(data / f"{KINDS[kind]}-{played}.json", {"weights": base64.b64encode(weights.astype("<f2").tobytes()).decode()})
    write(SITE / "src" / "data" / "results" / "chess.json", {
        "stages": STAGES, "duel": DUEL, "points": points.tolist(),  # half a point for a draw; the last row is the one that counts pieces
        "players": [{"kind": KINDS[kind], "games": played, "elo": round(value)} for (kind, played), value in zip(players, elo)],
    })
    for name in KINDS:
        write(SITE / "src" / "data" / "history" / "chess" / f"{name}.json", json.loads((HISTORY / f"{name}.json").read_text("utf-8")))
    trained = [n for n, (_, played) in enumerate(players) if played == STAGES[-1]]
    write(data / "shown.json", show([brains[n] for n in sorted(trained, key=lambda n: -elo[n])]))
    for (kind, played), value in sorted(zip(players, elo), key=lambda one: -one[1]):
        print(f"{value:6.0f}  {KINDS[kind]} after {played} games")


if __name__ == "__main__":
    task, *names = sys.argv[1:] or [""]
    if task not in ("train", "choose", "tournament") or not set(names) <= set(KINDS):
        sys.exit(__doc__)
    if task == "train":
        jobs = [(KINDS.index(name), seed) for name in names or reversed(KINDS) for seed in range(TRIES)]  # the slowest ones first
        with multiprocessing.Pool() as pool:
            pool.map(train, jobs, chunksize=1)
    else:
        {"choose": choose, "tournament": tournament}[task]()
