---
title: Rocket
summary: "Fly a rocket to orbit with your voice. Hoot, the pilot, recognizes three words: go, left and right."
ai: ["Convolutional neural network (CNN)", "Supervised learning"]
kind: Game
order: 15
demo: rocket
drawings: # one for each title below, from src/home/scenes/story/
  - scene: spoken
    label: "Three reliefs rise one after another from left to right: the words go, left and right, with their low pitches in front and their high ones behind."
  - scene: hearing
    label: "A square relief where the sound of a voice slides from right to left. Beside it, four bars, one per answer. When a word is complete, its bar rises and turns green."
---

Hoot is at the controls, and three words fly this rocket. Go lights the engines, left and right move it from lane to lane, between the parachutes, the planes and the satellites. A small neural network listens for these words, inside your browser.

## A sound is a picture

The network never receives a sound. The page cuts the last second into 32 moments, measures how strong 32 pitches are in each of them, and gets a picture of 32 by 32 squares. From there, hearing a word is a lot like reading a digit: small filters slide over the picture and look for patterns. In left, the hiss of the f and the click of the t stand out at the end.

It was trained from zero with [NeuroTrain](../../engine-room/), on the recordings of [Speech Commands](https://arxiv.org/abs/1804.03209) (Google, CC BY 4.0), where 2,618 people each say a few short words.

## Three words, and everything else

There is a fourth answer: anything else. Another word, a cough, an engine, the beginning of a word that is not over yet. Without it, the rocket would jump at every noise.

The network looks again 33 times per second. It has to be more than 80% sure twice in a row before the rocket moves, and then it forgets what it has just heard, or a single left would count several times. On people it has never heard, who speak without pausing, 93 orders out of 100 are obeyed, 5 are missed and 2 are taken for another one.
