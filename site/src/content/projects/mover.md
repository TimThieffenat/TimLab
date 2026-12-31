---
title: Mover
summary: "Bolt the robot cube works out by itself how to carry a block to a button."
ai: ["Neural network", "Imitation learning, then evolution strategy"]
kind: AI
order: 13
demo: mover
family: neurons
parameters: 1557
drawings: # one for each title below, from src/home/scenes/story/
  - scene: across
    label: "A room seen from above. A white cube takes a green block, climbs with it, and jumps over a gap to put it on a green button."
  - scene: helped
    label: "A white cube puts a gray block against a high ledge, takes the green one, and climbs on the gray one to get up."
  - scene: strategy
    label: "A white ball climbs a hill. At each step, twelve copies leave in pairs on opposite sides of it, the higher half light up, and the ball moves toward them."
---

The floor has no friction at all, so Bolt never stops by itself: to brake or to turn, it has to push the other way. It can also jump, always to the same height, and hold a block, which it moves around itself as it likes. With only that, it has to put the green block on a button, in seven kinds of closed rooms drawn at random each time. Nobody tells it how.

## One network, thirty-two neurons

Twenty times a second, 89 numbers tell it how fast it slides, where its target is, how far the walls and the edges are, where the blocks and the button lie, and where a jump could land in 16 directions. It answers with seven: how much to push, whether to jump, whether to hold on, and where to put its hands. In between, there is a single layer of 32 neurons.

Its target is simple: the green block, then the button once it holds that block. Nothing else is written down. It is told how high the highest jump on its way is, and how much lower it would be with the gray block right here. It has to find out by itself what to do with that.

## A step to climb

A jump reaches 90 centimeters. The ledge and the shelf are at 1.60 meters, and the tower at 2.40. So the cube has to use the gray block as a step, and in the tower, climb on it, take the green block up there, and carry it to a higher platform. That means turning its back on its target to fetch another block first.

## Three teachers

It does not start from nothing. The first teacher is [Parkour](../parkour/): the network comes from there, and already knows how to slide, brake and jump from platform to platform.

The second one is my older AI. It solved the same rooms with two networks, one that chose what to do and one that did it. For a few minutes, the new network plays, and copies what the older one would do in its place. After that, it solves three rooms out of four, but only one high ledge in five.

The third one is nobody. By evolution, with [NeuroTrain](../../engine-room/), 128 copies of the network, each a little different, play the same rooms, and it moves a little toward those that did best. The only reward is the button, and it shrinks with time. That is when it learns to use the gray block for good. Every room is new, so it cannot learn a way by heart, and all along it keeps practicing the courses of Parkour, so that it does not forget its jumps.
