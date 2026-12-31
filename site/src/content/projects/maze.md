---
title: Maze
summary: "Slink the snake learns the shortest way out of a maze."
ai: ["Table of values, no neural network", "Reinforcement learning (Q-learning)"]
kind: AI
order: 9
demo: maze
family: plain
drawings: # one for each title below, from src/home/scenes/story/
  - scene: numbers
    label: "A board of 64 squares. On each one, four columns, one for each direction, grow as the AI learns."
  - scene: backward
    label: "Light spreads over the squares of a maze, from the exit back to the start, a little farther at each game."
  - scene: night
    label: "A snake goes through a dark maze. Only what is near it is lit, and what it has seen stays dimly visible."
  - scene: elsewhere
    label: "A snake crosses a maze without a mistake. The walls change, the squares keep their colors, and the snake knocks on a wall again and again."
---

At first Slink knows nothing: not where the exit is, not even that there are walls. It bumps around for hundreds of steps. Two hundred games later, it takes the shortest way without a mistake.

## No network this time

The table has four numbers for each square, one for each direction. The 12 × 12 maze needs 576 of them, and that is all there is to its memory. The Q-learning that fills it is part of [NeuroTrain](../../engine-room/).

## The light starts at the exit

Only the exit gives a reward, so the first number to grow is the one just before it. In the next game, the square before that one learns from its neighbor, and so on. Good news travels back through the maze, about one square per game, until it reaches the start.

Every other step costs a tiny bit. That is enough for the snake to get tired of the squares that lead nowhere, and to try the others.

## You, in the dark

The AI does not see the maze, so you do not see it either, only what is near you. You still have a big advantage: you see walls before you hit them, and you remember the way you came.

## What it cannot do

Move it to another maze and it is lost again. A table remembers squares, it does not understand mazes. That is the price of a method this simple, and the reason the other games here use networks.
