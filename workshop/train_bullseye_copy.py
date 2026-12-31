"""The first lessons of the runner: it plays, and learns to answer what the programmed player (bullseye_teacher.py) would have
answered at the same place, its own mistakes included. The evolution (train_bullseye.py) starts from there, and only looks at the time.

    python3 train_bullseye_copy.py <seed> <rounds> [start.npz] [eye.json]

With the CNN (eye.json), the runner plays with what the CNN tells, mistakes included; the programmed player still knows the truth.
"""

import sys
import time

import numpy as np
from numba import njit, prange

from brain import Linear, NeuralNetwork, Tensor, load_model
from Core.activation import log_sigmoid, sigmoid, tanh
from Core.optimizer import Adam, clip_grad_norm, cosine_decay
from Core.tensor import stack
from bullseye_fast import Fast
from bullseye_teacher import teach
from bullseye_together import look, together
from games.bullseye import BEGUN, DONE, LEG, OVER, S, SAFE, UP, X, Y, YAW, Z
from games.bullseye_camera import COLUMNS, ROWS
from games.bullseye_senses import ACTIONS, MIRROR, OUT_SIGNS, SEEN, SIGNS, act, feel
from train_bullseye import HISTORY, MEMORY, NONE, trials, truth, whole
from train_bullseye_eye import pool, read
from train_highway import GATES, think

HALF = MEMORY // 2
LONG = 48  # decisions in a lesson
JUMPS = 6.0  # how much a missed jump counts next to one too many: at 2, it walked into the holes
WARM = 8  # those that only put the memory in place: it was written by an older network


@njit(parallel=True)
def play(gates, out, picks, draws, courses, limit, teacher, noise, seed):
    """Plays the courses. teacher: how often the programmed player has the keys, for a second at a time."""
    boxes, legs, targets, counts, longs, marks = courses
    many = len(picks)
    seen, told, memories = np.zeros((many, limit, SEEN)), np.zeros((many, limit, ACTIONS)), np.zeros((many, limit, MEMORY))
    ends = np.zeros(many, np.int64)
    for i in prange(many):
        np.random.seed(seed + i)
        k = picks[i]
        b, l, t = counts[k, 0], counts[k, 1], counts[k, 2]
        player, m = np.zeros(18), marks[k, draws[i], :t].copy()
        player[2], player[S], player[12], player[BEGUN] = -1, 1, 1, 1
        memory, action, lead = np.zeros(MEMORY), np.zeros(ACTIONS), True
        best, since = 0.0, 0
        for step in range(limit):
            if step % 20 == 0:
                lead = np.random.random() < teacher
            now = seen[i, step]
            truth(player, m, boxes[k, :b], targets[k, :t], now)
            teach(player, boxes[k, :b], legs[k, :l], counts[k, 3] + counts[k, 4], now, told[i, step])
            for n in range(SEEN - 5):
                now[n] += noise * np.random.normal()
            memories[i, step] = memory
            think(gates, out, now, memory, action)
            act(player, m, boxes[k, :b], legs[k, :l], targets[k, :t], longs[k], told[i, step].copy() if lead else action)
            ends[i] = step + 1
            if player[S] > best + 0.5:
                best, since = player[S], step
            if player[DONE] or step - since > 120:  # stuck: nothing more to learn there
                break
    return seen, told, memories, ends


@njit(parallel=True)
def follow(gates, out, players, marks, picks, courses, answers, lead, action, seen, told, memory):
    """One decision of every run, from what the CNN answered."""
    boxes, legs, targets, counts, longs, _ = courses
    for i in prange(len(players)):
        k, true, own = picks[i], np.zeros(SEEN), np.zeros(ACTIONS)
        b, l, t = counts[k, 0], counts[k, 1], counts[k, 2]
        read(answers[i], seen[i])
        feel(players[i], seen[i])
        truth(players[i], marks[i, :t], boxes[k, :b], targets[k, :t], true)
        teach(players[i], boxes[k, :b], legs[k, :l], counts[k, 3] + counts[k, 4], true, told[i])
        think(gates, out, seen[i], memory[i], own)
        action[i] = told[i] if lead[i] else own
        act(players[i], marks[i, :t], boxes[k, :b], legs[k, :l], targets[k, :t], longs[k], action[i].copy())


