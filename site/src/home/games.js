// The games of the home page. They use the rules and the views of demos/, and play by themselves:
// Snake, Walker, Flappy, Maze, Digits, Parkour, Mover, Cat and Mouse and Hoot with their trained AIs, Pong, Racer, Rocket, Highway and Bullseye with simple players.
// Each one takes its canvas and returns { stepMs, step(), draw(progress, elapsed) }, or null without 3D support.
import snakeAI from '../data/snake/00200.json';
import parkourAI from '../data/timelines/parkour.json';
import { aim, STEP_MS as PARKOUR_MS } from '../demos/blocks/physics.js';
import { createBlocksView } from '../demos/blocks/view.js';
import { createBot } from '../demos/bullseye/bot.js';
import { COURSES as RANGES, lay } from '../demos/bullseye/courses.js';
import { Bullseye, STEP_MS as BULLSEYE_MS } from '../demos/bullseye/game.js';
import { createBullseyeView } from '../demos/bullseye/view.js';
import { Chase, STEP_MS as CHASE_MS } from '../demos/chase/game.js';
import { brainOf as chaserOf, stages } from '../demos/chase/networks.js';
import { drawing, placeOf, snapshot } from '../demos/chase/players.js';
import rooms from '../demos/chase/rooms.json';
import { Chess, fromOf, toOf } from '../demos/chess/game.js';
import { createChessView } from '../demos/chess/view.js';
import chessGame from '../data/chess/shown.json';
import walkerAI from '../data/timelines/walker/person-human-2.json';
import digitsAI from '../data/digits/2000000.json';
import { createReader } from '../demos/digits/cnn.js';
import { createWriter, ink, prepared } from '../demos/digits/pen.js';
import { createDigitsView } from '../demos/digits/view.js';
import { Flock, STEP_MS as FLAPPY_MS } from '../demos/flappy/game.js';
import { brainOf, likeness, timeline as flocks } from '../demos/flappy/networks.js';
import { createFlappyView } from '../demos/flappy/view.js';
import { STEP_MS as MAZE_MS } from '../demos/maze/game.js';
import { Learner } from '../demos/maze/learner.js';
import { mazesOf } from '../demos/maze/mazes.js';
import { Highway, LONG, STEP_MS as HIGHWAY_MS } from '../demos/highway/game.js';
import { createHighwayView } from '../demos/highway/view.js';
import { createMazeView } from '../demos/maze/view.js';
import { Mover, ROOMS, STEP_MS as MOVER_MS } from '../demos/mover/game.js';
import { timeline as movers } from '../demos/mover/networks.js';
import { bestAction, predict } from '../demos/neurotrain.js';
import { blocks, COURSES, Runner } from '../demos/parkour/game.js';
import { PADDLE, Pong } from '../demos/pong/game.js';
import { createPongView } from '../demos/pong/view.js';
import { botAction } from '../demos/racer/bots.js';
import { Racer, STEP_MS } from '../demos/racer/game.js';
import { createRacerView } from '../demos/racer/view.js';
import { play as guess, questions, read, trees, truth } from '../demos/hoot/forest.js';
import { createHootView } from '../demos/hoot/view.js';
import { Rocket, STEP_MS as ROCKET_MS } from '../demos/rocket/game.js';
import { createRocketView } from '../demos/rocket/view.js';
import { color } from '../demos/scene.js';
import { Snake } from '../demos/snake/game.js';
import { createSnakeView } from '../demos/snake/view.js';
import { STEP_MS as WALKER_MS, Walker } from '../demos/walker/game.js';
import { createWalkerView } from '../demos/walker/view.js';
import { aquarium } from './aquarium.js';
import { mix } from './scenes/parts.js';

const REST = 8; // steps between the end of a game and the next one

