---
title: Walker
summary: "Choose a body and legs, and watch the AI walk without falling, or race."
ai: ["Neural network", "Evolution strategy"]
kind: AI
order: 7
demo: walker
family: neurons
parameters: 146
drawings: # one for each title below, from src/home/scenes/story/
  - scene: feels
    label: "A walker whose hips, knees and feet light up as it uses them. A hand turns beside it, to give the beat."
  - scene: strategy
    label: "A white ball climbs a hill. At each step, twelve copies leave in pairs on opposite sides of it, the higher half light up, and the ball moves toward them."
  - scene: rods
    label: "The same walker reduced to points joined by rods. A point turns white when it pushes on the ground."
---

You choose the body, the legs and how many. That makes 52 shapes. The person is the runner of [Bullseye](../bullseye/), in the same armor, and the others have the head of Bolt. Then choose a goal, to walk on without ever falling or to be the first at 100 or 500 meters. Each network is shown at six points of its training, from the first falls to a fast run.

## What it feels, what it moves

Seven numbers describe the body: how much it leans and how fast it tips over, its speed, its height, and a steady beat that works like a metronome. Each leg adds three: the angle of the hip, the bend of the knee, and whether the foot touches the ground. Thirty times a second, the network answers with an angle for every hip and knee.

## The best lead the way

Every network here was trained with my own library, [NeuroTrain](../../engine-room/). The copies go in pairs: what one adds to a weight, the other takes away. They are then ranked from worst to best, and only the ranking counts, so one lucky attempt cannot pull the whole network its way.

Each shape has a single network, and it runs all three modes. Its reward is simple: points for every moment on its feet, and more when it goes fast. A fall ends the attempt.

In the endless mode, the number under each generation is the average speed over 3 minutes, in meters per second, over 20 attempts. After a fall, it counts as standing still. To enter the ranking, a walker has to cover 10,000 meters five times out of five. In a race, the number is the average time, or the distance when it falls too often to arrive.

At the end of the training, all 52 shapes arrive at 100 and 500 meters, and 50 of them have a network that covers the 10,000 meters. The two others are animals, on four human legs and on six short legs.

## A simple world

The physics is homemade: points, rods between them, motors in the joints and friction under the feet. The walker is seen from the side and cannot fall sideways. The arms are only there for show.
