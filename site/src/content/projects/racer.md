---
title: Racer
summary: A new track every time, 15 bends, and rivals to beat. Get to the finish as fast as you can.
kind: Game
order: 6
demo: racer
---

A racing game seen from above, in the spirit of Trackmania. Accelerate on the straights, and brake before the bends. The car slides a little when it turns, so the whole width of the road counts: go in wide and cut close to the inside.

## Race against the others

Pick your rivals under the track. Everyone starts at the same time on the same track, and cars pass through each other, so only speed counts. Their times appear next to their names.

Until AIs are trained, the rivals are simple bots that know the track: they steer towards the next stretch of road and brake more or less late.

## What an AI will see

Lines leave the center of the car in every direction, inside an oval that reaches further ahead than behind. Each line measures how far the edge of the road is, or says that there is none that close. The AI gets these distances, its speed, its slide and the position of its wheel, and nothing else: it does not know the track. You can show these lines around your own car, from 8 to 32 of them.

## Tracks that draw themselves

Each track starts from a random spot and moves forward one to three tiles at a time, turning left or right after each stretch. If it runs into itself or into the edge, it is thrown away and another one is tried, until 15 bends fit.

## Next

AIs will learn to drive on many of these tracks at once, so that they learn to drive and not to memorise a single track. They will then take the place of the bots.
