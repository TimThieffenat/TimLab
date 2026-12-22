---
title: Pong
summary: The two-paddle classic, playable here. Play against an AI and watch it think.
kind: Game
order: 5
demo: pong
drawings: # one for each title below, from src/home/scenes/story/
  - scene: angles
    label: "A ball hits a paddle at five different places and leaves at five different angles."
  - scene: selfplay
    label: "Two paddles play against each other. The twelve neurons of each one light up beside it."
---

Pong is the game that started them all: two paddles, one ball, first to 5 points.

## Every hit counts

Where the ball hits your paddle decides where it goes: the middle sends it back straight, the edges send it off at an angle. It also gets faster with every hit.

## Your opponent

It is an AI that learned by playing against itself. Its network is tiny: 12 neurons between what it sees and its three possible moves, to stay, go up or go down. It lights up live while you play.

You choose how long your opponent trained. At 0 games it knows nothing yet. It learns most of its game in the first 150, so the later stages are close to each other.

You can also let the AI play for you, and watch two stages of the training face each other.
