---
title: Walker
summary: Build a body, choose its legs, and watch an AI learn to walk with them.
kind: AI
order: 7
demo: walker
---

Nobody showed this AI how to walk. It only knows what it feels, and it is rewarded for moving forwards without falling. Each of the 27 shapes has its own network, shown at five points of its training.

## What it feels, what it moves

Eight numbers describe the body: how much it leans and how fast it tips over, its speed, its height, its weight, and a steady beat that works like a metronome. Each leg adds three: the angle of the hip, the bend of the knee, and whether the foot touches the ground. Thirty times a second, the network answers with an angle for every hip and knee.

The weight is one of the things it feels, so the same network carries 20, 40 or 80 kg.

## How it learns

By evolution. At each generation, 128 slightly different copies of the network try to walk, and the next one moves towards the copies that did best. There is no example to imitate and no gradient to compute.

The number under each generation is the average distance covered in 20 seconds, over 50 attempts with the weight you chose. Walking pace is 1.2 metres per second, so about 24 metres is a full walk: going faster earns less.

## A simple world

The physics is home-made: points, rods between them, motors in the joints and friction under the feet. The walker is seen from the side and cannot fall sideways. The arms are only there for show.
