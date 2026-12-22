---
title: Snake
summary: An AI learns Snake from scratch. Choose its network and watch it play, or take its place.
kind: AI
order: 1
demo: snake
---

Nobody explained the rules to this AI. It earns a point when it eats an apple, loses one when it dies, and keeps trying.

## What it sees

Eleven facts and nothing more: whether there is danger ahead, to the right or to the left, which way it is heading, and which side the apple is on. From those, it chooses to go straight on, turn right or turn left.

## How it learns

During training it first plays at random, then relies more and more on what it has learned. The method is called deep Q-learning (DQN). The neural network is small: one or two hidden layers of 8 to 64 neurons, as you choose, built with [NeuroTrain](../neurotrain/).

The number under each choice is its average score over 100 games. Small networks need longer to learn, but they are easier to follow.

## Why it ends up losing

It only sees the cells touching its head. Once it grows long, it traps itself inside its own body without seeing it coming. To fill the board, it would need to see the whole grid.
