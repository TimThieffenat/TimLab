---
title: Highway
summary: "Drive flat out, jump over cars and fly over trucks, for as long as you can."
ai: ["CNN and GRU neural networks", "Supervised learning, then reinforcement learning (PPO)"]
kind: Game
order: 17
demo: highway
networks:
  - { family: cnn, name: CNN, parameters: 54340 }
  - { family: rnn, name: GRU, parameters: 5031 }
---

One rule: go as fast and as far as possible. The first crash ends the run. Zoom never drives below 200 km/h, and this limit rises as the road gets busier.

Now and then, a row of cars and trucks takes all four lanes. There is no gap to find, so Zoom has to jump. A jump clears a car. Clearing a truck takes the thrusters below too, and they empty the tank in less than two seconds.

Zoom has twelve small thrusters, in four groups that work on their own. Those below lift it, those behind push it past 300 km/h, those in front brake hard, and those on the sides throw it to the left or to the right, even in the air, where the wheels can hardly turn it. They all drink from the same tank, which fills up again while the wheels are on the road.

The AI does not get the positions of the others. It has a camera on the roof, which gives a small gray picture, 96 dots wide and 40 high, seven times per second. A first network, a CNN, searches it for cars and trucks. A second one, a GRU, drives. A picture does not show how fast the others go, nor what was there a moment ago, so the GRU keeps what matters in a memory of 32 numbers.
