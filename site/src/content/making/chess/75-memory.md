---
title: "Ten gigabytes for one network"
kind: Training
---

I trained the five networks at the same time, and Attention stopped after 8,000 games: it had filled 10 GB of memory. For each lesson, NeuroTrain keeps every step of the calculation to be able to go back through it, and Python was too slow to throw the old ones away. Now I empty the bin every ten lessons, and the same training stays under 2 GB. Attention had to start again from zero.