function snake(canvas) {
  const view = createSnakeView(canvas, color('--sun'));
  if (!view) return null;
  let game, tail, food, wait;
  const restart = () => {
    game = new Snake();
    [tail, food, wait] = [game.body.at(-1), game.food, 0];
  };
  restart();
  return {
    stepMs: 110,
    step() {
      if (game.done) return ++wait > REST && restart();
      const last = game.body.at(-1);
      const { length } = game.body;
      const before = game.food;
      game.step(bestAction(snakeAI.model, game.observe()));
      if (game.done && game.food) return; // it died without moving
      food = before;
      tail = game.body.length > length ? null : last;
    },
    draw: (progress) => view({ game, tail, food, progress: game.done ? 1 : progress }),
  };
}

function pong(canvas) {
  const view = createPongView(canvas);
  if (!view) return null;
  let game = new Pong();
  const look = () => ({ x: game.x, y: game.y, vx: game.vx, tops: game.paddles, points: game.score[0] + game.score[1] });
  let before = look();
  // Each player follows the ball once it is coming.
  const follow = (player) => {
    if (game.vx > 0 !== Boolean(player)) return 0;
    const gap = game.y + 0.5 - (game.paddles[player] + PADDLE / 2);
    return gap < -0.6 ? 1 : gap > 0.6 ? 2 : 0;
  };
  return {
    stepMs: 65,
    step() {
      if (game.done) game = new Pong();
      before = look();
      game.step([follow(0), follow(1)]);
      const scored = look().points !== before.points;
      if (!scored && Math.sign(game.vx) !== Math.sign(before.vx)) view.flash(before.vx < 0 ? 0 : 1);
    },
    draw(progress, elapsed) {
      const jumped = look().points !== before.points; // after a point the ball is back in the middle
      const share = jumped ? 1 : progress;
      view.draw({
        x: mix(before.x, game.x, share),
        y: mix(before.y, game.y, share),
        tops: game.paddles.map((top, player) => mix(before.tops[player], top, progress)),
        jumped,
        elapsed,
      });
    },
  };
}

function racer(canvas) {
  const view = createRacerView(canvas);
  if (!view) return null;
  let game, before, action, wait;
  const look = () => ({ x: game.x, y: game.y, heading: game.heading, wheel: game.wheel });
  const restart = () => {
    game = new Racer(Math.random, undefined, true);
    [before, action, wait] = [look(), 0, 0];
    view.setTrack(game.track);
  };
  restart();
  return {
    stepMs: STEP_MS,
    step() {
      if (game.done) {
        before = look();
        if (++wait > REST * 5) restart();
        return;
      }
      const was = look();
      action = botAction(game, 0.09);
      game.step(action);
      view.mark(game);
      // A car put back on the road does not slide there.
      before = Math.hypot(game.x - was.x, game.y - was.y) > 0.2 ? look() : was;
    },
    draw: (progress, elapsed) => view.draw({ before, game, action, rivals: [], progress, close: true, elapsed }),
  };
}

function walker(canvas) {
  const view = createWalkerView(canvas);
  if (!view) return null;
  let game, before, wait;
  const look = () => ({ x: [...game.x], y: [...game.y] });
  const restart = () => {
    game = new Walker({ body: 'person', legs: 'human', count: 2 });
    [before, wait] = [look(), 0];
    view.setWalker(game, 'person');
  };
  restart();
  return {
    stepMs: WALKER_MS,
    step() {
      before = look();
      if (!game.done) game.step(predict(walkerAI.at(-1).model, game.observe()));
      else if (++wait > REST * 5) restart();
    },
    draw: (progress, elapsed) => view.draw({ before, game, progress, elapsed }),
  };
}

