---
title: "XGBoost, trained on unfinished games"
kind: Training
---

I first trained it like the forest, on players who had answered all 74 questions. In a real game it was lost, with 18% to 47% of the animals found, because it had never seen a game with only five answers. So I trained it on games stopped at any point.

The XGBoost of NeuroTrain is a simplified one, and it learned too slowly here: about 45% after 30 rounds. I kept the trees of NeuroTrain and wrote the missing part, which also measures how fast each error changes. In the final exam it finds 87% of the animals when 1 answer in 20 is wrong.
