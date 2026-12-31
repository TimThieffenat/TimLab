"""The driver of Highway learns from each decision. Evolution only looks at the distance at the end of a run; here, a critic
guesses how far Zoom should still go from each moment, and the driver is corrected on every decision that turned out better
or worse than expected (PPO, a policy gradient). The critic sees the whole road, and is thrown away after the training.
The driver, a GRU, only gets what the camera could tell, with the mistakes that the CNN really makes.

    python3 train_highway_ppo.py <name> <minutes> <mistakes.npy> [start.npz]
"""

import argparse
import gc
import multiprocessing
import time

import numpy as np
from numba import njit, prange

from brain import Linear, NeuralNetwork, Tensor, relu
from Core.optimizer import Adam, clip_grad_norm
from Core.activation import tanh
from Core.recurrent import GRU
from games.highway import (
    ACTIONS, DT, KM_PER_TILE, LANES, MIRROR, OUT_SIGNS, SEEN, SIGNS, VEHICLES, advance, begin, beside, crowd, feel, truth,
)
from train_highway import HISTORY, NONE, whole

SMOOTH, SWITCHES = [0, 1, 5], [2, 3, 4, 6]  # steer, gas and the sides push a little or a lot. The jump and the others are on or off
HOLD = 3  # each decision lasts three steps, 0.15 seconds: a try has time to show what it is worth
PAST = 8  # moments kept, one every four decisions
NEXT = 3  # vehicles of each lane that the critic sees
VIEW = 9 + 4 * LANES * NEXT


@njit
def survey(car, traffic, view):
    """What the critic sees: Zoom, and the next vehicles of each lane, exactly where they are."""
    view[:] = 0
    view[:8] = car
    view[2] = 0
    view[5] = car[5] / 24
    view[8] = crowd(car[2])
    for lane in range(LANES):
        last = -1e9
        for n in range(NEXT):
            best, near = -1, 0.0
            for i in range(VEHICLES):
                t = traffic[i]
                far = t[1] + t[3] / 2 - car[2] + 0.6
                if t[7] and far > max(0.0, last) and abs(t[5] - (lane - 1.5)) < 0.1 and (best < 0 or far < near):
                    best, near = i, far
            k = 9 + 4 * (lane * NEXT + n)
            if best < 0:
                break
            t, last = traffic[best], near
            view[k] = 1 / (1 + max(0.0, t[1] - t[3] / 2 - car[2] - 0.6) / 6)
            view[k + 1] = (car[5] - t[2]) / 10
            view[k + 2] = t[0] - (lane - 1.5)
            view[k + 3] = 1.0 if t[4] > 0.5 else 0.5


@njit(parallel=True)
def look(cars, traffics, mistakes, clocks, seen, views, mirror=True, oracle=False):
    for n in prange(len(cars)):
        v = np.zeros(VIEW)
        survey(cars[n], traffics[n], v)
        views[n] = v
        if oracle:
            seen[n] = v
            continue
        s = np.zeros(SEEN)
        truth(cars[n], traffics[n], s)
        feel(cars[n], s)
        beside(cars[n], traffics[n], s)
        for k in range(8):
            s[k] = min(1.0, max(0.0, s[k] + mistakes[clocks[n] % len(mistakes), k]))
        seen[n] = s[MIRROR] * SIGNS if mirror and n % 2 else s  # one car in two drives in a mirror, so that no side is a favorite


@njit(parallel=True)
def move(cars, traffics, roads, clocks, actions, rewards, ended, seeds, firsts, mirror=True, begins=True):
    for n in prange(len(cars)):
        a = np.tanh(actions[n].astype(np.float64))
        if mirror and n % 2:
            a = a * OUT_SIGNS
        before = cars[n, 2]
        for _ in range(HOLD):
            advance(cars[n], traffics[n], roads[n], a)
            clocks[n] += 1
            if roads[n, 3]:
                break
        rewards[n] = (cars[n, 2] - before) * 0.05
        ended[n] = roads[n, 3]
        if begins and roads[n, 3]:
            begin(cars[n], traffics[n], roads[n], seeds[n], firsts[n])
            clocks[n] = seeds[n]


