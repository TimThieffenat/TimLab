---
title: Snake
summary: "Slink the snake learns to fill the whole board without dying."
ai: ["Neural network", "Evolution strategy"]
kind: AI
order: 1
demo: snake
drawings: # one for each title below, from src/home/scenes/story/
  - scene: sight
    label: "A circle of lit cells around the head of a snake grows from 1 cell to the whole board."
  - scene: strategy
    label: "A white ball climbs a hill. At each step, twelve copies leave in pairs on opposite sides of it, the higher half light up, and the ball moves toward them."
  - scene: reach
    label: "Six bars, one for each sight, from 1 cell to the whole board: 69, 84, 88, 88, 122 and 141 apples. The last one reaches the line that marks a full board."
  - scene: trapped
    label: "A snake turns inward in a spiral until no free cell is left around its head."
---

Nobody explained the rules to Slink. Choose how far it sees, how big its network is and how long it trained, then watch it play or take its place.

## What it sees

Eighteen numbers. For each of its three moves: whether it is deadly, whether it leads to the apple, whether it leaves a way out, and how much room is left behind it. Then the direction of the apple, its own length and its hunger. All of this comes only from what is within its sight: 1, 2, 3, 5 or 10 cells around its head, or the whole board. The direction of the apple is always known.

## Two hundred generations

The neural network is small: one or two hidden layers of 8 to 64 neurons, as you choose, built and trained with [NeuroTrain](../../engine-room/). In each generation, 64 slightly different copies of it play the same 16 games, and it moves toward the ones that did best. Filling the board is worth more than all the apples together, so the copies that win lead the way.

The training games are on boards of 8 by 8 and 12 by 12, and the network plays on the others without any new training. Each one was trained three times, and only the best is here. The average score under the choices comes from 300 games on a board of 12 by 12.

## What sight changes

With the whole board in sight, all six networks fill it in about 9 games out of 10 or more, and the best one in about 97 out of 100. With 10 cells, the best ones manage 3 games out of 4. With 5 cells or fewer, a full board is almost unheard of: they stop between 35 and 88 apples out of 141.

## Why it still loses

A snake that sees little locks itself inside its own body without seeing it coming. One that sees everything rarely does. When it loses, it usually starves: it has two moves per cell to find each apple, 288 on a board of 12 by 12, and it can end up going around in circles with the last apple just out of its loop.
