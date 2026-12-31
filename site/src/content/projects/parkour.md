---
title: Parkour
summary: "Bolt the robot cube jumps from platform to platform to reach every checkpoint, above the void."
ai: ["Neural network", "Imitation learning, then evolution strategy"]
kind: AI
order: 11
demo: parkour
family: neurons
parameters: 1122
drawings: # one for each title below, from src/home/scenes/story/
  - scene: ice
    label: "A cube slides around four spots. A white line shows its speed and a green one its push: it starts to push the other way long before each turn."
  - scene: edges
    label: "Seen from above, a cube goes from platform to platform. A white line goes to its checkpoint, and eight green ones to the edges around it."
  - scene: holes
    label: "Seen from the side, a cube jumps over a row of holes, each a little wider than the one before, and leaves a trail of dots."
---

Pick a course and watch. The column of light is the next checkpoint, and the network has one goal: to touch it as soon as it can, then the next one. Nothing tells it when to jump or when to slow down. With fewer checkpoints than platforms, nothing tells it which way to go either: it has to find the platforms in between by itself. With only the finish, it has to find the whole course.

## A floor like ice

Bolt glides without friction: if it does nothing, it keeps its speed forever. To brake or to turn, it has to push the other way, and it takes 1.5 meters to stop at full speed. In the air, its push is three times weaker. So a good jump is decided long before the edge.

## It follows a target

The network sees everything from the cube, in the direction of the checkpoint: how far it is, how high, where the next platform starts, and how close the edges are on eight sides. It also knows which way the course goes after that, so it can cut its turns.

The last network also sees where it could land, in 16 directions around it: the Sensors button shows them as lasers. It remembers where it has already been, so those platforms no longer show. Without all that, it is lost as soon as the checkpoint is two platforms away: the network of generation 640 finishes 86% of the courses with a checkpoint on every platform, and two in a thousand with a checkpoint on every other one.

The checkpoint could be anything, even something that moves. That is the idea: this cube plays other games with what it learned here, [Mover](../mover/) and [Cat and Mouse](../chase/), with a few more inputs for the blocks it carries.

## Holes from the first try

The network was trained with my own library, [NeuroTrain](../../engine-room/), by an evolution strategy. The courses are drawn at random, so it cannot learn one by heart. Each time it reaches most of the platforms, the holes get wider, the platforms smaller and the turns sharper.

The number under each generation is the share of 1,000 new courses that it finishes with the checkpoints you picked, all at the hardest level: 10 to 20 platforms, and holes of up to 2.4 meters.

This network has 32 neurons: 16, and their image in a mirror, so that what it learns on the left also works on the right. I tried up to four times more, and it did not jump any better. With fewer, it falls more often.
