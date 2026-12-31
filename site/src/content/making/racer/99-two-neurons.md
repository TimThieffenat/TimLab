---
title: Two neurons are enough
kind: Training
---

The largest driver had two layers of 32 neurons. Could a much smaller one do as well? Not with deep Q-learning: with 4 neurons, one try out of three finished 99 tracks out of 100, and the two others only 2.

So I changed two things. The network no longer picks one of six moves, it gives two answers: the wheel and the pedal. And it learns by evolution, with the left side as the mirror of the right. The first tries stayed stuck: the car crawled with a foot on the brake, because driving faster without knowing when to brake ends in the grass. Evolving only the 14 numbers that are really free, from zero, got them out of it. Even so, 4 tries out of 24 never learned to drive fast.

On the 100 tracks of this page, the best driver now needs 11.6 seconds on average, against 12 for the two layers of 32. It pays for it with one track out of 100, which it does not finish.
