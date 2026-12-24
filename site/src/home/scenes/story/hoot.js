// Under Hoot: its real trees. One that loses its leaves question after question, nine that vote, and a question left open.
import { best, play, questions, read, trees, truth } from '../../../demos/hoot/forest.js';
import { createForest } from '../../../demos/hoot/forest3d.js';
import { balls } from '../field.js';
import { color } from '../../../demos/scene.js';
import { light, middle, size, tray } from './tools.js';

const ANIMALS = [0, 36, 64, 90]; // taken in turn
const answersOf = (animal) => questions.map((_, question) => truth(animal, question));

// Shows the trees at these places, [x, z, height], and calls next() every `pace` seconds.
function grove(stage, places, pace, next) {
  tray(stage);
  stage.look(middle, middle - 5, 34, 1.05); // lower than the other drawings: these ones are tall
  const { grown, show, move } = createForest(stage.scene, trees.slice(0, places.length));
  places.forEach(([x, z, high], n) => {
    grown[n].group.position.set(x, 0, z);
    grown[n].group.scale.setScalar(high);
    grown[n].group.visible = true;
  });
  let turn = -1;
  return (seconds, elapsed) => {
    const now = Math.floor(seconds / pace);
    if (now !== turn) next((turn = now), show);
    for (const tree of grown) move(tree, elapsed * 1000);
  };
}

// The questions of a whole game, in order, then a pause.
function game(count, animal) {
  const { asked, known } = play(count, answersOf(animal));
  return (step) => {
    const done = asked.slice(0, step);
    return [read(count, known.map((answer, question) => (done.includes(question) ? answer : undefined))), done.length];
  };
}

export const falling = {
  size, light, still: 3.4,
  create: (stage) => {
    const games = ANIMALS.map((animal) => game(1, animal));
    return grove(stage, [[middle, middle + 2, 12.5]], 0.9, (turn, show) => show(...games[Math.floor(turn / 14) % games.length](turn % 14)));
  },
};

// A ball above each tree, green when it agrees with most of them.
export const quorum = {
  size, light, still: 11,
  create(stage) {
    const places = Array.from({ length: 9 }, (_, n) => [middle + ((n % 3) - 1) * 8 + (Math.floor(n / 3) - 1) * 1.2, 9 + Math.floor(n / 3) * 7, 6.5]);
    const games = ANIMALS.map((animal) => game(9, animal));
    const votes = balls(stage.scene, 9, 0.5);
    const [sun, white] = [color('--sun'), color('--apple')];
    return grove(stage, places, 0.7, (turn, show) => {
      const [reading, asked] = games[Math.floor(turn / 28) % games.length](turn % 28);
      show(reading, asked);
      places.forEach(([x, z, high], n) => votes.put(n, x, high + 1, z, asked ? 1 : 0, best(reading.trees[n].votes) === best(reading.votes) ? sun : white));
      votes.done();
    });
  },
};

// The first question of the tree is left open, then answered: the light goes both ways, then one.
export const open = {
  size, light, still: 4.4,
  create(stage) {
    const root = trees[0].question[0];
    const { known, asked } = play(1, answersOf(ANIMALS[0]));
    const without = known.map((answer, question) => (question === root ? undefined : answer));
    const [half, whole] = [without, known].map((answers) => [read(1, answers), Math.max(6, asked.length)]);
    return grove(stage, [[middle, middle + 2, 12.5]], 3, (turn, show) => show(...(turn % 2 ? half : whole)));
  },
};
