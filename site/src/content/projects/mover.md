---
title: Mover
summary: "Bolt the robot cube works out by itself how to carry a block to a button."
ai: ["Two neural networks", "Reinforcement learning (DQN) and evolution strategy"]
kind: AI
order: 13
demo: mover
drawings: # one for each title below, from src/home/scenes/story/
  - scene: across
    label: "A room seen from above. A white cube takes a green block, climbs with it, and jumps over a gap to put it on a green button."
  - scene: helped
    label: "A white cube puts a gray block against a high ledge, takes the green one, and climbs on the gray one to get up."
  - scene: strategy
    label: "A white ball climbs a hill. At each step, twelve copies leave in pairs on opposite sides of it, the higher half light up, and the ball moves toward them."
---

The floor has no friction at all, so Bolt never stops by itself: to brake or to turn, it has to push the other way. It can also jump, always to the same height, and hold a block, which it moves around itself as it likes. With only that, it has to put the green block on a button, in seven kinds of closed rooms drawn at random each time. Nobody tells it how.

## Sliding with its arms full

The job is shared between two networks. This part is about the one that moves. Twenty times a second, 78 numbers tell it how fast it slides, where its target is, how far the walls and the edges are, where the nearest block lies, and where a jump could land in 16 directions. It answers with seven: how much to push, whether to jump, whether to hold on, and where to put its hands.

It does not start from nothing. It comes from [Parkour](../parkour/), where it crossed whole courses with only the finish as a target. In the rooms it learned by imitation at first: it sees only where the errand ends, and copies what an older network does when someone points at the next platform. Then it went on alone, by evolution. All along, it kept practicing the courses, so that it would not forget its jumps.

## A step to climb

A jump reaches 90 centimeters. The ledge and the shelf are at 1.60 meters, and the tower at 2.40. So the cube has to use the gray block as a step, and in the tower, climb on it, take the green block up there, and carry it to a higher platform.

The first version received the order of the tasks, and you can still watch it play above. This one chooses. Another network, the head, looks at everything the cube could do now: take this block, climb here, go there, or put down what it holds in one of 400 places. It gives a mark to each, and the best one wins. For each place, it is told the distance, whether a wall stands on the way, and how high the highest jump would be from there to the button, or from there to the green block. It has to learn by itself what to do with that.

## From easy rooms to hard ones

The head learns by trial and error, with the deep Q-learning of [NeuroTrain](../../engine-room/). The only reward comes when the button is pressed, and it shrinks with time. At first it tries anything. Then the good marks spread back, from the last thing it did to the one before, and so on to the start.

It begins with rooms that only have a wall. When it solves 7 out of 10, a new kind joins in: a low step, a gap, stairs, and at last the three kinds with two blocks. Every room is new, so it cannot learn a way by heart. Half of the attempts begin in the middle of the work, because pressing the button by luck from the start is rare.
