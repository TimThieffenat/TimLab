---
title: Racer
summary: "Drive Zoom against cars that learned on random tracks."
ai: ["Neural network", "Reinforcement learning (DQN)"]
kind: Game
order: 6
demo: racer
drawings: # one for each title below, from src/home/scenes/story/
  - scene: rivals
    label: "Ten cars of different speeds race on the same track."
  - scene: rays
    label: "A car drives on a road. Eleven lines around it stop at the edge of the road."
  - scene: drawn
    label: "A track draws itself. Twice it takes a wrong way, goes back a few turns and tries another one."
---

A racing game seen from above, in the spirit of Trackmania, with a new track every time. Accelerate on the straights, and brake before the turns. Zoom slides a little when it turns, so the whole width of the road counts: go in wide and cut close to the inside.

## Race against the others

The menu next to the track ranks ten AIs by their time on this very track. Pick your rivals there, or let the AI drive and follow the one you like. Everyone starts at the same time on the same track, and cars pass through each other, so only speed counts. Their times appear next to their numbers.

The networks of the ten AIs have different sizes and lines of sight, and they trained for 150 to 1,000 runs. The weakest leaves the road early on. The best three need less than 13 seconds on average. The network of the rival you choose lights up as it drives.

## What an AI sees

Lines leave the center of the car in almost every direction, inside an oval that reaches farther ahead than behind. Each line measures how far the edge of the road is, or says that there is none that close. The AI gets these distances and its speed, and nothing else: it does not know the track. The smallest network, with 8 lines, also gets the slide of the car and the position of its wheel. The others drive better without them, and without a line right behind the car. You can show these lines around your own car.

## Tracks that draw themselves

Each track starts from a random spot and moves forward one to three tiles at a time, turning left or right after each stretch. The number of turns is drawn first, from 5 to 30. If the road runs into itself or into the edge, it goes back a few turns and tries another way.

The AIs trained on a new track at every run, so they learned to drive and not to memorize a single track.
