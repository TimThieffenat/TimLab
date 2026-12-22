---
title: Flappy
summary: One hundred birds learn to fly through gates by evolution. Watch the whole flock, generation after generation, or fly with them.
kind: AI
order: 8
demo: flappy
drawings: # one for each title below, from src/home/scenes/story/
  - scene: gaze
    label: "A bird flies toward a gate. Lines measure how far it is, how high its opening is, and the size of that opening."
  - scene: evolution
    label: "Dots spread over a hill. The two highest, in white, give the next generation, which starts from them and lands a little higher."
  - scene: gates
    label: "A flock follows the openings of eight gates. They get smaller, and the last ones slide up and down."
---

Every bird in the sky has its own network, and nobody tells it what to do. The birds that fly the farthest become the parents of the next generation. That is enough: at first almost all of them fall before the first gate, and a hundred generations later they pass 47 on average.

## What a bird sees

Five numbers: its own speed, how far the next gate is, whether the opening is above or below, its size, and how it moves. Between them and the only choice it has, to flap or to wait, there are just 4 neurons.

## How a flock evolves

With a genetic algorithm, which is part of [NeuroTrain](../neurotrain/). The two best birds go on unchanged. Each of the 98 others is a child: it copies one parent, or takes each weight from one of two parents. Then a few of its weights change at random. Most changes do nothing or make a bird worse, and that is why some birds still crash early in the last generation. Now and then, one of them flies better than its parents.

There is no example to imitate and no gradient to compute.

## A course that gets harder

The openings shrink over the first 20 gates. From the eleventh on, they also slide up and down, faster and faster. The course is drawn at random for each flight.

The number under each generation is the average over 12 flights that all generations flew. A flight stops at 100 gates.
