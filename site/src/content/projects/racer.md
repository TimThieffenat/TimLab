---
title: Racer
summary: A new track every time, 15 bends, and rivals to beat. Get to the finish as fast as you can.
kind: Game
order: 6
demo: racer
---

A racing game seen from above, in the spirit of Trackmania. Accelerate on the straights, and brake before the bends. The car slides a little when it turns, so the whole width of the road counts: go in wide and cut close to the inside.

## Race against the others

The menu next to the track ranks ten AIs by their time on this very track. Pick your rivals there, or let the AI drive and follow the one you like. Everyone starts at the same time on the same track, and cars pass through each other, so only speed counts. Their times appear next to their numbers.

The networks of the ten AIs have different sizes and lines of sight, and they trained for 100 to 1,000 runs. The weakest leaves the road early on. The best two need about 14 seconds on average. The network of the rival you choose lights up as it drives.

## What an AI sees

Lines leave the center of the car in every direction, inside an oval that reaches further ahead than behind. Each line measures how far the edge of the road is, or says that there is none that close. The AI gets these distances, its speed, its slide and the position of its wheel, and nothing else: it does not know the track. You can show these lines around your own car, from 8 to 32 of them.

## Tracks that draw themselves

Each track starts from a random spot and moves forward one to three tiles at a time, turning left or right after each stretch. If it runs into itself or into the edge, it is thrown away and another one is tried, until 15 bends fit.

The AIs trained on a new track at every run, so they learned to drive and not to memorise a single track.