@njit(fastmath=True, parallel=True)
def remember(gates, out, seen, memory, mean):
    """think() of train_highway.py for many cars at once, without the last tanh."""
    size, inputs = memory.shape[1], seen.shape[1]
    for c in prange(len(seen)):
        sums = np.zeros((3, size), np.float32)
        for g in range(3):
            total = sums[g]
            total[:] = gates[g, inputs + size]
            for i in range(inputs + size):
                value = seen[c, i] if i < inputs else memory[c, i - inputs]
                if g == 2 and i >= inputs:
                    value *= sums[1, i - inputs]
                for j in range(size):
                    total[j] += gates[g, i, j] * value
            for j in range(size):
                total[j] = np.tanh(total[j]) if g == 2 else 1 / (1 + np.exp(-total[j]))
        for j in range(size):
            memory[c, j] += sums[0, j] * (sums[2, j] - memory[c, j])
        for k in range(mean.shape[1]):
            mean[c, k] = out[k, size]
            for j in range(size):
                mean[c, k] += out[k, j] * memory[c, j]


ONE, HALF, MINUS = np.float32(1), np.float32(0.5), np.float32(-1)


def recall(gru, x, memory):
    """gru.step(), with numbers half as long: twice as fast, and precise enough to learn."""
    update = tanh((gru.update_input(x) + gru.update_memory(memory)) * HALF) * HALF + HALF
    reset = tanh((gru.reset_input(x) + gru.reset_memory(memory)) * HALF) * HALF + HALF
    new = tanh(gru.new_input(x) + gru.new_memory(reset * memory))
    return memory + update * (new + memory * MINUS)


