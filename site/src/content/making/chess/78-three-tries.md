---
title: "Three chances for everyone"
kind: Training
---

A training also depends on luck: the same settings with other random numbers give another network. So I trained each network three times, then made these 15 networks play 400 games against each other and against the piece counter: 48,000 games. A new one only replaced the first if it was at least 20 points better, because less could be luck. Only Attention changed, from 889 to 914. The CNN got 1,074, 1,078 and 1,068, the GRU 1,001, 1,001 and 979, Switches 944, 933 and 943, and Squares 821, 826 and 819. Luck moves a network by 25 points at most, but there are 250 points between the CNN and Squares: what counts is the way they read the board.
