---
title: Walker
summary: Build a body, choose its legs, and watch an AI learn to walk with them.
kind: AI
order: 7
demo: walker
drawings: # one for each title below, from src/home/scenes/story/
  - scene: feels
    label: "A walker whose hips, knees and feet light up as it uses them. A hand turns beside it, to give the beat."
  - scene: evolution
    label: "Dots spread over a hill. Each generation starts from the best ones and lands a little higher."
  - scene: rods
    label: "The same walker reduced to points joined by rods. A point turns white when it pushes on the ground."
---

Nobody showed this AI how to walk. It only knows what it feels, and it is rewarded for moving forward without falling. It has two goals to choose from: walk on without ever falling, or be the first at 100 meters. Each of the 52 shapes has its own network for each goal, shown at five points of its training.

## What it feels, what it moves

Seven numbers describe the body: how much it leans and how fast it tips over, its speed, its height, and a steady beat that works like a metronome. Each leg adds three: the angle of the hip, the bend of the knee, and whether the foot touches the ground. Thirty times a second, the network answers with an angle for every hip and knee.

## The best lead the way

By evolution. At each generation, 128 slightly different copies of the network try to walk, and the next one moves toward the copies that did best. There is no example to imitate and no gradient to compute.

In the endless mode, the reward is highest at a walking pace, 1.2 meters per second: going faster earns less, and a fall ends everything. The number under each generation is the average speed over 3 minutes, in meters per second, over 20 attempts. After a fall, it counts as standing still. To enter the ranking, a walker has to cover 10,000 meters five times out of five.

Over 100 meters, the reward grows with the speed. The number is the average time, or the distance when it falls too often to arrive.

## A simple world

The physics is homemade: points, rods between them, motors in the joints and friction under the feet. The walker is seen from the side and cannot fall sideways. The arms are only there for show.