function flappy(canvas) {
  const birds = flocks.at(-2); // good, but many still fall on the way
  const view = createFlappyView(canvas, birds.genomes.length);
  if (!view) return null;
  const brains = birds.genomes.map((_, bird) => brainOf(birds, bird));
  let flock, before, wait;
  const look = () => ({ x: flock.x, y: [...flock.y], speed: [...flock.speed] });
  const restart = () => {
    flock = new Flock(brains.length);
    [before, wait] = [look(), 0];
    view.setFlock(likeness(birds));
  };
  restart();
  return {
    stepMs: FLAPPY_MS,
    step() {
      before = look();
      if (!flock.done) flock.step(brains.map((brain, bird) => flock.alive[bird] && bestAction(brain, flock.observe(bird))));
      else if (++wait > REST * 5) restart();
    },
    draw: (progress, elapsed) => view.draw({ before, flock, progress, elapsed }),
  };
}

function maze(canvas) {
  const view = createMazeView(canvas);
  if (!view) return null;
  const learner = new Learner(mazesOf(8)[0]);
  let from = 0, move = -1, wait = 0;
  const restart = () => {
    learner.goTo(20); // the light is still on its way to the start
    view.setMaze(learner.maze);
  };
  restart();
  return {
    stepMs: MAZE_MS,
    step() {
      from = learner.maze.square;
      if (!learner.maze.done) return void (move = learner.step());
      move = -1;
      if (++wait < REST) return;
      if (learner.game < 60) learner.next();
      else restart();
      from = wait = 0;
    },
    draw: (progress, elapsed) => view.draw({ maze: learner.maze, from, move, progress, elapsed, learner }),
  };
}

// The page writes digits, and the network looks at them.
function digits(canvas) {
  const view = createDigitsView(canvas, digitsAI.model);
  if (!view) return null;
  view.setModel(digitsAI.model);
  const read = createReader(digitsAI.model);
  const writer = createWriter();
  let drawn = 0; // points on the board
  const look = (strokes) => {
    const count = strokes.flat().length;
    if (count === drawn && strokes.length === writer.whole.length) return;
    drawn = count;
    view.show(ink(strokes), read(prepared(strokes)));
  };
  look(writer.whole);
  return { stepMs: 40, step: () => look(writer.next(40)), draw: (_, elapsed) => view.draw(elapsed || 1000) }; // without motion, the digit is there at once
}

function parkour(canvas) {
  const view = createBlocksView(canvas);
  if (!view) return null;
  let game, before, wait;
  const restart = () => {
    game = new Runner(COURSES.slalom);
    [before, wait] = [[...game.slider], 0];
    view.setPlace({ blocks: blocks(game.course) });
  };
  restart();
  return {
    stepMs: PARKOUR_MS,
    step() {
      before = [...game.slider];
      if (game.done) return ++wait > REST * 3 && restart();
      game.step(predict(parkourAI.at(-1).model, game.observe()));
    },
    draw(progress, elapsed) {
      const [x, y, z, vx, , vz] = game.slider.map((value, i) => mix(before[i], value, progress));
      view.draw({ players: [{ kind: 'runner', at: [x, y, z], way: [vx, vz] }], goal: game.course[game.target]?.slice(0, 3), elapsed });
    },
  };
}

function mover(canvas) {
  const view = createBlocksView(canvas);
  if (!view) return null;
  let game, before, now, wait, round = 2; // the first room with a gap
  const look = () => [game.slider.slice(0, 3), ...game.world.falling.map((_, block) => game.where(block))];
  const restart = () => {
    game = new Mover(ROOMS[round++ % ROOMS.length]);
    const [wide, deep] = game.size;
    view.setPlace({ room: [-wide, -deep, wide, deep, 3], blocks: game.blocks });
    before = now = look();
    wait = 0;
  };
  restart();
  return {
    stepMs: MOVER_MS,
    step() {
      if (game.done) return ++wait > REST * 3 && restart();
      game.step(predict(movers.at(-1).model, game.observe()));
      [before, now] = [now, look()];
    },
    draw(progress, elapsed) {
      const [at, ...crates] = now.map((end, n) => end.map((value, axis) => mix(before[n][axis], value, game.done ? 1 : progress)));
      view.draw({
        players: [{ kind: 'runner', at, way: [game.slider[3], game.slider[5]], holds: game.held >= 0, block: game.held < 0 ? undefined : crates[game.held] }],
        crates: crates.map((spot, block) => ({ at: spot, cargo: block === 0 })), goal: game.button, pressed: game.won, close: true, elapsed,
      });
    },
  };
}

