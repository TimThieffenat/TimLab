---
title: The same physics twice
kind: Choice
---

Walkers are trained in Python and shown in JavaScript. A tiny rounding difference is enough to turn a step into a fall, so the physics avoids sines and cosines, which the two languages round differently. A test replays 27 recorded walks and checks that every number is identical.
