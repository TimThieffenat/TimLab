---
title: Chess
ai: ["Five kinds of neural networks, the CNN plays best", "Reinforcement learning (self-play)"]
summary: "Play against Hoot, the robot owl. It thinks with one of five neural networks that read the board in five different ways."
kind: AI
order: 19
demo: chess
networks:
  - { family: cnn, name: CNN, parameters: 36897 }
  - { family: rnn, name: GRU, parameters: 13473 }
  - { family: neurons, name: Switches, parameters: 51329 }
drawings: # one for each title below, from src/home/scenes/story/
  - scene: readings
    label: "Five ways to read the same chessboard, one after the other: square by square, one kind of piece at a time, with a small sliding filter, row by row, and a piece that looks at all the others."
  - scene: alone
    label: "A real game that the best network played against itself, with a bar on the side that shows how sure it is that white will win."
  - scene: ahead
    label: "Five moves and the replies to each. Some replies stay dark: they are not worth a look. The best move lights up."
  - scene: looks
    label: "The same position five times. The pieces that matter the most to each network stand on green squares."
---

Nobody taught these networks how to play. They know the rules, and nothing else: not even that a queen is worth more than a pawn.

## Five ways to read a board

All five answer the same question: how good is this position for the player about to move? What changes is how the board reaches them.

- **Squares** gets one number per square, from 1 for a pawn to 6 for a king, and negative for the opponent. It is the simplest idea, and a confusing one: nothing says that a 3 is not simply half of a 6.
- **Switches** gets 768 inputs that are on or off, one for each kind of piece on each square. A knight in the center has a switch of its own.
- **CNN** gets twelve pictures of the board, one per kind of piece, and looks for patterns with small filters, as Digits does with handwriting.
- **GRU** reads one row after the other, from its own side to the other, and keeps what matters in a memory, as Rocket does with sounds.
- **Attention** gets the list of the pieces. Each one looks at all the others and picks those that matter to it. The networks that write text work this way.

## Learning alone

Each network plays against itself, thousands of times. After a game, it goes back over every position and compares what it thought there with what happened next. If it felt safe and lost a piece on the next move, it corrects itself a little. This way, the end of the game slowly spreads back to the moves that led to it.

They all had the same lessons: the same number of games and the same settings. Only the way they read changes.

## Looking ahead

A network only gives an opinion on a position. To play, it needs a little calculation: it tries each of its moves, then each reply, and keeps the move whose worst reply hurts the least. When a reply is already bad enough, there is no need to look at the others.

One more rule matters a lot. If the last move takes a piece, the search follows the captures to the end. Otherwise it would happily take a pawn with its queen, without seeing that the queen is taken next.

## What each one looks at

Press “What it looks at” during a game. I take each piece off the board, one at a time, and ask the network again. The more its opinion changes, the greener the square. That is how you can tell what it has understood: a good player cares about the queens, and about the pieces that attack.
