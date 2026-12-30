---
title: Every input stays
kind: Training
---

Could the snake play with fewer inputs? "Danger" looked useless, because it mostly repeats what "Room" says. So the network of two layers of 32 neurons that sees the whole board was trained again without some of its inputs, twice for each version. With all of them, it filled 90% and 98% of its boards. Without "Danger", 91% and 92%. Without "Room", 87% and 93%. Without "Room" and "Length", 66% and 94%. Two trainings of the same version can differ more than two versions do, and no version did better. The snake keeps its 18 inputs.
