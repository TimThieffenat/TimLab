---
title: Self-taught Snake
summary: An AI learns Snake from scratch. Several points in its training play side by side.
kind: AI
order: 1
demo: snake
---

Nobody explained the rules to this AI. It earns a point when it eats an apple, loses one when it dies, and keeps trying.

## What it sees

Eleven facts and nothing more: whether there is danger ahead, to the right or to the left, which way it is heading, and which side the apple is on. From those, it chooses to go straight on, turn right or turn left.

## How it learns

During training it first plays at random, then relies more and more on what it has learned. The method is called deep Q-learning (DQN). The neural network is small: a single hidden layer of 64 neurons, built with [NeuroTrain](../neurotrain/).

Between game 70 and game 75, it goes from fewer than 2 apples to 13 on average.

## Why it ends up losing

It only sees the cells touching its head. Once it grows long, it traps itself inside its own body without seeing it coming. After 100 games, training longer changes almost nothing: it would need to see the whole grid.