def play_seen(eye, gates, out, picks, draws, courses, limit, teacher, rng):
    """As play(), but the runner only knows what the CNN tells."""
    eye, many = Fast(eye), len(picks)
    seen, told, memories = np.zeros((many, limit, SEEN)), np.zeros((many, limit, ACTIONS)), np.zeros((many, limit, MEMORY))
    ends, alive = np.zeros(many, int), np.arange(many)
    players, marks = np.zeros((many, 18)), courses[5][picks, draws].copy()
    players[:, 2], players[:, S], players[:, 12], players[:, BEGUN] = -1, 1, 1, 1
    boxes, legs, targets, counts, _, _ = courses
    for i in np.flatnonzero(rng.random(many) < 0.6):  # not always from the start, or the end of a course is hardly ever seen
        k = picks[i]
        n = rng.integers(counts[k, 1])
        s, x, y, z, way, start = legs[k, n, :6]
        at = start + 0.8
        ax, az = ((0, -1), (1, 0), (0, 1), (-1, 0))[int(way)]
        players[i, [X, Y, Z, LEG, S, SAFE, YAW]] = x + ax * at, y, z + az * at, n, s + at, s + at, (0, -np.pi / 2, np.pi, np.pi / 2)[int(way)]
        gone = targets[k, :, 0] < s + at - 4
        marks[i, gone, UP], marks[i, gone, OVER] = 140, 1
    memory, best, since = np.zeros((many, MEMORY)), players[:, S].copy(), np.zeros(many, int)
    lead = np.ones(many, bool)
    for step in range(limit):
        if step % 20 == 0:
            lead = rng.random(many) < teacher
        some, m, now, say, own = players[alive], marks[alive], np.zeros((len(alive), SEEN)), np.zeros((len(alive), ACTIONS)), memory[alive]
        pictures = np.zeros((len(alive), 4, ROWS, COLUMNS))
        look(some, m, courses, picks[alive], pictures)
        memories[alive, step] = own
        follow(gates, out, some, m, picks[alive], courses, eye.look(pictures), lead[alive], np.zeros((len(alive), ACTIONS)), now, say, own)
        players[alive], marks[alive], memory[alive], seen[alive, step], told[alive, step], ends[alive] = some, m, own, now, say, step + 1
        far = players[:, S] > best + 0.5
        best[far], since[far] = players[far, S], step
        alive = alive[(players[alive, DONE] == 0) & (step - since[alive] <= 120)]  # stuck: nothing more to learn there
        if not len(alive):
            break
    return seen, told, memories, ends


class Runner:
    """The runner of train_bullseye.py, that can learn step by step: one half of the memory, played twice, the second time in a mirror."""

    def __init__(self):
        self.gates = [Linear(SEEN + MEMORY, HALF) for _ in range(GATES)]
        self.last = Linear(HALF, ACTIONS)

    def parameters(self):
        return [p for layer in (*self.gates, self.last) for p in layer.parameters()]

    def genome(self):
        flat = NeuralNetwork([*self.gates, self.last])
        return np.concatenate([p.data.ravel() for p in flat.parameters()])

    def load(self, genome):
        at = 0
        for p in self.parameters():
            p.data[:] = genome[at : at + p.data.size].reshape(p.shape)
            at += p.data.size

    def lesson(self, seen, memories):
        """seen: (time, samples, SEEN). The answers before tanh, at every step."""
        many = seen.shape[1]
        both = np.concatenate([seen, seen[:, :, MIRROR] * SIGNS], 1)
        own = Tensor(np.concatenate([memories[:, :HALF], memories[:, HALF:]]))
        outs = []
        for now in both:
            other = own.reshape(2, many, HALF)[::-1].reshape(2 * many, HALF)

            def gate(g, a, b):
                weight, bias = self.gates[g].weight, self.gates[g].bias
                return Tensor(now) @ weight[:SEEN] + a @ weight[SEEN : SEEN + HALF] + b @ weight[SEEN + HALF :] + bias

            update, reset = sigmoid(gate(0, own, other)), sigmoid(gate(1, own, other))
            twin = reset.reshape(2, many, HALF)[::-1].reshape(2 * many, HALF)
            own = own + update * (tanh(gate(2, own * reset, other * twin)) - own)
            sides = (own @ self.last.weight).reshape(2, many, ACTIONS)
            outs.append(sides[0] + sides[1] * OUT_SIGNS + self.last.bias * (OUT_SIGNS > 0))
        return stack(outs)


