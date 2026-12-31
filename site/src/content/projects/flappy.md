---
title: Flappy
summary: "A population of 100 Hoots learns to fly through the gates, generation after generation."
ai: ["One neural network per bird", "Genetic algorithm"]
kind: AI
order: 8
demo: flappy
family: neurons
parameters: 18
drawings: # one for each title below, from src/home/scenes/story/
  - scene: gaze
    label: "A bird flies toward a gate. Lines measure how far it is, how high its opening is, and the size of that opening."
  - scene: evolution
    label: "Dots spread over a hill. The highest ones have the most children, so each generation lands a little higher. The two best, in white, stay."
  - scene: gates
    label: "A flock follows the openings of eight gates. They get smaller, and the last ones slide up and down."
---

One hundred Hoots take off together, and almost all of them fall before the first gate. Two hundred generations later, they pass 85 on average.

## What a bird sees

Five numbers: its own speed, how far the next gate is, whether the opening is above or below, its size, and how it moves. Between them and the only choice it has, to flap or to wait, there are just 2 neurons. Each bird is 18 numbers, and nothing else.

## How a flock evolves

The two best birds go on unchanged. The 98 others are replaced by children. To choose a parent, the algorithm draws three birds at random and keeps the best one. About half of the children copy a single parent, the others take each weight from one of two parents. Then about one weight in ten changes a little.

Most changes do nothing or make a bird worse. Now and then, one of them flies better than its parents. The changes get smaller with each generation: large ones to explore, small ones to polish.

The genetic algorithm is part of [NeuroTrain](../../engine-room/).

## A course that gets harder

The openings shrink over the first 20 gates. From the eleventh on, they also slide up and down, faster and faster. The course is drawn at random for each flight.

The number under each generation is the average over 12 flights that all generations flew. A flight stops at 100 gates.
