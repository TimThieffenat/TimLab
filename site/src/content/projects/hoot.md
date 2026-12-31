---
title: Hoot
summary: "Think of an animal, and Hoot the robot owl guesses it from your answers."
ai: ["Random forest or XGBoost, made of decision trees", "Supervised learning"]
kind: AI
order: 16
demo: hoot
family: trees
drawings: # one for each title below, from src/home/scenes/story/
  - scene: falling
    label: "A tree loses its leaves one question after the other, until a single lit branch is left. Then its leaves grow back for the next animal."
  - scene: quorum
    label: "Nine trees lose their leaves at the same time. The ball above each one turns green when it agrees with most of the others."
  - scene: open
    label: "Light climbs both sides of a tree. Then one side goes dark and loses its leaves."
  - scene: boosting
    label: "On the left, a small tree corrects the points that are still wrong. On the right, the corrections add up to an accurate map."
---

Hoot knows 132 animals. It asks at most 25 questions, and every tree in the picture is one that it really uses.

## One question after the other

A decision tree works like the game of twenty questions. At its foot, it asks one thing, for example whether the animal has fur. Yes leads to one branch, no to the other, and each branch asks something else, until a leaf where only a few animals are left.

Nobody chose the order of the questions. In training, the tree tries them all at each fork and keeps the one that separates the animals best.

## Why sixteen trees

A tree on its own is fragile. One wrong answer near its foot, and it goes up the wrong side for good. When 1 answer in 20 is wrong, a single tree finds 53% of the animals.

So I train sixteen of them. Each one learns from its own random draw of players, and may use only 50 of the 74 questions, so they do not all make the same mistake. Then they vote. With the same wrong answers, 4 trees find 72% of the animals, and 16 find 81%. This is called a random forest.

## A question left open

Each tree would like to ask its own questions, and sixteen of them would need about fifty. So nobody waits. Where a question has not been asked yet, you go up both sides at once, with more weight on the side that more players took in training.

Hoot then asks the question that would settle the most for the whole forest. It makes its guess as soon as an animal has half of the votes. It also skips a question that your answers have already settled: an animal bigger than a cat does not fit in a hand.

## XGBoost

You can also play against it. Here the trees do not learn on their own and then vote. They grow in rounds, and each new tree corrects what the previous ones still get wrong. Every animal has 30 small trees, which give it points or take some away.

This one learned from unfinished games, with only a few questions answered, because that is what it sees while it plays. It is the better player: with 1 wrong answer in 20, it finds 87% of the animals, against 81% for the sixteen trees, and it asks 17 questions on average instead of 23.
