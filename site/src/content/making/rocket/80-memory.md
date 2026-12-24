---
title: From pictures to a memory
kind: Training
---

The first network was a convolutional one, with 5,244 numbers: it looked at the last second of sound as a picture, all over again, 33 times per second. But a word is something that happens in time. So I replaced it with a GRU, which hears each moment once and keeps what matters in a memory of 64 numbers.

I trained it three times on 600,000 sounds, 27 minutes each, and kept the best. On the same long exam, the old network obeyed 93 orders out of 100, missed 5 and mixed up 2. The new one obeys 91, misses 7 and mixes up 1. In exchange, it is much harder to fool: 1 other word in 15 moves the rocket, instead of 1 in 7. It was also more careful, so being 60% sure is now enough, instead of 80%.
