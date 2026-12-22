"""Trains an AI on a game (DQN) and saves a snapshot of its network at each checkpoint.

    python train.py snake
"""

import copy
import random
import sys
import time
from collections import deque

import numpy as np

from brain import ROOT, Tensor, average_score, best_action, load_game, new_model, save_checkpoint

from Core.loss import mse_loss  # from NeuroTrain, which brain makes importable
from Core.optimizer import Adam

GAMMA = 0.95
BATCH = 128
EXPLORATION = 150  # games before it almost stops playing at random


def main(name):
    module = load_game(name)
    random.seed(0)
    np.random.seed(0)
    folder = ROOT / "models" / name
    folder.mkdir(parents=True, exist_ok=True)

    model = new_model(module.Game(random.Random(0).random))
    target = copy.deepcopy(model)
    optimizer = Adam(model.parameters(), lr=0.001)
    memory = deque(maxlen=50_000)
    saved = {}
    steps = 0
    start = time.time()

    def checkpoint(games):
        score = average_score(module.Game, model)
        saved[games] = (copy.deepcopy(model), score)
        print(f"{games:5d} games: average score {score:.1f}", flush=True)

    checkpoint(0)
    for games in range(1, max(module.CHECKPOINTS) + 1):
        explore = max(0.01, 1 - games / EXPLORATION)
        game = module.Game(random.random)
        state = game.observe()
        while not game.done:
            action = random.randrange(game.actions) if random.random() < explore else best_action(model, state)
            reward = game.step(action)
            next_state = game.observe()
            memory.append((state, action, reward, next_state, game.done))
            state = next_state
            steps += 1
            if len(memory) < 1000:
                continue

            states, actions, rewards, nexts, dones = map(np.array, zip(*random.sample(memory, BATCH)))
            goal = rewards + GAMMA * target(Tensor(nexts)).numpy().max(axis=1) * ~dones
            predicted = model(Tensor(states))
            wanted = predicted.numpy().copy()
            wanted[np.arange(BATCH), actions] = goal
            optimizer.zero_grad()
            mse_loss(Tensor(wanted), predicted).backward()
            optimizer.step()
            if steps % 500 == 0:
                target = copy.deepcopy(model)
        if games in module.CHECKPOINTS:
            checkpoint(games)

    # Previous checkpoints are only replaced once training has finished.
    for old in folder.glob("*.json"):
        old.unlink()
    for games, (snapshot, score) in saved.items():
        save_checkpoint(folder / f"{games:05d}.json", snapshot, games, score)
    print(f"Done in {time.time() - start:.0f} s, {steps} moves played. Checkpoints in {folder}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python train.py <game>")
    main(sys.argv[1])