function chase(canvas) {
  const view = createBlocksView(canvas);
  if (!view) return null;
  const brains = [0, 1].map((side) => chaserOf(side, stages.length - 1, 0));
  const places = Object.values(rooms);
  let game, before, after, wait, round = 0;
  const restart = () => {
    const room = places[round++ % places.length];
    game = new Chase(room);
    [before, wait] = [after = snapshot(game), 0];
    view.setPlace(placeOf(room));
  };
  restart();
  return {
    stepMs: CHASE_MS,
    step() {
      before = after;
      if (game.done) return ++wait > REST * 5 && restart();
      game.step(brains.map((brain, side) => {
        const { seen, dx, dz } = game.observe(side);
        return aim(predict(brain, seen), dx, dz);
      }));
      after = snapshot(game);
    },
    draw: (progress, elapsed) => view.draw({ ...drawing(before, after, progress), close: true, elapsed }),
  };
}

// Nobody speaks here: the rocket is told where the way is free.
function rocket(canvas) {
  const view = createRocketView(canvas);
  if (!view) return null;
  let game, before, wait;
  const restart = () => {
    game = new Rocket();
    [before, wait] = [{ x: 0, height: 0 }, 0];
    view.reset();
  };
  restart();
  return {
    stepMs: ROCKET_MS,
    step() {
      before = { x: game.x, height: game.height };
      if (game.done) return ++wait > REST * 8 && restart();
      if (!game.launched && ++wait > REST * 4) [game.launched, wait] = [true, 0];
      const word = game.x === game.lane && game.advice;
      if (word) game.say(word);
      game.step();
    },
    draw: (progress, elapsed) => view.draw({ before, game, progress, elapsed }),
  };
}

export { snakeAI }; // also plays at the top of the home page (scenes/pixels.js)
// Hoot plays with four trees, against someone who thinks of one animal after another and never makes a mistake.
function hoot(canvas) {
  const TREES = 4;
  const view = createHootView(canvas, trees, () => null);
  if (!view) return null;
  view.setCount(TREES);
  let game, step, animal = 0;
  const show = () => {
    const asked = game.asked.slice(0, step);
    view.show(read(TREES, game.known.map((answer, question) => (asked.includes(question) ? answer : undefined))), step);
  };
  const restart = () => {
    animal = (animal + 37) % 132;
    game = guess(TREES, questions.map((_, question) => truth(animal, question)));
    step = 0;
    show();
  };
  restart();
  step = 6; // the first picture already has fallen leaves
  show();
  return {
    stepMs: 1300,
    step() {
      if (++step > game.asked.length + 3) restart();
      else if (step <= game.asked.length) show();
    },
    draw(progress, elapsed) {
      const over = step >= game.asked.length;
      view.draw(elapsed, over ? 'happy' : progress < 0.6 ? 'think' : 'idle', over ? [0, 0] : [0.6, 0.12]);
    },
  };
}

