# TimLab

My portfolio, online at **[timthieffenat.github.io/TimLab](https://timthieffenat.github.io/TimLab/)**.

[![The TimLab home page](site/public/share.png)](https://timthieffenat.github.io/TimLab/)

It presents my work and studies in AI, and a few personal projects. Most of them can be tried on the page. The site exists in English and in French.

## Games and AIs

The AIs were saved at several points of their training, from the first tries to the last, so you can pick one and see how it plays.

- **Snake**: an AI trained with the evolution strategy of NeuroTrain, whose best network fills the board about 97 times out of 100. You choose how far it sees, the size of its network and the size of the board, or you play yourself.
- **Pong**: play against the AI, or put two stages of its training against each other.
- **Racer**: a top-down racing game on random tracks, against up to ten AIs that sense how far the edges of the road are.
- **Walker**: pick a body and its legs, and see how an AI learned to walk with them. This one is trained by evolution.
- **Flappy**: a hundred birds evolve together with a genetic algorithm. Watch the whole flock at six generations, or fly with it.
- **Maze**: a snake learns the way out with a table and no network. Watch what it knows light up on the floor, or find the exit yourself, in the dark.
- **Digits**: draw a digit, and a convolutional network reads it as you go. What its filters see lights up next to your drawing.
- **Parkour**: a block that slides without friction learns to jump from platform to platform, above the void.
- **Mover**: a sliding cube carries a block from A to B in closed rooms, jumping with it, and sometimes using another block as a step.
- **Cat and Mouse**: two sliding blocks, each with its own network, learn to chase and to escape in closed rooms. Watch them, or take the place of either one.
- **Rocket**: say go, left or right, and climb to orbit between parachutes, planes and satellites. A small network with a memory, a GRU, hears the three words, inside the browser.
- **Hoot**: think of an animal, and a robot owl finds it with yes or no questions. It is a random forest of 1, 4 or 16 decision trees, all of them on screen, or an XGBoost.
- **Highway**: a car that drives flat out, passes everyone, jumps and flies a little, for as long as it can. A convolutional network finds the others in the picture of its camera, and a GRU, a network with a memory, drives.
- **Bullseye**: a first-person shooting course against the clock. Run, jump, hit the red targets near the middle and spare the green ones, on five courses or on random ones, with the ghost of your best run.
- **Chess**: play against five neural networks that read the board in five different ways, or watch them face each other. They learned alone, by playing against themselves, and a tournament ranks them.
- **Dogfight**: two fighter planes duel over mountains and lakes. A small network flies each one, trained against a drone, a scripted pilot and its own earlier generations. Watch them, or take the green plane.

## Other projects

- **[NeuroTrain](https://github.com/TimThieffenat/NeuroTrain)**: my deep learning library in Python, on top of NumPy. It trained the AIs of Snake, Pong, Racer, Walker, Flappy, Maze, Digits, Parkour, Mover, Cat and Mouse, Rocket, Hoot, Highway, Bullseye, Chess and Dogfight. Its page explains the models it contains, with an animation for each.
- **RiffFinder** and **RiffFinder Bass**: Android apps for guitarists and bass players. The fretboard and some patterns can be played in the browser.
- **[MineMaster](https://minemaster.pening.fr/)**: a collectible card game in the browser, inspired by Minecraft, with accounts, trades and battles.
- **PerfectPitch**: an Android ear-training game, with a round to try.

## Under the hood

The site is static, built with [Astro](https://astro.build), with [Three.js](https://threejs.org) for the 3D. It lives in `site/`.

The AIs are trained in Python, in `workshop/`, and exported as JSON files. The networks then run directly in the browser, so what you see is a live game and not a recording. To make that work, the rules of each game exist twice, in Python and in JavaScript.

## Credits

Guitar and bass samples: FluidR3 GM by Frank Wen, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
