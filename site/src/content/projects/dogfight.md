---
title: Dogfight
summary: "Two fighter planes duel at sunset over mountains and lakes. Fly one of them."
ai: ["Neural network", "Evolution strategy, against itself"]
kind: AI
order: 19
demo: dogfight
family: neurons
parameters: 485
---

Two fighter planes meet above mountains and lakes. Sixteen hits bring a plane down, and so does the ground.

## The plane

It flies like a plane: its wings carry it only when it has speed, a hard turn costs speed, and a dive gives it back. Pull too hard for too long and it has nothing left to turn with. The gun shoots straight ahead, 700 meters far, and jams if it fires too long.

## The pilots

Each one is a small neural network. Ten times a second it receives 24 numbers and answers with five: pitch, roll, yaw, throttle and trigger. Nobody showed it how to fly. It started with random weights and learned by evolution, first against a drone that circles without shooting, then against a scripted pilot and against its own earlier generations.

You choose how long each pilot trained, and you can take the green plane yourself.
