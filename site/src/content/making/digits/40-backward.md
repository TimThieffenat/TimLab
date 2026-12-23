---
title: The training, run on your drawing
kind: Step
---

To correct itself, the network goes back through its layers and works out how much each value counted: this is the gradient. The page does the same with your drawing, to show which squares spoke for the answer. A test moves pixels one by one and checks that the score changes by as much as the gradient says.
