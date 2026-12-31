---
title: Snake
summary: "Slink the snake learns to fill the whole board without dying."
ai: ["Neural network", "Evolution strategy"]
kind: AI
order: 1
demo: snake
family: neurons
parameters: 19
drawings: # one for each title below, from src/home/scenes/story/
  - scene: sight
    label: "A circle of lit cells around the head of a snake grows from 1 cell to the whole board."
  - scene: strategy
    label: "A white ball climbs a hill. At each step, twelve copies leave in pairs on opposite sides of it, the higher half light up, and the ball moves toward them."
  - scene: reach
    label: "Six bars, one for each sight, from 1 cell to the whole board: 75, 74, 88, 87, 121 and 141 apples. The last one reaches the line that marks a full board."
  - scene: trapped
    label: "A snake turns inward in a spiral until no free cell is left around its head."
---

Nobody explained the rules to Slink. Choose how far it sees and how long it trained, then watch it play or take its place.

## What it sees

Eighteen numbers. For each of its three moves: whether it is deadly, whether it leads to the apple, whether it leaves a way out, and how much room is left behind it. Then the direction of the apple, its own length and its hunger. All of this comes only from what is within its sight: 1, 2, 3, 5 or 10 cells around its head, or the whole board. The direction of the apple is always known.

## Two hundred generations

There are six neural networks, one for each sight, built and trained with [NeuroTrain](../../engine-room/). The one that sees the whole board could hardly be simpler: 19 numbers. Eighteen of them say how much each thing it sees counts for or against turning right, and the last one how much it likes to turn. Turning left uses the same numbers, as in a mirror, and going straight on always scores 0. The move with the highest score wins. With a shorter sight, that is not enough: the five other networks have a hidden layer of 32 neurons.

In each generation, 64 slightly different copies of a network play the same 16 games, and it moves toward the ones that did best. Filling the board is worth more than all the apples together, so the copies that win lead the way.

The training games are on boards of 8 by 8 and 12 by 12, and the network plays on the others without any new training. Each one was trained at least three times, and only the best is here. The average score under the choices comes from 300 games on a board of 12 by 12.

## What sight changes

With the whole board in sight, the snake fills it in about 96 games out of 100. With 10 cells, it manages 3 games out of 4. With 5 cells or fewer, a full board is almost unheard of: it stops between 74 and 88 apples out of 141, on average.

## Why it still loses

A snake that sees little locks itself inside its own body without seeing it coming. One that sees everything rarely does. When it loses, it usually starves: it has two moves per cell to find each apple, 288 on a board of 12 by 12, and it can end up going around in circles with the last apple just out of its loop.
