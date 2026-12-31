---
title: Half the size, just as good
kind: Training
---

If bigger does not help, how small can it be? Networks of 32, 24, 16 and 8 neurons copied the one of 64, which finishes 69% of the hardest courses, on average over the five choices of checkpoints. They reached 67, 62, 57 and 39%. With no neurons between the inputs and the outputs, it was 24%, even after evolution.

At first, evolution did nothing for 32 neurons: still 67% after 200 generations. What worked was to copy four times longer, then to go on for 400 generations with smaller steps and more courses: 70%, and 69% in a second training. With the same recipe, 24 neurons stopped at 67%. So the cube now has 32.

I also tried to take inputs away, one group at a time. Nearly all of them matter: without the edges, a network of 32 falls from 67 to 44%. Only eight could go for free, about blocks to carry and a target that moves: on these courses, they were always zero.
