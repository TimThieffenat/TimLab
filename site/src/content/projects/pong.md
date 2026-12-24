---
title: Pong
summary: "An AI that learned Pong by playing against itself. Take the other paddle."
ai: ["Neural network", "Reinforcement learning (DQN)"]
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

Its network lights up live while you play, from what it sees to the move it picks.

You choose how long it trained. At 0 games it knows nothing yet. It learns most of its game in the first 150, so the later stages are close to each other.

You can also let the AI play for you, and watch two stages of the training face each other.
