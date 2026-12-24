---
title: Highway
summary: "Drive flat out, jump over cars and fly over trucks, for as long as you can."
ai: ["Convolutional (CNN) and recurrent (GRU) neural networks", "Supervised learning and evolution strategy"]
kind: Game
order: 17
demo: highway
---

One rule: go as fast and as far as possible. The first crash ends the run. Zoom never drives below 150 km/h, and this limit rises as the road gets busier.

Now and then, a row of cars and trucks takes all four lanes. There is no gap to find, so Zoom has to jump. A jump clears a car. Clearing a truck takes the thrusters too, and they empty the tank in about a second. It fills up again while the wheels are on the road.

The AI does not get the positions of the others. It has a camera on the roof, which gives a small gray picture, 96 dots wide and 40 high, 20 times per second. A first network, a CNN, searches it for cars and trucks. A second one, a GRU, drives. A picture does not show how fast the others go, nor what was there a moment ago, so the GRU keeps what matters in a memory of 32 numbers.
