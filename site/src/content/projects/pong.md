---
title: Pong
summary: "An AI that learned Pong by playing against itself. Take the other paddle."
ai: ["Neural network", "Evolution strategy"]
kind: Game
order: 5
demo: pong
family: neurons
parameters: 21
drawings: # one for each title below, from src/home/scenes/story/
  - scene: angles
    label: "A ball hits a paddle at five different places and leaves at five different angles."
  - scene: selfplay
    label: "Two paddles play against each other. Beside each one, the move it picks lights up: up, stay or down."
---

Pong is the game that started them all: two paddles, one ball, first to 5 points.

## Every hit counts

Where the ball hits your paddle decides where it goes: the middle sends it back straight, the edges send it off at an angle. It also gets faster with every hit.

## Your opponent

Its network lights up live while you play, from what it sees to the move it picks.

It is as small as a network can be: what it sees goes straight to its three moves, with nothing in between. That makes 21 numbers in all, and each one can be read. The strongest ones say to go up when the ball is above the paddle.

You choose how long it trained. At 0 generations it knows nothing yet. At 50 it hardly ever misses, but it does not attack. From 100 on, it hits the ball with the edge of its paddle to win the point.

You can also let the AI play for you, and watch two stages of the training face each other.
