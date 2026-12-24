---
title: Hoot
summary: "Think of an animal, and Hoot the robot owl guesses it from your answers."
ai: ["Random forest, up to 16 decision trees", "Supervised learning"]
kind: AI
order: 16
demo: hoot
drawings: # one for each title below, from src/home/scenes/story/
  - scene: falling
    label: "A tree loses its leaves one question after the other, until a single lit branch is left. Then its leaves grow back for the next animal."
  - scene: quorum
    label: "Nine trees lose their leaves at the same time. The ball above each one turns green when it agrees with most of the others."
  - scene: open
    label: "Light climbs both sides of a tree. Then one side goes dark and loses its leaves."
---

Hoot knows 132 animals. It asks at most 25 questions, and each tree in the picture is one that it really uses.

## One question after the other

A decision tree works like the game of twenty questions. At its foot, it asks one thing, for example whether the animal has fur. Yes leads to one branch, no to the other, and each branch asks something else, until a leaf where only a few animals are left.

Nobody chose the order of the questions. In training, the tree tries them all at each fork and keeps the one that separates the animals best.

## Why sixteen trees

A tree on its own is fragile. One wrong answer near its foot, and it goes up the wrong side for good. When 1 answer in 20 is wrong, a single tree finds 51% of the animals.

So I train sixteen of them. Each one learns from its own random draw of players, and may use only 50 of the 74 questions, so they do not all make the same mistake. Then they vote. With the same wrong answers, 4 trees find 71% of the animals, and 16 find 81%. This is called a random forest.

## A question left open

Each tree would like to ask its own questions, and sixteen of them would need about fifty. So nobody waits. Where a question has not been asked yet, you go up both sides at once, with more weight on the side that more players took in training.

Hoot then asks the question that would settle the most for the whole forest. It makes its guess as soon as an animal has half of the votes.