def train(seed=0, rounds=400, start=None, eye=None, runs=48, limit=900, batch=96, lessons=100, rate=0.005, log=10):
    rng = np.random.default_rng(seed)
    np.random.seed(seed)
    courses, test = pool(5_000_000 * (seed + 1), 400, 40), pool(800_000, 100, 8)
    runner = Runner()
    if start is not None:
        runner.load(start)
    optimizer, begun, losses, kept = Adam(runner.parameters(), rate), time.time(), [], []
    for turn in range(rounds + 1):
        gates, outs = whole(runner.genome())
        if turn % log == 0:
            marks = together(eye, runner.genome(), test, np.arange(32), test[5][:32, 0].copy(), 1200)[0] if eye else trials(gates, outs, np.arange(100), np.zeros(100, int), test, 1200, 0.02, 1.0, 0.0, NONE)[0]
            print(f"{turn:4} loss {np.mean(losses[-50:] or [0]):.3f}", *(f"{name} {value:.2f}" for name, value in zip(("total", "time", "missed", "wrong", "wide", "way", "falls"), marks.mean(0))),
                  f"finished {(marks[:, 5] == 1).mean():.2f} {time.time() - begun:.0f}s", flush=True)
            if eye:  # the five courses of the website, 8 times each
                known = together(eye, runner.genome(), test, np.arange(100, 140), test[5][100:, 0].copy(), 1800)[0]
                print("     known courses:", *(f"{known[k::5, 0].mean():.0f} s {(known[k::5, 5] == 1).mean():.2f}" for k in range(5)), flush=True)
            np.savez(HISTORY / f"copy-{seed}-{turn:04}.npz", genome=runner.genome())
        optimizer.lr = cosine_decay(turn, rounds, rate, rate / 30)
        picks, draws, teacher = rng.integers(0, 600, runs), rng.integers(0, 3, runs), min(1.0, max(0.3, 0.6 - turn / 50))
        if eye:
            seen, told, memories, ends = play_seen(eye, gates[0], outs[0], picks, draws, courses, limit, teacher, rng)
        else:
            seen, told, memories, ends = play(gates[0], outs[0], picks, draws, courses, limit, teacher, 0.02, int(rng.integers(1 << 30)))
        for i in range(runs):
            for at in range(int(rng.integers(LONG)), ends[i] - LONG, LONG):
                kept.append((seen[i, at : at + LONG].copy(), told[i, at : at + LONG].copy(), memories[i, at].copy()))
        del kept[:-5000]  # what was learned a while ago is repeated too
        for _ in range(lessons):
            now, want, before = (np.stack(part) for part in zip(*(kept[k] for k in rng.integers(0, len(kept), batch))))
            now, want = now.swapaxes(0, 1), want.swapaxes(0, 1)
            answers, want = runner.lesson(now, before)[WARM:], want[WARM:]
            told_now, answer = want[:, :, :4], tanh(answers[:, :, :4])
            walk = answer[:, :, :2] - told_now[:, :, :2]
            turn_by = answer[:, :, 2:] * answer[:, :, 2:].abs() - told_now[:, :, 2:] * abs(told_now[:, :, 2:])  # as act() does
            push = (want[:, :, 4:] > 0).astype(float)
            press = answers[:, :, 4:] * 2  # as tanh above zero
            loss = (walk * walk).mean() + 10 * (turn_by * turn_by).mean() - ((log_sigmoid(press) * push * np.array([JUMPS, 3.0]) + log_sigmoid(-press) * (want[:, :, 4:] < 0))).mean()
            optimizer.zero_grad()
            loss.backward()
            clip_grad_norm(runner.parameters(), 1.0)
            optimizer.step()
            losses.append(float(loss.data))


if __name__ == "__main__":
    train(int(sys.argv[1]), int(sys.argv[2]), np.load(sys.argv[3])["genome"] if len(sys.argv) > 3 else None, load_model(sys.argv[4]) if len(sys.argv) > 4 else None, rate=float(sys.argv[5]) if len(sys.argv) > 5 else 0.005)
