# To do

## 1. In progress

- [x] Snake: publish the 36 new networks (six ranges of sight, up to the whole board, and six network sizes) in place of the temporary ones
- [x] Snake: update its page: what the AI sees, what sight changes and why it loses
- [x] Snake: its "How it learned" curves
- [ ] Snake: train the networks again, so that they fill the board much more often
- [ ] Walker: train and publish the 9 shapes with 6 legs (18 of 27 shapes are ready), then add `site/tests/walker.test.js`
- [x] Walker: redraw the scene with the 3D engine of the games
- [ ] Walker: two events, endless and 100 metres, each with its own training and top 10
- [x] Pong and Racer: drop-down menus in the style of the website
- [x] Pong: richer graphics
- [ ] Racer and Walker: the same trees and grass, light enough to stay smooth
- [ ] Racer: top 10 of the AIs, with their times on the track shown
- [x] Style guide: its page, `/style/`, and a test that keeps colors and text sizes in one place
- [ ] Style guide: check every page against it, on a computer and on a phone
- [x] NeuroTrain page: a 3D landscape that all seven optimizers explore together

## 2. Go live

- [x] Choose the hosting: GitHub Pages
- [x] Create the public GitHub repository
- [x] Write every internal address with `url()`, so that links work under `/TimLab/`
- [ ] Add `.github/workflows/deploy.yml`, which tests, builds and publishes the website on every push (Tim)
- [ ] On GitHub: Settings, Pages, Source: GitHub Actions (Tim)
- [ ] Check every page online, on a computer and on a phone
- [ ] Choose a domain name, optional (Tim)

## 3. Next

- [ ] Review the texts of the home page, the About page and the projects (Tim)
- [ ] Add download links for RiffFinder, RiffFinder Bass and PerfectPitch

## 4. Ideas, to start when Tim says so

- [ ] Flappy Bird: a population of AIs that evolves with a genetic algorithm
- [ ] Maze: an agent that learns with Q-learning, its map of values shown live
- [ ] Digits: the visitor draws one, and the CNN of NeuroTrain recognises it in the browser (`site/src/demos/neurotrain.js` cannot run a CNN yet)
- [ ] Connect Four: the visitor plays against the AI
- [ ] A simulation without AI: flocking birds, fluid or Game of Life

## Done

- [x] Website: home page as a light résumé, About page, one page per project, "page not found" page
- [x] Workshop: one training program for Snake, Pong and Racer, which records the loss and the scores
- [x] Snake: play it yourself or choose the AI's network, training and board, and watch its network light up
- [x] Pong: play against an AI at ten points in its training, or let two AIs face each other
- [x] Racer: random tracks with 15 bends, and a race against up to ten AIs that see with lines
- [x] Walker: physics, training by evolution, all the shapes with 2 legs, and the top 10
- [x] "How it was made" on the pages of the four games, "How it learned" curves for Pong, Racer and Walker
- [x] NeuroTrain page: a small animation for each kind of model
- [x] RiffFinder, RiffFinder Bass and PerfectPitch: pieces of the apps to try, with sound
- [x] Tests: same rules in Python and JavaScript for Snake, Pong and Racer
