---
title: Mover
summary: A sliding cube learns to carry a block from A to B, with jumps on the way.
kind: AI
order: 13
demo: mover
drawings: # one for each title below, from src/home/scenes/story/
  - scene: across
    label: "A room seen from above. A white cube takes a green block, climbs with it, and jumps over a gap to bring it to a green square."
  - scene: helped
    label: "A white cube puts a gray block against a high ledge, takes the green one, and climbs on the gray one to get up."
  - scene: strategy
    label: "A white ball climbs a hill. At each step, twelve copies leave in pairs on opposite sides of it, the higher half light up, and the ball moves toward them."
---

The floor has no friction at all, so the cube never stops by itself: to brake or to turn, it has to push the other way. It can also jump, always to the same height, and hold a block above its head. With only that, it has to deliver the green block in six kinds of closed rooms, drawn at random each time.

## Sliding with its arms full

Twenty times a second, 42 numbers tell the network how fast it slides, where its target is, how far the walls and the edges are around it, and where the nearest block lies. It answers with four: how much to push toward the target, how much to push to the side, whether to jump, and whether to hold on.

A block above its head makes everything heavier. The jump stays the same, but the cube pushes only 60% as hard, so it needs a longer run before a gap and more room to stop.

## A step to climb

A jump reaches 90 centimeters. The ledge and the shelf are at 1.60 meters, so the cube first has to bring the gray block against them and use it as a step, then come back for the green one.

I give it the order of the tasks: take this block, put it there, climb here. The network finds everything else by itself, from the first push to the moment it lets go. It does not solve the puzzle, it learns to carry out the plan.

## First the courses, then the rooms

This network did not start from zero. It had already learned to slide and jump from platform to platform above the void, but it had never held anything. The evolution strategy of [NeuroTrain](../neurotrain/) took it from there, with 128 slightly different copies per generation.

It first practiced six rooms that only changed size, and it missed many of the others. So the last generations play a new room at every attempt: other platforms, other gaps, other places to start. Half of the attempts begin in the middle of the work. It practices the end as often as the beginning.
