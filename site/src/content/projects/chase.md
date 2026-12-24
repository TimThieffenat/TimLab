---
title: Cat and Mouse
summary: "Whisk the cat and Nibble the mouse, trained one against the other, chase and escape in a closed room."
ai: ["Two neural networks", "Evolution strategy"]
kind: AI
order: 14
demo: chase
drawings: # one for each title below, from src/home/scenes/story/
  - scene: shelter
    label: "A mouse runs from corner to corner, each time toward a green square. A cat follows it, and a line links them."
  - scene: step
    label: "A mouse lifts a loose block above its head, puts it down in front of a high block, and climbs on both."
  - scene: strategy
    label: "A white ball climbs a hill. At each step, twelve copies leave in pairs on opposite sides of it, the higher half light up, and the ball moves toward them."
  - scene: seesaw
    label: "A cat and a mouse stand on the two ends of a seesaw, which tips toward one, then toward the other."
---

Whisk, the cat, and Nibble, the mouse, are two cubes that slide without friction in a closed room. The cat wins when it touches the mouse, the mouse when it lasts 20 seconds. The cat is heavier and slower, so it cannot win by just running behind.

## What each one runs to

Twenty times a second, 81 numbers tell each cube how it slides, how far the walls are, where a jump could land, where the nearest loose block lies, and where the other one is. Its network answers with seven: two to push, one to jump, one to hold a block, and three to move that block around itself.

The target of the cat is the mouse. The mouse needs one too, or it would only drift. So four times a second, a simple rule gives it a shelter: a place far from the cat and not too far from itself, on the floor or on a block it can jump on. How to get there without being caught is up to the network.

## Three games, one body

Neither of them starts from zero. The same cube first learned to jump from platform to platform in [Parkour](../parkour/), then to carry blocks in [Mover](../mover/). Every cat and every mouse begins with that network, so in the very first round they already slide, brake and jump.

What they do not know yet is each other. The four numbers about the other one are new, and at first they have no effect.

They can carry the loose blocks, to climb on them or to shut a door. At the start, they hold one a fifth of the time: a habit from Mover. By the end, the cats hardly touch them, and the mice never do. I had hoped for doors slammed in the face of the cat, but nothing in the rules asks for it, and a block in the arms makes you slower.

## Old opponents

Three cats and three mice grow up together, and the opponents are drawn at random. The evolution strategy of [NeuroTrain](../../engine-room/) tries 128 slightly different copies of each network, and follows the ones that do best. Half of the rounds take place in the four rooms of this page, the other half in rooms drawn at random, so nobody can learn a room by heart.

There is a trap. A cat that only meets the mice of today can forget how to catch those of yesterday, and both sides end up going around in circles. So half of the opponents come from earlier generations.

## The balance tips

Both sides learn at once, so the share of rounds won says little by itself. I watched for large changes, and kept the networks when it had moved by 15 points. It happened once, slowly. To find the cause, I made the cats of before play against the mice of after, and the other way around.

**Generation 95, the mice.** The cats start at 65%, climb to 71% in five generations, then slide down to 53%, although they play better than before. Their progress alone would have given them 23 more points. That of the mice took 35 away.

What did the mice learn? To watch the cat. If I hide it from the last mice, and leave them only their shelter, the cats jump from 44% back to 67%. The cats, on the other hand, lose nothing when I take away the same four numbers: their target already is the mouse.

After that, each side keeps pace with the other. The cats end at 45%, close to an even game.
