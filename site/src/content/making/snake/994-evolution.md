---
title: Evolution takes over
kind: Training
---

An evolution strategy replaced deep Q-learning. It does not judge each move: it plays whole games with 64 slightly different copies of a network, and follows the ones that end best. The prize for a full board then counts directly. With the whole board in sight, five networks out of six filled at least 90% of their boards in the first round of training.
