---
title: Digits
summary: "Draw a digit, and Hoot reads it with a network of only 713 parameters."
ai: ["Convolutional neural network (CNN)", "Supervised learning"]
kind: AI
order: 10
demo: digits
family: cnn
parameters: 713
drawings: # one for each title below, from src/home/scenes/story/
  - scene: filters
    label: "Four small squares of 16 numbers. They start as noise, and patterns appear in them as the training goes on."
  - scene: centered
    label: "On the left, a 5 moves around a board and changes size. On the right, the same 5 stays large and in the middle."
  - scene: misreads
    label: "On the left, a digit written by hand that is hard to read. On the right, the wrong digit that the network sees in it."
---

Nobody told Hoot what a seven looks like. It was shown handwritten digits, guessed each one, and corrected itself a little every time. Now it reads yours while you are still drawing it.

## Filters that nobody drew

The first layer slides four filters over the drawing, 4 by 4 squares each. Before training they are pure noise. Then each one settles on something to look for, such as an edge or a slope. The second layer has five more, which look for patterns in what the first ones found, and the last layer weighs it all.

That makes 713 numbers to learn, and all of them are at work on the board above. The usual examples for this task have tens of thousands. I set up the network layer by layer with [NeuroTrain](../../engine-room/) and trained it from zero: no part of it comes from an existing model.

Once it has answered, you can go the other way. The page follows the answer back through the layers and lights up the squares that spoke for it.

## Large, small, in a corner

The digits it learned from all have the same size and sit in the middle of the picture. Yours probably does not. So before the network looks, the page moves your drawing to the middle and gives it that size.

## What it still gets wrong

Of 10,000 digits it never learned from, it misreads 193. That is the price of being so small. Some would puzzle anyone, like a 6 with no loop at all. Others are perfectly clear to us, and it is still sure of the wrong answer.

It also has no way to say that a drawing is not a digit. Draw a house, and it will pick one of the ten.
