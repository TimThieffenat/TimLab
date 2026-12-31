---
title: Bullseye
summary: "Run a course in first person, hit the red targets in the middle, and spare the green ones."
ai: ["CNN and GRU neural networks", "Imitation learning"]
kind: Game
order: 18
demo: bullseye
networks:
  - { family: cnn, name: CNN, parameters: 32851 }
  - { family: rnn, name: GRU, parameters: 3364 }
---

One number to beat: your time. You run, you jump over the gaps, and targets rise along the way. Every mistake adds seconds.

A red target that gets away costs 3 seconds, and so does a green one that you hit. A red one hit right in the middle costs nothing, but the further your shot is from the center, the more it costs, up to 1 second. So you can slow down to aim, or run and take the risk.

Which targets are green changes at every run: knowing the course by heart is not enough, you have to look.

There are five courses, from a clearing in the forest to a tower in the mountains, and a sixth that is never the same: the computer draws it at random. The ghost of your best run goes along with you.

The AI plays with less than you have: a picture of 48 dots by 28, 20 times per second, and no map. A first network, a CNN, finds the targets and the way ahead in it. A second one, a GRU, runs, jumps, aims and shoots, with a memory of 32 numbers.
