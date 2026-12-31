---
title: Rocket
summary: "Fly a rocket to orbit with your voice. Hoot, the pilot, recognizes three words: go, left and right."
ai: ["Recurrent neural network (GRU)", "Supervised learning"]
kind: Game
order: 15
demo: rocket
family: rnn
parameters: 4836
drawings: # one for each title below, from src/home/scenes/story/
  - scene: spoken
    label: "Three reliefs rise one after another from left to right: the words go, left and right, with their low pitches in front and their high ones behind."
  - scene: hearing
    label: "A square relief where the sound of a voice slides from right to left. Beside it, four bars, one per answer. When a word is complete, its bar rises and turns green."
---

Hoot is at the controls, and three words fly this rocket. Go lights the engines, left and right move it from lane to lane, between the parachutes, the planes and the satellites. A small neural network listens for these words, inside your browser.

## One moment at a time

The network never receives a whole word. Every 30 milliseconds, the page measures how strong 16 pitches are, compared with the usual volume, and gives it these 16 numbers. It never hears them again. All it keeps of the past is a memory of 32 numbers between -1 and 1.

Two gates look after this memory. One chooses how much of it to use to imagine what comes next, the other how much of it to replace. So when the t of left clicks, at the very end, the network can still remember how the word began. Such a network is called a GRU, for gated recurrent unit, and this one has about 4,800 numbers to learn.

It was trained from zero with [NeuroTrain](../../engine-room/), on the recordings of [Speech Commands](https://arxiv.org/abs/1804.03209) (Google, CC BY 4.0), where 2,618 people each say a few short words.

## Three words, and everything else

There is a fourth answer: anything else. Another word, a cough, an engine, the beginning of a word that is not over yet. Without it, the rocket would jump at every noise.

The network answers 33 times per second. It has to be more than 60% sure twice in a row before the rocket moves, and then its memory is erased, or a single left would count several times. On people it has never heard, who speak without pausing, 93 orders out of 100 are obeyed, 6 are missed and 1 is taken for another one. Of the other words, one in thirteen still moves the rocket.