// Goes to the freest lane, with its thrusters when it is in a hurry, and jumps when even that one is not free.
function overtake({ car, traffic }) {
  const free = [-1.5, -0.5, 0.5, 1.5].map((x) => {
    const ahead = traffic.filter((t) => t.used && Math.min(Math.abs(t.x - x), Math.abs(t.to - x)) < 0.75 && t.s + t.long / 2 > car.s - LONG);
    const gaps = ahead.map((t) => (t.s - car.s - (t.long + LONG) / 2) / Math.max(1, car.ahead - t.speed)); // in seconds
    return { x, gap: Math.min(3, ...gaps) - 0.25 * Math.abs(x - car.x), tall: ahead.some((t) => t.tall > 1 && t.s - car.s < 12) };
  });
  // A lane further away is no better than the one to cross to get there.
  const at = free.findIndex(({ x }) => Math.abs(x - car.x) <= 0.5);
  free.forEach((lane, n) => { if (Math.abs(n - at) > 1 && Math.min(...free.slice(Math.min(n, at) + 1, Math.max(n, at)).map(({ gap }) => gap)) < 0.4) lane.gap = -1; });
  const best = free.reduce((a, b) => (b.gap > a.gap ? b : a));
  const here = free.reduce((a, b) => (Math.abs(b.x - car.x) < Math.abs(a.x - car.x) ? b : a));
  const slow = here.gap < 0.75 && best.gap < 1.1;
  const turn = Math.max(-1, Math.min(1, 2.5 * (best.x - car.x) - 0.3 * car.aside));
  return [turn, 1, slow && here.gap < 0.38 ? 1 : -1, here.tall ? 1 : -1, here.gap > 1.5 && car.fuel > 0.8 ? 1 : 0, here.gap < 1.2 ? turn : 0, 0];
}

function highway(canvas) {
  const view = createHighwayView(canvas);
  if (!view) return null;
  let game, action, wait;
  const restart = () => {
    [game, action, wait] = [new Highway(), [0, 1, -1, -1, 0, 0, 0], 0];
    view.reset(game);
  };
  restart();
  return {
    stepMs: HIGHWAY_MS,
    step() {
      if (game.crashed) return ++wait > REST * 5 && restart();
      view.keep(game);
      action = overtake(game);
      game.step(action);
    },
    draw: (progress, elapsed) => view.draw({ game, action, progress: game.crashed ? 1 : progress, elapsed }),
  };
}

function bullseye(canvas) {
  const view = createBullseyeView(canvas);
  if (!view) return null;
  const course = lay(RANGES.rooftops);
  view.setCourse(course, 'rooftops');
  let game, bot, wait;
  const restart = () => {
    [game, wait] = [new Bullseye(course), 0];
    bot = createBot(game, { calm: 7, quick: 0.07 });
    view.reset(game);
  };
  restart();
  return {
    stepMs: BULLSEYE_MS,
    step() {
      if (game.done) return ++wait > REST * 5 && restart();
      const input = bot();
      const hit = input.fire && game.shoot();
      if (hit) view.fire(hit);
      game.step(input);
    },
    draw: (progress, elapsed) => view.draw({ game, progress: game.done ? 1 : progress, elapsed, soft: true }),
  };
}

// Chess replays games of the tournament, already chosen when they were played: thinking here would slow the page down.
function chess(canvas) {
  const view = createChessView(canvas);
  if (!view) return null;
  const { moves } = chessGame;
  let game, wait;
  const restart = () => {
    [game, wait] = [new Chess(), 0];
  };
  restart();
  for (let n = 0; n < 12; n++) game.play(moves[n]); // the first picture already has pieces out
  return {
    stepMs: 1100,
    step() {
      if (game.moves.length === moves.length) return ++wait > 3 && restart();
      game.play(moves[game.moves.length]);
    },
    draw(progress) {
      const real = (square) => (game.turn ? square : square ^ 56);
      const last = game.moves.at(-1);
      const [from, to] = last === undefined ? [-1, -1] : [real(fromOf(last)), real(toOf(last))];
      view.draw({
        board: Array.from({ length: 64 }, (_, square) => (game.turn ? -game.state[square ^ 56] : game.state[square])),
        from, to, progress: Math.min(1, progress * 2.8 + (wait ? 1 : 0)),
        tint: (square) => ({ green: square === from || square === to ? 0.3 : 0 }),
      });
    },
  };
}

export const games = { aquarium, snake, pong, racer, walker, flappy, maze, digits, parkour, mover, chase, rocket, hoot, highway, bullseye, chess };
