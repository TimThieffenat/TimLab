---
title: Snake
summary: An AI learns Snake from scratch. Choose how far it sees and watch it play, or take its place.
kind: AI
order: 1
demo: snake
drawings: # one for each title below, from src/home/scenes/story/
  - scene: sight
    label: "A circle of lit cells around the head of a snake grows from 1 cell to the whole board."
  - scene: values
    label: "A reward spreads from the apple over the board, higher and higher near it. A ball that wandered then climbs straight to the apple."
  - scene: reach
    label: "Six bars, one for each sight, from 1 cell to the whole board: 29, 29, 36, 45, 56 and 114 apples. A line marks a full board, 141."
  - scene: trapped
    label: "A snake turns inward in a spiral until no free cell is left around its head."
---

Nobody explained the rules to this AI. It earns a point when it eats an apple, loses one when it dies, and keeps trying.

## What it sees

Eighteen numbers. For each of its three moves: whether it is deadly, whether it leads to the apple, whether it leaves a way out, and how much room is left behind it. Then the direction of the apple, its own length and its hunger. All of this comes only from what is within its sight: 1, 2, 3, 5 or 10 cells around its head, or the whole board. The direction of the apple is always known.

## A thousand games

During training it first plays at random, then relies more and more on what it has learned. The method is called deep Q-learning (DQN). The neural network is small: one or two hidden layers of 8 to 64 neurons, as you choose, built with [NeuroTrain](../neurotrain/). Every network trained for 1,000 games on a board of 12 by 12, and plays on the others without any new training.

The average score shown under the choices comes from 100 games on that same board.

## What sight changes

With 1 cell of sight, the AI stops between 20 and 30 apples, whatever the size of its network. With 5 cells it reaches 40 to 45. With the whole board, the best ones pass 110 out of 141, and now and then fill the board.

## Why it still loses

A snake that sees little locks itself inside its own body without seeing it coming. One that sees everything rarely does: it mostly starves, going round in circles when it finds no safe way to the apple.
