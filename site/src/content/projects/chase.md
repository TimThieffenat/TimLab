---
title: Cat and Mouse
summary: "Whisk the cat chases Nibble the mouse, each trained against the other."
ai: ["Two neural networks", "Evolution strategy"]
kind: AI
order: 14
demo: chase
family: neurons
parameters: 1365
drawings: # one for each title below, from src/home/scenes/story/
  - scene: pursuit
    label: "A mouse runs around a square room. A cat follows it, and a line links them."
  - scene: step
    label: "A mouse lifts a loose block above its head, puts it down in front of a high block, and climbs on both."
  - scene: door
    label: "A mouse carries a loose block to a nook between two walls, goes in, and keeps the block behind it. A cat bumps into the block and cannot get in."
  - scene: shield
    label: "A mouse stands still and holds a loose block in front of it. A cat circles around, and the block turns to stay between them."
  - scene: strategy
    label: "A white ball climbs a hill. At each step, twelve copies leave in pairs on opposite sides of it, the higher half light up, and the ball moves toward them."
  - scene: seesaw
    label: "A cat and a mouse stand on the two ends of a seesaw, which tips toward one, then toward the other."
---

Whisk, the cat, and Nibble, the mouse, are two cubes that slide without friction in a closed room. The cat wins when it touches the mouse, the mouse when it lasts 20 seconds. The cat is a little heavier and slower, and leaves two seconds late.

## What each one sees

Twenty times a second, 77 numbers tell each cube how it slides, how far the walls are, where a jump could land, where the nearest loose block lies, and where the other one is. Its network has a single layer of 32 neurons, and answers with seven: two to push, one to jump, one to hold a block, and three to move that block around itself.

The cat looks toward the mouse. The mouse has no goal at all: for it, ahead is straight away from the cat. It also knows where the center of the room is, and how long the cat still has to wait. Where to go, and what to do with the blocks, is up to its network.

## Three games, one body

Neither of them starts from zero. The same cube first learned to jump from platform to platform in [Parkour](../parkour/), then to carry blocks in [Mover](../mover/). Every cat and every mouse begins with that network, so in the very first round they already slide, brake and jump.

They leave behind what only made sense there, like the button and the gray block. For the cat, the target is now the mouse, and it never stops moving. For the mouse, the target is gone. What neither of them knows yet is the other one.

## A door in its arms

It was not always so. In my first versions, a simple rule gave the mouse a shelter to run to, four times a second. Both could carry the loose blocks, and neither did: a block in the arms makes you slower, and nothing in those rooms made up for it.

So I built nooks: two short walls, just far enough apart for a mouse. With a loose block held behind it, not too high and not too low, nothing gets past. If the mouse lets go, the cat can take the block away.

No mouse found the trick alone. The rule had to point at the nook, and two rounds out of three had to begin with a block already in its arms. Then it worked: the mice held a block 63% of the time, and the cats fell from 68% to 36% of the rounds. But I had given them the answer.

## A shield nobody asked for

I started again from the beginning, and removed everything that could hint at the nooks: no shelter, no rule, no block in the arms at the start. The mice found something else. A block held toward the cat is a shield, and it works anywhere. In 120 generations, the cats went from 84% to 34%.

The block turned around the mouse faster than any cat could run around it, so a faster cat changed nothing. I made the blocks heavy instead: the arms now turn them slowly. At 2 meters per second, the shield still won. At half a meter per second, it was of little use, and the cats won four rounds out of five. The game of today is in between.

All these versions are still there: choose one under the game, and watch the AIs of that time.

## Old opponents

Three cats and three mice grow up together, and the opponents are drawn at random. The evolution strategy of [NeuroTrain](../../engine-room/) tries 128 slightly different copies of each network, and follows the ones that do best. Half of the rounds take place in the four rooms of this page, the other half in rooms drawn at random, so nobody can learn a room by heart.

There is a trap. A cat that only meets the mice of today can forget how to catch those of yesterday, and both sides end up going around in circles. So half of the opponents come from earlier generations.

## The balance tips

In the first round, the cats win 81% of the time. Then the mice wake up. After 95 generations, the score is down to 60%: the cats got better, but the mice much more. From there on, the two sides keep pace, and it ends at 58%. That is an average: the cats win 72% of the rounds in the rooms drawn at random, but only 45% in the four rooms of this page.

These networks are also the smallest I have tried that still play this well. Before them, I compared four sizes, up to two layers of 64 neurons, and two layers of 32 came out ahead. A single layer of 32, retrained from the new Mover, does better on both sides: against the same opponents, its cats win 62% of the rounds instead of 58%, and its mice get away 48% of the time instead of 42%. I trained it four times, and this page keeps the best.

And the nooks? They stay almost empty. Left to themselves, the mice use the whole room: they cross about half of the floor in a round, against a quarter when a rule showed them the way. In my four trainings, only two mice out of twelve still spend most of their time behind a block. The others would rather run.
