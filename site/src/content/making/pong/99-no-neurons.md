---
title: Nothing in the middle
kind: Training
---

How small can this network get? With deep Q-learning, not much smaller: at 8 or 6 hidden neurons, the result depends on luck, and with none at all it never wins. So I changed the way it learns. Evolution does not need to predict the end of a point, it only needs to know which copy played best.

It works with no hidden neuron at all: six inputs, three moves, 21 numbers instead of 123. Not every try succeeds. Out of eight, two still lose to a paddle that simply follows the ball, and the best one is here. It wins 95% of its games against the last AI with 12 neurons. The good trick of the old one, at 150 games, no longer works: it loses every time.