def measure(gates, out, mistakes, oracle=False, cars=256, limit=6000):
    """How far it goes before the crash, on new roads, without the random moves of the training."""
    gates, out = gates.astype(np.float32), out.astype(np.float32)
    car, traffic, road = np.zeros((cars, 8)), np.zeros((cars, VEHICLES, 8)), np.zeros((cars, 4))
    for n in range(cars):
        begin(car[n], traffic[n], road[n], 5000 + n, 0.0)
    clocks, far, steps = np.arange(cars) * 137, np.zeros(cars), np.zeros(cars)
    seen, view = np.zeros((cars, gates.shape[1] - gates.shape[2] - 1), np.float32), np.zeros((cars, VIEW), np.float32)
    memory, mean = np.zeros((cars, gates.shape[2]), np.float32), np.zeros((cars, ACTIONS), np.float32)
    rewards, ended, use, zero = np.zeros(cars, np.float32), np.zeros(cars, np.float32), np.zeros(4), np.zeros(cars)
    going, jumps = np.ones(cars, bool), 0
    for _ in range(limit // HOLD):
        look(car, traffic, mistakes, clocks, seen, view, False, oracle)
        remember(gates, out, seen, memory, mean)
        far[going], steps[going] = car[going, 2], steps[going] + 1
        a = np.tanh(mean[going]) * (car[going, 6:7] > 0)
        jumps += ((a[:, 2] > 0) & (car[going, 1] <= 0) & (car[going, 7] <= 0) & (car[going, 6] >= 0.2)).sum()
        use += [np.maximum(0, a[:, 3]).sum(), np.maximum(0, a[:, 4]).sum(), np.abs(a[:, 5]).sum(), np.maximum(0, a[:, 6]).sum()]
        move(car, traffic, road, clocks, mean, rewards, ended, np.arange(cars) + 1, zero, False)
        going &= ended == 0
        if not going.any():
            break
    km = far * KM_PER_TILE
    return (f"km {km.mean():5.2f} median {np.median(km):5.2f} seconds {steps.mean() * DT * HOLD:5.1f} km/h {km.sum() / (steps.sum() * DT * HOLD / 3600):4.0f} "
            f"jumps/min {jumps / (steps.sum() * DT * HOLD / 60):4.1f} thrusters {(use / steps.sum()).round(2)}")


@njit(fastmath=True)
def correct(gates, out, drift, seen, acts, fresh, returned, first, chances, better, some, clip, entropy):
    """The gradient of PPO, back through time. NeuroTrain gives the same one (see test_highway.py), ten times slower:
    it builds a graph of each small operation. Returns the gradients of the gates, the last layer and the drift."""
    S, size, inputs = len(seen), first.shape[1], seen.shape[2]
    dg, do, dd, moved = np.zeros_like(gates), np.zeros_like(out), np.zeros_like(drift), 0.0
    each = np.float32(1 / (S * len(some)))
    fed, z, r, n = np.zeros((S, inputs + size + 1), np.float32), np.zeros((S, size), np.float32), np.zeros((S, size), np.float32), np.zeros((S, size), np.float32)
    h, after, wrong = np.zeros((S + 1, size), np.float32), np.zeros((S, size), np.float32), np.zeros((S, ACTIONS), np.float32)
    sums = np.zeros((3, size), np.float32)
    small, to_reset, to_memory = np.zeros((3, size), np.float32), np.zeros(size, np.float32), np.zeros(size, np.float32)
    for c in some:
        h[0] = first[c]
        for t in range(S):
            if fresh[t, c]:
                h[t] = returned[t, c]
            fed[t, :inputs], fed[t, inputs:-1], fed[t, -1] = seen[t, c], h[t], 1
            for g in range(3):
                total = sums[g]
                total[:] = 0
                for i in range(inputs + size + 1):
                    value = fed[t, i]
                    if g == 2 and inputs <= i < inputs + size:
                        value *= r[t, i - inputs]
                    row = gates[g, i]
                    for j in range(size):
                        total[j] += row[j] * value
                if g == 1:
                    for j in range(size):
                        r[t, j] = 1 / (1 + np.exp(-total[j]))
            for j in range(size):
                z[t, j], n[t, j] = 1 / (1 + np.exp(-sums[0, j])), np.tanh(sums[2, j])
                h[t + 1, j] = after[t, j] = h[t, j] + z[t, j] * (n[t, j] - h[t, j])  # a crash replaces h[t + 1], not after[t]
            chance = np.float32(0)
            for k in range(ACTIONS):
                told = out[k, size]
                for j in range(size):
                    told += out[k, j] * after[t, j]
                if k in (0, 1, 5):
                    d = 0 if k == 0 else 1 if k == 1 else 2
                    off = (acts[t, c, k] - told) * np.exp(-drift[d])
                    chance += -0.5 * off * off - drift[d]
                    wrong[t, k] = off
                else:
                    told = min(np.float32(12), max(np.float32(-12), told))
                    on = acts[t, c, k] > 0
                    chance -= np.log(1 + np.exp(-told if on else told))
                    wrong[t, k] = told
            ratio, b = np.exp(chance - chances[t, c]), better[t, c]
            moved += ratio - 1 - (chance - chances[t, c])
            push = 0 if (ratio > 1 + clip and b > 0) or (ratio < 1 - clip and b < 0) else -ratio * b * each  # no more gain past the clip
            for k in range(ACTIONS):
                if k in (0, 1, 5):
                    d = 0 if k == 0 else 1 if k == 1 else 2
                    off = wrong[t, k]
                    wrong[t, k] = push * off * np.exp(-drift[d])
                    dd[d] += push * (off * off - 1)
                else:
                    told = wrong[t, k]
                    p = 1 / (1 + np.exp(-told))
                    wrong[t, k] = push * ((acts[t, c, k] > 0) - p) + entropy * each * told * p * (1 - p)
        back = np.zeros(size, np.float32)
        for t in range(S - 1, -1, -1):
            for k in range(ACTIONS):
                w = wrong[t, k]
                do[k, size] += w
                for j in range(size):
                    do[k, j] += w * after[t, j]
                    back[j] += w * out[k, j]
            for j in range(size):
                small[2, j] = back[j] * z[t, j] * (1 - n[t, j] * n[t, j])
                small[0, j] = back[j] * (n[t, j] - h[t, j]) * z[t, j] * (1 - z[t, j])
                back[j] *= 1 - z[t, j]
            for i in range(size):
                a, b = np.float32(0), np.float32(0)
                for j in range(size):
                    a += gates[2, inputs + i, j] * small[2, j]
                    b += gates[0, inputs + i, j] * small[0, j]
                to_reset[i] = a
                back[i] += a * r[t, i] + b
            for i in range(size):
                small[1, i] = to_reset[i] * h[t, i] * r[t, i] * (1 - r[t, i])
            for i in range(size):
                a = np.float32(0)
                for j in range(size):
                    a += gates[1, inputs + i, j] * small[1, j]
                back[i] += a
            for g in range(3):
                for i in range(inputs + size + 1):
                    value = fed[t, i]
                    if g == 2 and inputs <= i < inputs + size:
                        value *= r[t, i - inputs]
                    row = dg[g, i]
                    for j in range(size):
                        row[j] += value * small[g, j]
            if fresh[t, c]:
                back[:] = 0
    dd -= entropy
    return dg, do, dd, moved * each


def spread_out(gates, out, drift, inputs, memory):
    """The gradients, in the order and the shapes of the layers of NeuroTrain."""
    for g in gates:
        yield g[:inputs]
        yield g[-1]
        yield g[inputs:-1]
    yield out[:, :-1].T
    yield out[:, -1]
    yield drift


def weights(gru, head):
    """The layers of NeuroTrain, in the shape that think() and the website read: [gate, from, to], and the last layer."""
    pairs = (gru.update_input, gru.update_memory), (gru.reset_input, gru.reset_memory), (gru.new_input, gru.new_memory)
    gates = np.stack([np.concatenate([a.weight.data, b.weight.data, a.bias.data.reshape(1, -1)]) for a, b in pairs])
    return np.ascontiguousarray(gates), np.ascontiguousarray(np.concatenate([head.weight.data, head.bias.data.reshape(1, -1)]).T)


def load(gru, head, gates, out):
    pairs = (gru.update_input, gru.update_memory), (gru.reset_input, gru.reset_memory), (gru.new_input, gru.new_memory)
    for (a, b), g in zip(pairs, gates):
        a.weight.data[:], b.weight.data[:] = g[: len(a.weight)], g[len(a.weight) : -1]
        a.bias.data[...] = g[-1].reshape(a.bias.data.shape)
    head.weight.data[:] = out[:, :-1].T
    head.bias.data[...] = out[:, -1].reshape(head.bias.data.shape)


def agree(parameters, team):
    """Several processes learn together: each one brings its own runs, and all of them follow the average of the gradients."""
    me, board, barrier = team
    flat = np.concatenate([p.grad.ravel() for p in parameters])
    board[me, : len(flat)] = flat
    barrier.wait()
    flat = board[:, : len(flat)].mean(0)
    barrier.wait()
    place = 0
    for p in parameters:
        p.grad = flat[place : place + p.data.size].reshape(p.data.shape)
        place += p.data.size


def train(name, minutes, mistakes=NONE, start=None, memory=32, cars=2048, length=64, gamma=0.985, trace=0.93, rate=1e-3,
          epochs=3, parts=4, clip=0.2, wander=0.5, seed=0, log=20, entropy=0.003, eager=-0.5, again=0.7, resume=None, team=None, oracle=False, plain=False, least=0.05, reserve=0.0, soften=1.0):
    inputs = VIEW if oracle else SEEN
    me, count = (team[0], len(team[1])) if team else (0, 1)
    np.random.seed(seed)  # the same first weights in every process, then other roads
    rng = np.random.default_rng([seed, me])
    gru, head = GRU(inputs, memory), Linear(memory, ACTIONS)
    head.weight.data *= 0.1
    head.bias.data[...] = np.array([0, 1, eager, eager - 0.5, -1, 0, -1.5]).reshape(head.bias.data.shape)
    critic = NeuralNetwork().add(Linear(VIEW, 128)).add(relu).add(Linear(128, 128)).add(relu).add(Linear(128, 1))
    if start is not None:
        load(gru, head, *start)
        head.weight.data[:, SWITCHES] /= soften  # less sure of itself: it tries the other choice more often
        head.bias.data.reshape(-1)[SWITCHES] /= soften
    if plain:  # no memory: the gates are stuck, each moment replaces the one before
        gates, out = weights(gru, head)
        gates[:2], gates[:2, -1] = 0, np.array([[40], [-40]])
        load(gru, head, gates, out)
    drift = Tensor(np.full(len(SMOOTH), np.log(wander)), requires_grad=True)
    driver = gru.parameters() + head.parameters() + [drift]
    judge = list(critic.parameters())
    for p in driver + judge:
        p.data = p.data.astype(np.float32)
    if resume is not None:
        drift.data[:] = resume["drift"]
        for i, p in enumerate(judge):
            p.data[...] = resume[f"judge{i}"]
    steer, value_step = Adam(driver, rate), Adam(judge, rate)

    C, S = cars, length
    car, traffic, road = np.zeros((C, 8)), np.zeros((C, VEHICLES, 8)), np.zeros((C, 4))
    clocks = rng.integers(0, len(mistakes), C)
    place = lambda: np.where(rng.random(C) < 0.5, 0.0, rng.uniform(0, 2000, C))
    seeds, firsts = rng.integers(1, 2**31 - 2, C), place()
    for n in range(C):
        begin(car[n], traffic[n], road[n], seeds[n], firsts[n])
    hold = np.zeros((C, memory), np.float32)
    f = lambda *shape: np.zeros(shape, np.float32)
    seen, views, acts, chances, rewards, ended, fresh = f(S, C, inputs), f(S + 1, C, VIEW), f(S, C, ACTIONS), f(S, C), f(S, C), f(S, C), f(S, C)
    mean, extra, born = f(C, ACTIONS), f(C, inputs), f(C)
    back, returned, moment = f(C, memory), f(S, C, memory), 0
    past = [np.repeat(now[None], PAST, 0) for now in (car, traffic, road, clocks, hold)]
    HISTORY.mkdir(parents=True, exist_ok=True)
    begun, turn = time.time(), 0
    gc.disable()
    gc.freeze()
    while True:
        share = min(1.0, (time.time() - begun) / 60 / minutes)
        if team:  # the clock of the first process counts
            team[1][me, 0] = share
            team[2].wait()
            share = float(team[1][0, 0])
            team[2].wait()
        if me == 0 and (turn % log == 0 or share >= 1):
            gates, out = (w.astype(np.float64) for w in weights(gru, head))
            out[SWITCHES] *= 4  # in the game: all or nothing
            print(f"{name} {turn:5} {turn * C * S * count / 1e6:6.1f}M {measure(gates, out, mistakes, oracle)} | "
                  f"{time.time() - begun:.0f}s wander {np.exp(drift.data).round(2)}", flush=True)
            np.savez(HISTORY / f"ppo-{name}-{turn:05}.npz", gates=gates, out=out, drift=drift.data, **{f"judge{i}": p.data for i, p in enumerate(judge)})
        if share >= 1:
            return
        steer.lr = value_step.lr = rate * (1 - 0.9 * share)
        first = hold.copy()
        gates, out = weights(gru, head)
        spread = np.exp(drift.data)
        for t in range(S):
            look(car, traffic, mistakes, clocks, seen[t], views[t], not oracle, oracle)
            fresh[t], returned[t] = born, back
            hold[born > 0] = back[born > 0]
            if t % 4 == 0:
                moment = (moment + 1) % PAST
                for kept, now in zip(past, (car, traffic, road, clocks, hold)):
                    kept[moment] = now
            remember(gates, out, seen[t], hold, mean)
            noise = rng.standard_normal((C, len(SMOOTH)), np.float32)
            acts[t][:, SMOOTH] = mean[:, SMOOTH] + noise * spread
            on = rng.random((C, len(SWITCHES)), np.float32) < 1 / (1 + np.exp(-mean[:, SWITCHES]))
            acts[t][:, SWITCHES] = np.where(on, 9, -9)
            chances[t] = -0.5 * (noise**2).sum(1) - drift.data.sum() - np.logaddexp(0, np.where(on, -1, 1) * mean[:, SWITCHES]).sum(1)
            move(car, traffic, road, clocks, acts[t], rewards[t], ended[t], seeds, firsts, not oracle, False)
            if reserve:  # an empty tank costs a little, then nothing at the end: only the distance counts
                rewards[t] -= reserve * max(0, 1 - 1.5 * share) * np.maximum(0, 1 - car[:, 6] / 0.3) * (1 - ended[t])
            born = ended[t].copy()
            for n in np.flatnonzero(born):
                if rng.random() < again:  # back to a moment before the crash, to try something else
                    k = (moment - rng.integers(2, PAST)) % PAST
                    car[n], traffic[n], road[n], clocks[n], back[n] = past[0][k, n], past[1][k, n], past[2][k, n], past[3][k, n], past[4][k, n]
                    for kept in past:
                        kept[:, n] = kept[k, n]
                else:
                    begin(car[n], traffic[n], road[n], rng.integers(1, 2**31 - 2), place()[0])
                    clocks[n], back[n] = rng.integers(0, len(mistakes)), 0
                    for kept, now in zip(past, (car, traffic, road, clocks, back)):
                        kept[:, n] = now[n]
        look(car, traffic, mistakes, clocks.copy(), extra, views[S], not oracle, oracle)

        guess = critic.forward(Tensor(views.reshape(-1, VIEW))).numpy().reshape(S + 1, C)
        gain, later = f(S, C), 0
        for t in range(S - 1, -1, -1):
            on = 1 - ended[t]
            later = rewards[t] + gamma * guess[t + 1] * on - guess[t] + gamma * trace * on * later
            gain[t] = later
        target = gain + guess[:-1]
        better = (gain - gain.mean()) / (gain.std() + 1e-6)

        known = 1 - gain.var() / (target.var() + 1e-6)  # how much of what comes next the critic guesses
        moved = []
        for _ in range(epochs):
            for some in np.array_split(rng.permutation(C), parts):
                gates, out = weights(gru, head)
                found = correct(gates, out, drift.data, seen, acts, fresh, returned, first, chances, better, some, clip, entropy * (1 - share))
                for p, g in zip(driver, spread_out(*found[:3], inputs, memory)):
                    p.grad = g
                moved.append(found[3])
                if team:
                    agree(driver, team)
                clip_grad_norm(driver, 0.5)
                steer.step()
                np.clip(drift.data, np.log(least), 0, out=drift.data)  # it never stops trying other things
            order = rng.permutation(S * C)
            allv, allt = views[:S].reshape(-1, VIEW), target.ravel()
            for n, some in enumerate(np.array_split(order, 16)):
                off = critic.forward(Tensor(allv[some])).reshape(-1) + allt[some] * MINUS
                value_step.zero_grad()
                (off * off).mean().backward()
                if team:
                    agree(judge, team)
                clip_grad_norm(judge, 1.0)
                value_step.step()
                if n % 8 == 7:
                    del off
                    gc.collect()  # the steps of the critic hold on to each other: without this, they fill the memory
        turn += 1
        if me == 0 and turn % log == 0:
            print(f"    critic {known:.2f} moved {np.mean(moved):.4f} last {np.mean(moved[-8:]):.4f} ", end="")
        if me == 0 and turn in (1, 2, 3, 4):
            print(turn, f"{time.time() - begun:.1f}s", flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("name"), p.add_argument("minutes", type=float), p.add_argument("mistakes")
    p.add_argument("--start"), p.add_argument("--oracle", action="store_true"), p.add_argument("--plain", action="store_true")
    for key, kind in dict(memory=int, cars=int, length=int, gamma=float, rate=float, wander=float, seed=int, epochs=int, log=int, entropy=float, together=int, parts=int, trace=float, eager=float, again=float, least=float, reserve=float, soften=float).items():
        p.add_argument("--" + key, type=kind)
    given = {k: v for k, v in vars(p.parse_args()).items() if v is not None}
    if "start" in given:
        file = dict(np.load(given["start"]))
        given["resume"] = file if "drift" in file else None
        file["out"][SWITCHES] /= 4
        given["start"] = (file["gates"], file["out"]) if "gates" in file else (lambda g, o: (g[0], o[0]))(*whole(file["genome"]))
    given["mistakes"] = NONE if given["mistakes"] == "none" else np.load(given["mistakes"])
    many = given.pop("together", 1)
    if many == 1:
        train(**given)
    else:
        given["cars"] = given.get("cars", 2048) // many
        ctx = multiprocessing.get_context("fork")
        board = np.frombuffer(ctx.RawArray("f", many * 60000), np.float32).reshape(many, -1)
        barrier = ctx.Barrier(many)
        crew = [ctx.Process(target=train, kwargs=dict(given, team=(n, board, barrier))) for n in range(many)]
        for p in crew:
            p.start()
        for p in crew:
            p.join()
